import { describe, expect, it } from 'vitest';
import { seedDemo } from '../src/demo.js';
import { flowStages, medianDaysToReply, weekly, type ChangeRow } from '../src/insights.js';
import { mentions } from '../src/matching.js';
import { testApp } from './helpers.js';

const now = new Date('2026-12-16T10:00:00Z'); // a Wednesday
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
const ch = (applicationId: number, toState: ChangeRow['toState'], d: number): ChangeRow => ({ applicationId, toState, changedAt: ago(d) });

describe('mentions', () => {
  it('matches whole terms only', () => {
    expect(mentions('javascript only', 'java')).toBe(false);
    expect(mentions('at google', 'go')).toBe(false);
    expect(mentions('node.js, c++ and rest apis', 'node')).toBe(true);
    expect(mentions('node.js, c++ and rest apis', 'c++')).toBe(true);
    expect(mentions('node.js, c++ and rest apis', 'c')).toBe(false);
    expect(mentions('node.js, c++ and rest apis', 'api')).toBe(true);
  });
});

describe('insights', () => {
  const changes = [
    ch(1, 'DISCOVERED', 20), ch(1, 'PREPARING', 18), ch(1, 'SUBMITTED', 16), ch(1, 'INTERVIEWING', 6),
    ch(2, 'DISCOVERED', 20), ch(2, 'PREPARING', 18), ch(2, 'SUBMITTED', 9), ch(2, 'REJECTED', 5),
    ch(3, 'DISCOVERED', 1),
  ];
  const apps = [{ id: 1, state: 'INTERVIEWING' as const }, { id: 2, state: 'REJECTED' as const }, { id: 3, state: 'DISCOVERED' as const }];

  it('flow reconciles at every stage', () => {
    const flow = flowStages(apps, changes);
    expect(flow.map((f) => f.reached)).toEqual([3, 2, 2, 1, 0, 0]);
    for (const f of flow) expect(f.reached).toBe(f.advanced + f.open + f.closed);
    expect(flow[2]).toMatchObject({ key: 'submitted', advanced: 1, open: 0, closed: 1 });
  });

  it('buckets weeks from Monday and finds the median reply time', () => {
    const w = weekly(changes, now, 3);
    expect(w.map((x) => x.weekStart)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
    expect(w.map((x) => x.submitted)).toEqual([1, 1, 0]);
    expect(medianDaysToReply(changes)).toBe(7);
    expect(medianDaysToReply([])).toBeNull();
  });
});

describe('dashboard endpoints', () => {
  it('serves a consistent dashboard from demo data', async () => {
    const { app, db } = await testApp();
    const empty = (await app.inject('/dashboard')).json();
    expect(empty).toMatchObject({ attention: [], topMatches: [], openApplications: 0 });
    await seedDemo(db);
    const d = (await app.inject('/dashboard')).json();
    expect(d.attention.map((a: { kind: string }) => a.kind)).toEqual(expect.arrayContaining(['offer', 'review', 'interview', 'closing', 'follow_up', 'outreach', 'match']));
    expect(d.attention[0].kind).toBe('offer');
    expect(d.flow[0].reached).toBe(d.summary.totals.applications);
    expect(d.topMatches.map((m: { title: string }) => m.title)).not.toContain('Senior Frontend Engineer');
    expect(d.skillDemand.some((k: { have: boolean }) => !k.have)).toBe(true);
  });

  it('previews scores without saving, and dismisses postings', async () => {
    const { app, db } = await testApp();
    await seedDemo(db);
    const before = (await app.inject('/opportunities')).json().opportunities;
    const p = (await app.inject({ method: 'POST', url: '/search-profiles/preview', payload: { includeTerms: [{ term: 'kubernetes' }], excludeTerms: ['senior'] } })).json();
    expect(p.excluded).toBe(1);
    expect((await app.inject('/opportunities')).json().opportunities.map((o: { match: { score: number } }) => o.match.score)).toEqual(before.map((o: { match: { score: number } }) => o.match.score));
    const id = before[0].id;
    await app.inject({ method: 'PATCH', url: `/opportunities/${id}`, payload: { status: 'REMOVED' } });
    expect((await app.inject('/opportunities')).json().opportunities.some((o: { id: number }) => o.id === id)).toBe(false);
  });

  it('returns useful errors for duplicates and malformed JSON', async () => {
    const { app } = await testApp();
    const post = () => app.inject({ method: 'POST', url: '/search-profiles', payload: { name: 'A' } });
    expect((await post()).statusCode).toBe(201);
    expect((await post()).statusCode).toBe(409);
    expect((await app.inject({ method: 'POST', url: '/search-profiles', headers: { 'content-type': 'application/json' }, payload: '{bad' })).statusCode).toBe(400);
  });
});

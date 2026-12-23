import { beforeEach, describe, expect, it } from 'vitest';
import { runDiscovery } from '../src/discovery.js';
import { testApp } from './helpers.js';

type Ctx = Awaited<ReturnType<typeof testApp>>;
let ctx: Ctx;
beforeEach(async () => {
  ctx = await testApp();
});

const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  ctx.app.inject({ method, url, payload: payload as object | undefined });

const spBody = {
  name: 'Grad web',
  workModes: ['hybrid', 'remote'],
  experienceLevelTarget: 'graduate',
  includeTerms: [{ term: 'typescript', weight: 2 }, { term: 'react' }],
  excludeTerms: ['senior'],
  regions: ['sydney'],
};
const today = new Date().toISOString().slice(0, 10);
const job = (o: object = {}) => ({
  title: 'Graduate TypeScript Dev',
  companyName: 'Acme',
  locationRaw: 'Sydney',
  workMode: 'hybrid',
  experienceLevel: 'graduate',
  descriptionText: 'TypeScript and React',
  postedDate: today,
  ...o,
});

describe('profile + skills', () => {
  it('requires a profile before skills, then stores normalised skills', async () => {
    expect((await call('PUT', '/profile/skills', [])).statusCode).toBe(409);
    expect((await call('PUT', '/profile', { displayName: 'Rob', experienceLevel: 'student' })).statusCode).toBe(200);
    expect((await call('PUT', '/profile/skills', [{ name: ' TypeScript ', proficiency: 'working' }])).statusCode).toBe(204);
    const got = (await call('GET', '/profile')).json();
    expect(got.skills.map((k: { name: string }) => k.name)).toEqual(['typescript']);
  });
});

describe('search profiles + opportunities', () => {
  it('only one profile is active; switching changes ranking', async () => {
    const a = (await call('POST', '/search-profiles', spBody)).json();
    const b = (await call('POST', '/search-profiles', { ...spBody, name: 'Rust', includeTerms: [{ term: 'rust' }] })).json();
    await call('POST', '/opportunities', job());
    await call('POST', '/opportunities', job({ title: 'Rust Engineer', descriptionText: 'rust only', companyName: 'Beta' }));

    await call('POST', `/search-profiles/${a.id}/activate`);
    const listA = (await call('GET', '/opportunities')).json();
    expect(listA.searchProfileId).toBe(a.id);
    expect(listA.opportunities[0].title).toBe('Graduate TypeScript Dev');

    await call('POST', `/search-profiles/${b.id}/activate`);
    const listB = (await call('GET', '/opportunities')).json();
    expect(listB.opportunities[0].title).toBe('Rust Engineer');
    const active = (await call('GET', '/search-profiles')).json().filter((p: { isActive: boolean }) => p.isActive);
    expect(active).toHaveLength(1);
  });

  it('hides excluded postings from the ranked list', async () => {
    const a = (await call('POST', '/search-profiles', spBody)).json();
    await call('POST', `/search-profiles/${a.id}/activate`);
    await call('POST', '/opportunities', job({ title: 'Senior TypeScript Dev' }));
    expect((await call('GET', '/opportunities')).json().opportunities).toHaveLength(0);
  });

  it('import dedups on (source, id) and snapshots material changes', async () => {
    const item = { ...job(), sourceJobId: 'x1' };
    expect((await call('POST', '/opportunities/import', { source: 'TEST', items: [item] })).json()).toEqual({ created: 1, updated: 0, unchanged: 0 });
    expect((await call('POST', '/opportunities/import', { source: 'TEST', items: [item] })).json()).toEqual({ created: 0, updated: 0, unchanged: 1 });
    const changed = { ...item, salaryMin: 80000, salaryMax: 90000 };
    expect((await call('POST', '/opportunities/import', { source: 'TEST', items: [changed] })).json()).toEqual({ created: 0, updated: 1, unchanged: 0 });
    expect((await call('POST', '/opportunities/import', { source: 'TEST', items: [changed] })).json().unchanged).toBe(1);
  });

  it('discovery normalises a source feed via adapter (fake fetch)', async () => {
    const fake = (async () =>
      new Response(
        JSON.stringify({
          jobs: [{ id: 7, url: 'https://r.example/7', title: 'Dev', company_name: 'Co', publication_date: '2026-12-01T00:00:00', description: '<p>Hi &amp; <b>TS</b></p>' }],
        }),
      )) as unknown as typeof fetch;
    expect(await runDiscovery(ctx.db, 'remotive', { query: 'ts' }, fake)).toMatchObject({ fetched: 1, created: 1 });
    expect(await runDiscovery(ctx.db, 'remotive', { query: 'ts' }, fake)).toMatchObject({ unchanged: 1 });
    const [o] = (await call('GET', '/opportunities')).json().opportunities;
    expect(o.descriptionText).toBe('Hi & TS');
    expect((await call('POST', '/discovery/run', { source: 'nope' })).statusCode).toBe(400);
  });
});

describe('applications', () => {
  async function newApp() {
    const { id } = (await call('POST', '/opportunities', job())).json();
    return (await call('POST', '/applications', { opportunityId: id })).json();
  }
  const go = (id: number, to: string) => call('POST', `/applications/${id}/transition`, { to });

  it('walks the pipeline, records history, and blocks skipping review', async () => {
    const a = await newApp();
    expect((await go(a.id, 'SUBMITTED')).statusCode).toBe(409);
    for (const st of ['REVIEWING', 'SHORTLISTED', 'PREPARING']) expect((await go(a.id, st)).statusCode).toBe(200);
    expect((await go(a.id, 'SUBMITTED')).statusCode).toBe(409); // review checkpoint
    expect((await go(a.id, 'READY_FOR_REVIEW')).statusCode).toBe(200);
    const sub = (await go(a.id, 'SUBMITTED')).json();
    expect(sub.submittedAt).toBeTruthy();
    const full = (await call('GET', `/applications/${a.id}`)).json();
    expect(full.history.map((h: { toState: string }) => h.toState)).toEqual(['DISCOVERED', 'REVIEWING', 'SHORTLISTED', 'PREPARING', 'READY_FOR_REVIEW', 'SUBMITTED']);
  });

  it('allows one open application per opportunity, but a new one after a terminal state', async () => {
    const a = await newApp();
    expect((await call('POST', '/applications', { opportunityId: a.opportunityId })).statusCode).toBe(409);
    await go(a.id, 'REJECTED');
    expect((await call('POST', '/applications', { opportunityId: a.opportunityId })).statusCode).toBe(201);
  });

  it('404s on unknown ids and 400s on bad input', async () => {
    expect((await call('POST', '/applications', { opportunityId: 999 })).statusCode).toBe(404);
    expect((await go(999, 'REVIEWING')).statusCode).toBe(404);
    expect((await call('POST', '/applications', { opportunityId: 'x' })).statusCode).toBe(400);
  });

  it('computes analytics from state history', async () => {
    const sp = (await call('POST', '/search-profiles', spBody)).json();
    await call('POST', `/search-profiles/${sp.id}/activate`);
    const a = await newApp();
    const b = await newApp();
    for (const st of ['REVIEWING', 'SHORTLISTED', 'PREPARING', 'READY_FOR_REVIEW', 'SUBMITTED', 'INTERVIEWING']) await go(a.id, st);
    for (const st of ['REVIEWING', 'SHORTLISTED', 'PREPARING', 'READY_FOR_REVIEW', 'SUBMITTED', 'REJECTED']) await go(b.id, st);
    const sum = (await call('GET', '/analytics/summary')).json();
    expect(sum.totals).toEqual({ applications: 2, submitted: 2 });
    expect(sum.responseRatePct).toBe(100);
    expect(sum.interviewRatePct).toBe(50);
    expect(sum.bySearchProfile[0]).toMatchObject({ name: 'Grad web', submitted: 2, interviews: 1 });
  });
});

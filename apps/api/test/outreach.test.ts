import { beforeEach, describe, expect, it } from 'vitest';
import { draft, type DraftContext } from '../src/drafting.js';
import { actOnMessage, DAILY_SEND_LIMIT } from '../src/outreach.js';
import { testApp } from './helpers.js';

let ctx: Awaited<ReturnType<typeof testApp>>;
beforeEach(async () => {
  ctx = await testApp();
});
const call = (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) => ctx.app.inject({ method, url, payload });

let n = 0;
async function contact(extra: object = {}) {
  n++;
  return (await call('POST', '/contacts', { name: `P${n}`, companyName: 'Acme', channel: 'email', handle: `p${n}@acme.test`, ...extra })).json();
}
const message = async (contactId: number) => (await call('POST', '/outreach', { contactId, body: 'Hello' })).json();

describe('outreach', () => {
  it('requires approval before sent, and logs every step', async () => {
    const m = await message((await contact()).id);
    expect((await call('POST', `/outreach/${m.id}/mark-sent`)).statusCode).toBe(409);
    expect((await call('POST', `/outreach/${m.id}/approve`)).statusCode).toBe(200);
    expect((await call('POST', `/outreach/${m.id}/mark-sent`)).json().sentAt).toBeTruthy();
    const events = (await call('GET', `/outreach/${m.id}/events`)).json();
    expect(events.map((e: { event: string }) => e.event)).toEqual(['CREATED', 'APPROVED', 'SENT']);
  });

  it('voids approval on edit', async () => {
    const m = await message((await contact()).id);
    await call('POST', `/outreach/${m.id}/approve`);
    const edited = (await call('PATCH', `/outreach/${m.id}`, { body: 'Changed' })).json();
    expect(edited).toMatchObject({ status: 'DRAFT', approvedAt: null });
    expect((await call('POST', `/outreach/${m.id}/mark-sent`)).statusCode).toBe(409);
  });

  it('blocks duplicates, do-not-contact and the cooldown', async () => {
    const c = await contact();
    const m = await message(c.id);
    expect((await call('POST', '/outreach', { contactId: c.id, body: 'x' })).statusCode).toBe(409);
    await call('POST', `/outreach/${m.id}/approve`);
    await call('POST', `/outreach/${m.id}/mark-sent`);
    const again = await message(c.id);
    await call('POST', `/outreach/${again.id}/approve`);
    expect((await call('POST', `/outreach/${again.id}/mark-sent`)).statusCode).toBe(429);
    await expect(actOnMessage(ctx.db, again.id, 'mark-sent', new Date(Date.now() + 15 * 86_400_000))).resolves.toMatchObject({ status: 'SENT' });
    const no = await contact({ doNotContact: true });
    expect((await call('POST', '/outreach', { contactId: no.id, body: 'x' })).statusCode).toBe(409);
  });

  it('enforces the daily limit', async () => {
    for (let i = 0; i <= DAILY_SEND_LIMIT; i++) {
      const m = await message((await contact()).id);
      await call('POST', `/outreach/${m.id}/approve`);
      expect((await call('POST', `/outreach/${m.id}/mark-sent`)).statusCode).toBe(i < DAILY_SEND_LIMIT ? 200 : 429);
    }
  });
});

describe('drafting + resumes', () => {
  const dctx: DraftContext = { candidateName: 'Sam', skills: ['react', 'rust'], jobTitle: 'Dev', companyName: 'Acme', description: 'React work' };

  it('uses only skills the posting mentions, without a model', async () => {
    const r = await draft('cover_letter', dctx, { url: 'http://127.0.0.1:11434' });
    expect(r.source).toBe('template');
    expect(r.text).toContain('includes react.');
    // Whole words only: a JavaScript job must not make you claim Java.
    expect((await draft('cover_letter', { ...dctx, skills: ['java', 'react'], description: 'JavaScript and React' }, { url: '' })).text).toContain('includes react.');
  });

  it('uses Ollama when configured and falls back if it fails', async () => {
    const llm = { url: 'http://127.0.0.1:11434', model: 'm' };
    const ok = (async () => new Response(JSON.stringify({ response: '<think>x</think>Better' }))) as unknown as typeof fetch;
    expect(await draft('outreach', dctx, llm, ok)).toEqual({ text: 'Better', source: 'ollama' });
    const down = (async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch;
    expect((await draft('outreach', dctx, llm, down)).warning).toMatch(/ECONNREFUSED/);
  });

  it('serves drafts for an application and tracks results by resume version', async () => {
    const opp = (await call('POST', '/opportunities', { title: 'Dev', companyName: 'Acme' })).json();
    const a = (await call('POST', '/applications', { opportunityId: opp.id })).json();
    expect((await call('POST', '/drafts', { kind: 'interview_prep', applicationId: a.id })).json().text).toContain('Acme');
    const r = (await call('POST', '/resumes', { label: 'v1', content: 'cv' })).json();
    expect((await call('PATCH', `/applications/${a.id}`, { resumeVersionId: 999 })).statusCode).toBe(404);
    await call('PATCH', `/applications/${a.id}`, { resumeVersionId: r.id });
    for (const to of ['REVIEWING', 'SHORTLISTED', 'PREPARING', 'READY_FOR_REVIEW', 'SUBMITTED']) {
      await call('POST', `/applications/${a.id}/transition`, { to });
    }
    const sum = (await call('GET', '/analytics/summary')).json();
    expect(sum.byResumeVersion).toEqual([{ resumeVersionId: r.id, label: 'v1', submitted: 1, interviews: 0 }]);
  });
});

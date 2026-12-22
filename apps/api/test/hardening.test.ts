import { describe, expect, it } from 'vitest';
import { runDiscovery } from '../src/discovery.js';
import { testApp } from './helpers.js';

const job = { title: 'Graduate Dev', companyName: 'Acme', descriptionText: 'TypeScript' };
const feed = (jobs: unknown) => (async () => new Response(JSON.stringify({ jobs }))) as unknown as typeof fetch;

describe('input limits', () => {
  it('accepts only http and https posting links', async () => {
    const { app } = await testApp();
    for (const postingUrl of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd']) {
      const res = await app.inject({ method: 'POST', url: '/opportunities', payload: { ...job, postingUrl } });
      expect(res.statusCode, postingUrl).toBe(400);
    }
    expect((await app.inject({ method: 'POST', url: '/opportunities', payload: { ...job, postingUrl: 'https://jobs.example/1' } })).statusCode).toBe(201);
  });

  it('rejects oversized text and lists before touching the database', async () => {
    const { app } = await testApp();
    const long = await app.inject({ method: 'POST', url: '/opportunities', payload: { ...job, title: 'x'.repeat(201) } });
    expect(long.statusCode).toBe(400);
    expect(long.json().error).toMatch(/^title: .*200/);
    expect((await app.inject({ method: 'PUT', url: '/profile', payload: { displayName: '   ', experienceLevel: 'student' } })).statusCode).toBe(400);
    const terms = Array.from({ length: 201 }, (_, i) => `t${i}`);
    expect((await app.inject({ method: 'POST', url: '/search-profiles', payload: { name: 'Big', excludeTerms: terms } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/search-profiles', payload: { name: 'Big', weights: { keywords: 1e9 } } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/opportunities' })).json().opportunities).toHaveLength(0);
  });
});

describe('database errors after the drizzle 0.45 upgrade', () => {
  it('maps a broken check constraint to 400 and a duplicate to 409, not 500', async () => {
    const { app } = await testApp();
    const bad = await app.inject({ method: 'POST', url: '/opportunities', payload: { ...job, salaryMin: 100_000, salaryMax: 50_000 } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe('Those values are not valid together');
    const resume = { label: 'General', content: 'Text' };
    expect((await app.inject({ method: 'POST', url: '/resumes', payload: resume })).statusCode).toBe(201);
    await app.inject({ method: 'POST', url: '/search-profiles', payload: { name: 'Same' } });
    const dup = await app.inject({ method: 'POST', url: '/search-profiles', payload: { name: 'Same' } });
    expect([dup.statusCode, dup.json().error]).toEqual([409, 'That name is already in use']);
  });
});

describe('job board data is untrusted', () => {
  it('skips malformed jobs, caps fields and drops unsafe links', async () => {
    const { app, db } = await testApp();
    const result = await runDiscovery(db, 'remotive', undefined, feed([
      { id: 1, url: 'javascript:alert(1)', title: 'Dev', company_name: 'Co', publication_date: '2026-12-01T00:00:00' },
      { id: 2, url: 'https://r.example/2', title: '', company_name: 'Co' },
      { id: 3, url: 'https://r.example/3', company_name: 'No title' },
      'not an object',
      { id: 4, url: 'https://r.example/4', title: 'T'.repeat(500), company_name: 'Co', publication_date: 'yesterday' },
    ]));
    expect(result).toMatchObject({ fetched: 2, created: 2 });
    const rows = (await app.inject({ method: 'GET', url: '/opportunities' })).json().opportunities;
    const byId = Object.fromEntries(rows.map((o: { sourceJobId: string }) => [o.sourceJobId, o]));
    expect(byId['1'].postingUrl).toBeNull();
    expect(byId['1'].postedDate).toBe('2026-12-01');
    expect(byId['4'].title).toHaveLength(200);
    expect(byId['4'].postedDate).toBeNull();
  });

  it('reports an unreachable or strange source as 502, not a crash', async () => {
    const { db } = await testApp();
    const down = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
    await expect(runDiscovery(db, 'remotive', undefined, down)).rejects.toMatchObject({ statusCode: 502 });
    const odd = (async () => new Response('<html>maintenance</html>')) as unknown as typeof fetch;
    await expect(runDiscovery(db, 'remotive', undefined, odd)).rejects.toMatchObject({ statusCode: 502 });
  });

  it('passes a timeout to the source request', async () => {
    const { db } = await testApp();
    let signal: AbortSignal | undefined;
    const spy = (async (_u: URL, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Response(JSON.stringify({ jobs: [] }));
    }) as unknown as typeof fetch;
    await runDiscovery(db, 'remotive', undefined, spy);
    expect(signal).toBeInstanceOf(AbortSignal);
  });
});

describe('your data', () => {
  it('keeps a dismissed posting dismissed when discovery sees it again, until restored', async () => {
    const { app, db } = await testApp();
    const jobs = [{ id: 9, url: 'https://r.example/9', title: 'Dev', company_name: 'Co' }];
    await runDiscovery(db, 'remotive', undefined, feed(jobs));
    const [o] = (await app.inject({ method: 'GET', url: '/opportunities' })).json().opportunities;
    await app.inject({ method: 'PATCH', url: `/opportunities/${o.id}`, payload: { status: 'REMOVED' } });
    await runDiscovery(db, 'remotive', undefined, feed([{ ...jobs[0], title: 'Dev (updated)' }]));
    expect((await app.inject({ method: 'GET', url: '/opportunities' })).json().opportunities).toHaveLength(0);
    const hidden = (await app.inject({ method: 'GET', url: '/opportunities?status=REMOVED' })).json().opportunities;
    expect(hidden.map((x: { title: string }) => x.title)).toEqual(['Dev (updated)']);
    await app.inject({ method: 'PATCH', url: `/opportunities/${o.id}`, payload: { status: 'ACTIVE' } });
    expect((await app.inject({ method: 'GET', url: '/opportunities' })).json().opportunities).toHaveLength(1);
  });

  it('exports every table as a downloadable file', async () => {
    const { app } = await testApp();
    await app.inject({ method: 'PUT', url: '/profile', payload: { displayName: 'Rob', experienceLevel: 'student' } });
    await app.inject({ method: 'POST', url: '/opportunities', payload: job });
    const res = await app.inject({ method: 'GET', url: '/export' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="careerops-backup-\d{4}-\d{2}-\d{2}\.json"/);
    const body = res.json();
    expect(body).toMatchObject({ app: 'CareerOps', version: 1 });
    expect(body.tables.candidateProfile[0].displayName).toBe('Rob');
    expect(body.tables.opportunity).toHaveLength(1);
    expect(Object.keys(body.tables)).toHaveLength(16);
  });
});

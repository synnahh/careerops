import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { sourceKeys } from '../src/config.js';
import { runDiscovery, titleLevel } from '../src/discovery.js';
import { testApp, testDb } from './helpers.js';

const keys = { adzuna: { appId: 'test-id', appKey: 'test-key-s3cret' } };
// Shape copied from https://developer.adzuna.com/activedocs
const ad = (over: object = {}) => ({
  id: '100', title: 'Graduate <strong>Developer</strong>', description: 'React &amp; TypeScript in our Parramatta team…', created: '2026-12-20T03:00:00Z',
  redirect_url: 'https://www.adzuna.com.au/land/ad/100', company: { display_name: 'Acme' },
  location: { display_name: 'Parramatta, Sydney', area: ['Australia', 'New South Wales', 'Sydney', 'Parramatta'] },
  salary_min: 75_000, salary_max: 85_000, salary_is_predicted: '0', ...over,
});
function reply(body: unknown, status = 200) {
  const urls: URL[] = [];
  const impl = (async (u: URL) => {
    urls.push(u);
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { impl, urls, params: () => Object.fromEntries(urls.at(-1)!.searchParams) };
}

describe('Adzuna', () => {
  it('saves Australian postings, and finds them unchanged next time', async () => {
    const { app, db } = await testApp();
    const feed = reply({ count: 1, results: [ad()] });
    expect(await runDiscovery(db, 'adzuna', { query: 'developer' }, feed.impl, keys)).toEqual({ fetched: 1, created: 1, updated: 0, unchanged: 0 });
    expect(await runDiscovery(db, 'adzuna', { query: 'developer' }, feed.impl, keys)).toMatchObject({ unchanged: 1 });
    const [o] = (await app.inject({ method: 'GET', url: '/opportunities' })).json().opportunities;
    expect(o).toMatchObject({
      source: 'ADZUNA', title: 'Graduate Developer', companyName: 'Acme', locationRaw: 'Parramatta, Sydney, New South Wales', salaryMin: '75000', salaryMax: '85000',
      salaryCurrency: 'AUD', experienceLevel: 'graduate', workMode: null, descriptionText: 'React & TypeScript in our Parramatta team…', postedDate: '2026-12-20',
    });
  });

  it('searches by typed words, or by any word in the active search', async () => {
    const db = await testDb();
    const feed = reply({ count: 312, results: Array.from({ length: 50 }, (_, i) => ad({ id: i })) });
    expect(await runDiscovery(db, 'adzuna', { query: 'graduate developer', where: 'Sydney', anyOf: ['react'], exclude: ['senior', 'night shift'] }, feed.impl, keys)).toMatchObject({ fetched: 50, total: 312 });
    expect(feed.urls[0]!.origin + feed.urls[0]!.pathname).toBe('https://api.adzuna.com/v1/api/jobs/au/search/1');
    expect(feed.params()).toMatchObject({ what_and: 'graduate developer', where: 'Sydney', distance: '50', what_exclude: 'senior' });
    expect(feed.params()).not.toHaveProperty('what_or');
    await runDiscovery(db, 'adzuna', { anyOf: ['react', 'c++', 'machine learning'] }, feed.impl, keys);
    expect(feed.params()).toMatchObject({ what_or: 'react c++' });
    expect(feed.params()).not.toHaveProperty('distance');
    await runDiscovery(db, 'adzuna', { anyOf: ['machine learning'] }, feed.impl, keys);
    expect(feed.params()).toMatchObject({ what_phrase: 'machine learning' });
  });

  it('never treats a guessed or hourly figure as real pay, and survives bad postings', async () => {
    const { app, db } = await testApp();
    const feed = reply({ results: [
      ad({ id: 'guess', salary_is_predicted: '1', salary_min: 82_000, salary_max: 82_000 }),
      ad({ id: 'hourly', salary_min: 45, salary_max: 55 }),
      ad({ id: 'swapped', salary_min: 90_000, salary_max: 70_000 }),
      ad({ id: 'bare', title: 'Dev\0', company: undefined, location: undefined, salary_min: 'lots', salary_max: undefined, redirect_url: 'javascript:alert(1)', description: undefined }),
      ad({ id: 'blank', title: '<b></b>' }), { title: 'No id' }, null,
    ] });
    expect(await runDiscovery(db, 'adzuna', { query: 'dev' }, feed.impl, keys)).toMatchObject({ fetched: 4, created: 4 });
    const rows = (await app.inject({ method: 'GET', url: '/opportunities' })).json().opportunities;
    const by = Object.fromEntries(rows.map((o: { sourceJobId: string }) => [o.sourceJobId, o]));
    expect(by.guess).toMatchObject({ salaryMin: null, salaryMax: null, salaryRaw: "AUD 82,000 (Adzuna's estimate)" });
    expect(by.hourly).toMatchObject({ salaryMin: null, salaryMax: null, salaryRaw: 'AUD 45 to 55' });
    // The pay note keeps up when Adzuna changes its mind.
    await runDiscovery(db, 'adzuna', { query: 'dev' }, reply({ results: [ad({ id: 'hourly', salary_min: 45, salary_max: 55, salary_is_predicted: 1 })] }).impl, keys);
    expect((await app.inject(`/opportunities/${by.hourly.id}`)).json().salaryRaw).toBe("AUD 45 to 55 (Adzuna's estimate)");
    expect(by.swapped).toMatchObject({ salaryMin: '70000', salaryMax: '90000' });
    expect(by.bare).toMatchObject({ title: 'Dev', companyName: 'Company not named', locationRaw: null, salaryMin: null, postingUrl: null });
  });

  it('explains failures without ever showing the key', async () => {
    const db = await testDb();
    const cases: [number, unknown, number, RegExp][] = [
      [401, { exception: 'AUTH_FAIL' }, 502, /didn't accept your key/], [410, {}, 502, /didn't accept your key/], [429, {}, 429, /search limit/],
      [400, {}, 400, /place name/], [503, '<html>', 502, /responded 503/], [200, '<html>', 502, /unexpected/], [200, { results: 'none' }, 502, /unexpected/],
    ];
    for (const [status, body, statusCode, message] of cases) {
      const e = await runDiscovery(db, 'adzuna', { query: 'dev' }, reply(body, status).impl, keys).catch((x: Error) => x);
      expect(e, String(status)).toMatchObject({ statusCode, message: expect.stringMatching(message) });
      expect(String(e)).not.toMatch(/s3cret|test-id/);
    }
    const down = (async (u: URL) => { throw new TypeError(`fetch failed: ${u}`); }) as unknown as typeof fetch;
    await expect(runDiscovery(db, 'adzuna', { query: 'dev' }, down, keys)).rejects.toThrow(/^Couldn't reach Adzuna. Check your connection and try again.$/);
  });

  it('says whether it is set up, offers your active search, and refuses to run without a key', async () => {
    const { app, db } = await testApp();
    const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
    expect((await app.inject('/discovery/sources')).json()).toEqual({ sources: [{ id: 'adzuna', ready: false }, { id: 'remotive', ready: true }], search: { words: [], where: '' } });
    expect((await post('/discovery/run', { source: 'adzuna', query: 'dev' })).json().error).toMatch(/needs a free key/);
    expect((await post('/discovery/run', { source: 'constructor', query: 'dev' })).statusCode).toBe(400);

    const ready = await buildApp({ NODE_ENV: 'test', WEB_ORIGIN: 'http://localhost:5173' }, db, undefined, 'local', keys);
    expect((await ready.inject({ method: 'POST', url: '/discovery/run', payload: { source: 'adzuna' } })).json().error).toMatch(/Type what you are looking for/);
    const p = (await post('/search-profiles', { name: 'Web', includeTerms: [{ term: 'react', weight: 1 }, { term: 'machine learning', weight: 1 }], regions: ['sydney'] })).json();
    await post(`/search-profiles/${p.id}/activate`, {});
    const res = await ready.inject('/discovery/sources');
    expect(res.json()).toEqual({ sources: [{ id: 'adzuna', ready: true }, { id: 'remotive', ready: true }], search: { words: ['react'], where: 'sydney' } });
    expect(res.body).not.toMatch(/s3cret|test-id/);
  });

  it('needs both halves of the key, and reads a level only from a clear title', () => {
    expect(sourceKeys({ ADZUNA_APP_ID: ' a ', ADZUNA_APP_KEY: 'b\n' })).toEqual({ adzuna: { appId: 'a', appKey: 'b' } });
    expect(sourceKeys({ ADZUNA_APP_ID: 'a', ADZUNA_APP_KEY: '  ' })).toEqual({});
    expect(['Software Engineering Internship', 'Grad Engineer', 'Junior Dev', 'Sr. Engineer', 'Senior Graduate Recruiter', 'Internal Tools Developer', 'Developer'].map(titleLevel))
      .toEqual(['student', 'graduate', 'junior', 'senior', null, null, null]);
  });
});

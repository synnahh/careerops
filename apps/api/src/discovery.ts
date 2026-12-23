import { z } from 'zod';
import type { Db } from './db/types.js';
import { webUrl } from './limits.js';
import type { Level } from './matching.js';
import { HttpError, upsertOpportunity, type RawOpportunity } from './services.js';

type Fetch = typeof fetch;
export interface JobSearch {
  query?: string; // every word must appear
  where?: string;
  anyOf?: string[]; // used when there is no query: any one is enough
  exclude?: string[];
}
export interface AdzunaKeys { appId: string; appKey: string }
export interface SourceAdapter {
  /** `total` is how many the source has, when that is more than it sent. */
  fetchJobs(search: JobSearch, fetchImpl: Fetch): Promise<{ jobs: RawOpportunity[]; total?: number }>;
}

export function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

// A job board is untrusted input: check every field, skip what doesn't fit, cap sizes.
const remotiveJob = z.object({
  id: z.union([z.number(), z.string()]),
  url: z.string().max(2_000),
  title: z.string().trim().min(1),
  company_name: z.string().trim().min(1),
  publication_date: z.string().nullish(),
  candidate_required_location: z.string().nullish(),
  salary: z.string().nullish(),
  description: z.string().nullish(),
});
const httpOnly = (u: string | null | undefined) => (u && webUrl.safeParse(u).success ? u : null);
const isoDay = (v: string | null | undefined) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
// Postgres refuses NUL characters, and one bad posting must not stop the rest.
const plain = (v: string | null | undefined, max: number) => (v ? stripHtml(v.replace(/\0/g, '')).slice(0, max) || null : null);
export const DISCOVERY_TIMEOUT_MS = 20_000;
const MAX_JOBS = 1_000;

// Only when the title says so, and only one level: "Senior Graduate Recruiter" stays unknown.
const TITLE_LEVEL: [Level, RegExp][] = [
  ['student', /\b(intern|internship)\b/i],
  ['graduate', /\b(graduate|grad)\b/i],
  ['junior', /\b(junior|entry[ -]level)\b/i],
  ['mid', /\bmid[ -]?level\b/i],
  ['senior', /\b(senior|snr|sr|principal)\b/i],
];
export function titleLevel(title: string): Level | null {
  const hits = TITLE_LEVEL.filter(([, re]) => re.test(title));
  return hits.length === 1 ? hits[0]![0] : null;
}

/** Errors never include the address: Adzuna's carries your key. */
async function getJson(name: string, url: URL, fetchImpl: Fetch, explain: Record<number, [status: number, message: string]> = {}): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS) });
  } catch {
    throw new HttpError(502, `Couldn't reach ${name}. Check your connection and try again.`);
  }
  const known = explain[res.status];
  if (known) throw new HttpError(...known);
  if (!res.ok) throw new HttpError(502, `${name} responded ${res.status}`);
  const body: unknown = await res.json().catch(() => null);
  if (!body || typeof body !== 'object') throw new HttpError(502, `${name} sent something unexpected`);
  return body as Record<string, unknown>;
}
const listIn = (name: string, value: unknown): unknown[] => {
  if (!Array.isArray(value)) throw new HttpError(502, `${name} sent something unexpected`);
  return value.slice(0, MAX_JOBS);
};

// Remotive's public API (https://remotive.com/api/remote-jobs). Their terms ask for
// attribution/linking back and very low request volume, so discovery is on-demand only.
const remotive: SourceAdapter = {
  async fetchJobs({ query }, fetchImpl) {
    const url = new URL('https://remotive.com/api/remote-jobs');
    if (query) url.searchParams.set('search', query);
    const body = await getJson('Remotive', url, fetchImpl);
    const jobs = listIn('Remotive', body.jobs).flatMap((raw) => {
      const parsed = remotiveJob.safeParse(raw);
      if (!parsed.success) return [];
      const j = parsed.data;
      const title = plain(j.title, 200);
      const companyName = plain(j.company_name, 200);
      if (!title || !companyName) return [];
      return [{
        source: 'REMOTIVE',
        sourceJobId: String(j.id).slice(0, 200),
        title,
        companyName,
        locationRaw: plain(j.candidate_required_location, 200),
        workMode: 'remote' as const,
        salaryRaw: plain(j.salary, 200),
        experienceLevel: titleLevel(title),
        descriptionText: plain(j.description, 100_000),
        postingUrl: httpOnly(j.url),
        postedDate: isoDay(j.publication_date),
      }];
    });
    return { jobs };
  },
};

// Adzuna's search API, Australian jobs. Shapes and limits: https://developer.adzuna.com/activedocs
const adzunaJob = z.object({
  id: z.union([z.number(), z.string().min(1).max(200)]),
  title: z.string(),
  description: z.string().nullish(), // Adzuna cuts this to 500 characters
  created: z.string().nullish(),
  redirect_url: z.string().nullish(),
  company: z.object({ display_name: z.string().nullish() }).nullish(),
  location: z.object({ display_name: z.string().nullish(), area: z.array(z.string()).nullish() }).nullish(),
  salary_min: z.number().nonnegative().nullish().catch(null),
  salary_max: z.number().nonnegative().nullish().catch(null),
  salary_is_predicted: z.union([z.string(), z.number()]).nullish(),
});
const PER_PAGE = 50;
const singleWords = (terms: string[]) => terms.filter((t) => !/\s/.test(t.trim())).slice(0, 40); // keeps the address a sane length

/**
 * The words an empty search uses. Adzuna splits on spaces, so "machine learning" as one of several choices
 * would also match "learning". Phrases are left out, unless there is nothing else.
 */
export const anyWords = (terms: string[]) => (singleWords(terms).length ? singleWords(terms) : terms.slice(0, 1));

/** Pay the employer stated, by the year. Adzuna's own guesses stay a labelled note and never count towards the score. */
function adzunaPay(j: z.infer<typeof adzunaJob>): Pick<RawOpportunity, 'salaryMin' | 'salaryMax' | 'salaryCurrency' | 'salaryRaw'> {
  const given = [j.salary_min, j.salary_max].filter((n): n is number => !!n);
  if (!given.length) return {};
  const [low, high] = [Math.min(...given), Math.max(...given)];
  const words = `AUD ${[...new Set([low, high])].map((n) => Math.round(n).toLocaleString('en-AU')).join(' to ')}`;
  if (String(j.salary_is_predicted) === '1') return { salaryRaw: `${words} (Adzuna's estimate)` };
  if (high < 10_000) return { salaryRaw: words }; // an hourly or daily rate, not a year's pay
  return { salaryMin: j.salary_min ? low : null, salaryMax: j.salary_max ? high : null, salaryCurrency: 'AUD' };
}

const adzuna = (keys: AdzunaKeys): SourceAdapter => ({
  async fetchJobs({ query, where, anyOf = [], exclude = [] }, fetchImpl) {
    const url = new URL('https://api.adzuna.com/v1/api/jobs/au/search/1');
    const set = (k: string, v: string | undefined) => v && url.searchParams.set(k, v);
    set('app_id', keys.appId);
    set('app_key', keys.appKey);
    set('results_per_page', String(PER_PAGE));
    set('max_days_old', '30');
    set('sort_by', 'date');
    const any = anyWords(anyOf);
    if (query) set('what_and', query);
    else set(singleWords(any).length ? 'what_or' : 'what_phrase', any.join(' '));
    set('what_exclude', singleWords(exclude).join(' '));
    if (where) {
      set('where', where);
      set('distance', '50'); // km. The default of 5 misses most of a city.
    }
    const badKey: [number, string] = [502, "Adzuna didn't accept your key. Check ADZUNA_APP_ID and ADZUNA_APP_KEY in apps/api/.env, then restart the API."];
    const body = await getJson('Adzuna', url, fetchImpl, {
      400: [400, "Adzuna didn't accept that search. Check the place name."],
      401: badKey,
      403: badKey,
      410: badKey, // what their docs say, though the live API sends 401
      429: [429, "You've reached Adzuna's search limit. Try again later."],
    });
    const jobs = listIn('Adzuna', body.results).flatMap((raw) => {
      const parsed = adzunaJob.safeParse(raw);
      if (!parsed.success) return [];
      const j = parsed.data;
      const title = plain(j.title, 200);
      if (!title) return [];
      // ["Australia", "New South Wales", "Sydney", "Parramatta"] reads as "Parramatta, Sydney, New South Wales",
      // so a suburb still counts as being in Sydney.
      const area = (j.location?.area ?? []).slice(1).reverse().join(', ');
      return [{
        source: 'ADZUNA',
        sourceJobId: String(j.id),
        title,
        companyName: plain(j.company?.display_name, 200) ?? 'Company not named',
        locationRaw: plain(area || j.location?.display_name, 200),
        ...adzunaPay(j),
        experienceLevel: titleLevel(title),
        descriptionText: plain(j.description, 100_000),
        postingUrl: httpOnly(j.redirect_url),
        postedDate: isoDay(j.created),
      }];
    });
    const count = typeof body.count === 'number' ? body.count : 0;
    return { jobs, ...(count > jobs.length && jobs.length >= PER_PAGE ? { total: count } : {}) };
  },
});

export interface SourceKeys { adzuna?: AdzunaKeys }
const sources = (keys: SourceKeys): Record<string, SourceAdapter | null> => ({
  adzuna: keys.adzuna ? adzuna(keys.adzuna) : null,
  remotive,
});
/** Which sources exist, and whether each is set up. */
export const sourceStatus = (keys: SourceKeys) => Object.entries(sources(keys)).map(([id, adapter]) => ({ id, ready: adapter !== null }));

export async function runDiscovery(db: Db, source: string, search: JobSearch = {}, fetchImpl: Fetch = fetch, keys: SourceKeys = {}) {
  const adapter = Object.hasOwn(sources(keys), source) ? sources(keys)[source] : undefined;
  if (adapter === undefined) throw new HttpError(400, `Unknown source: ${source}`);
  if (adapter === null) throw new HttpError(409, 'Adzuna needs a free key first. Find jobs shows how to add one.');
  const { jobs, total } = await adapter.fetchJobs(search, fetchImpl);
  const tally = { fetched: jobs.length, created: 0, updated: 0, unchanged: 0 };
  for (const j of jobs) tally[(await upsertOpportunity(db, j)).outcome]++;
  return { ...tally, ...(total ? { total } : {}) };
}

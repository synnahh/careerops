import { z } from 'zod';
import type { Db } from './db/types.js';
import { webUrl } from './limits.js';
import { HttpError, upsertOpportunity, type RawOpportunity } from './services.js';

type Fetch = typeof fetch;
export interface SourceAdapter {
  fetchJobs(query: string | undefined, fetchImpl: Fetch): Promise<RawOpportunity[]>;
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
const cut = (v: string | null | undefined, max: number) => (v ? v.slice(0, max) : null);
const httpOnly = (u: string) => (webUrl.safeParse(u).success ? u : null);
const isoDay = (v: string | null | undefined) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
export const DISCOVERY_TIMEOUT_MS = 20_000;
const MAX_JOBS = 1_000;

// Remotive's public API (https://remotive.com/api/remote-jobs). Their terms ask for
// attribution/linking back and very low request volume, so discovery is on-demand only.
const remotive: SourceAdapter = {
  async fetchJobs(query, fetchImpl) {
    const url = new URL('https://remotive.com/api/remote-jobs');
    if (query) url.searchParams.set('search', query);
    let res: Response;
    try {
      res = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS) });
    } catch {
      throw new HttpError(502, "Couldn't reach Remotive. Check your connection and try again.");
    }
    if (!res.ok) throw new HttpError(502, `Remotive responded ${res.status}`);
    const body = (await res.json().catch(() => null)) as { jobs?: unknown } | null;
    if (!body || !Array.isArray(body.jobs)) throw new HttpError(502, 'Remotive sent something unexpected');
    return body.jobs.slice(0, MAX_JOBS).flatMap((raw) => {
      const parsed = remotiveJob.safeParse(raw);
      if (!parsed.success) return [];
      const j = parsed.data;
      return [{
        source: 'REMOTIVE',
        sourceJobId: String(j.id).slice(0, 200),
        title: j.title.slice(0, 200),
        companyName: j.company_name.slice(0, 200),
        locationRaw: cut(j.candidate_required_location, 200),
        workMode: 'remote' as const,
        salaryRaw: cut(j.salary, 200),
        descriptionText: j.description ? stripHtml(j.description).slice(0, 100_000) : null,
        postingUrl: httpOnly(j.url),
        postedDate: isoDay(j.publication_date),
      }];
    });
  },
};

export const SOURCES: Record<string, SourceAdapter> = { remotive };

export async function runDiscovery(db: Db, source: string, query?: string, fetchImpl: Fetch = fetch) {
  const adapter = SOURCES[source];
  if (!adapter) throw new HttpError(400, `Unknown source: ${source}`);
  const jobs = await adapter.fetchJobs(query, fetchImpl);
  const tally = { fetched: jobs.length, created: 0, updated: 0, unchanged: 0 };
  for (const j of jobs) tally[(await upsertOpportunity(db, j)).outcome]++;
  return tally;
}

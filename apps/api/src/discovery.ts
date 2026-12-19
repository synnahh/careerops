import type { Db } from './db/types.js';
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

interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  publication_date: string;
  candidate_required_location?: string;
  salary?: string;
  description?: string;
}

// Remotive's public API (https://remotive.com/api/remote-jobs). Their terms ask for
// attribution/linking back and very low request volume, so discovery is on-demand only.
const remotive: SourceAdapter = {
  async fetchJobs(query, fetchImpl) {
    const url = new URL('https://remotive.com/api/remote-jobs');
    if (query) url.searchParams.set('search', query);
    const res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new HttpError(502, `Remotive responded ${res.status}`);
    const body = (await res.json()) as { jobs?: RemotiveJob[] };
    return (body.jobs ?? []).map((j) => ({
      source: 'REMOTIVE',
      sourceJobId: String(j.id),
      title: j.title,
      companyName: j.company_name,
      locationRaw: j.candidate_required_location ?? null,
      workMode: 'remote' as const,
      salaryRaw: j.salary || null,
      descriptionText: j.description ? stripHtml(j.description) : null,
      postingUrl: j.url,
      postedDate: j.publication_date?.slice(0, 10) ?? null,
    }));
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

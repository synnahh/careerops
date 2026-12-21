const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: init?.method ?? 'GET',
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

export interface Breakdown {
  score: number;
  dimensions: Record<string, { value: number; weight: number; reason: string }>;
  matchedTerms: string[];
  missingTerms: string[];
  skills: { have: string[]; gaps: string[] };
}
export interface Opportunity {
  id: number;
  title: string;
  companyName: string;
  locationRaw: string | null;
  workMode: string | null;
  postingUrl: string | null;
  source: string;
  match: { score: number; breakdown: Breakdown } | null;
}
export interface SearchProfile {
  id: number;
  name: string;
  isActive: boolean;
  description: string | null;
}
export interface Application {
  id: number;
  state: string;
  notes: string | null;
  resumeVersionId: number | null;
  opportunity: { id: number; title: string; companyName: string; postingUrl: string | null };
}
export interface Summary {
  totals: { applications: number; submitted: number };
  byState: Record<string, number>;
  responseRatePct: number | null;
  interviewRatePct: number | null;
  byResumeVersion: { resumeVersionId: number; label: string; submitted: number; interviews: number }[];
  bySearchProfile: { searchProfileId: number; name: string; applications: number; submitted: number; interviews: number }[];
}

export function groupByState(apps: Application[]): Record<string, Application[]> {
  const out: Record<string, Application[]> = {};
  for (const a of apps) (out[a.state] ??= []).push(a);
  return out;
}

export const fmtPct = (n: number | null) => (n === null ? '—' : `${n}%`);

export interface Contact {
  id: number;
  name: string;
  companyName: string;
  handle: string;
  doNotContact: boolean;
}
export interface Message {
  id: number;
  body: string;
  status: 'DRAFT' | 'APPROVED' | 'SENT' | 'DISCARDED';
  contact: Contact;
}

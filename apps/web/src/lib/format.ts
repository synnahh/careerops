import type { JobFacts, State, WorkMode } from './types';

export const STATE_LABEL: Record<State, string> = {
  DISCOVERED: 'Discovered', REVIEWING: 'Reviewing', SHORTLISTED: 'Shortlisted', PREPARING: 'Preparing', READY_FOR_REVIEW: 'Ready for review',
  SUBMITTED: 'Submitted', INTERVIEWING: 'Interviewing', OFFER: 'Offer', ACCEPTED: 'Accepted', REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn', LAPSED: 'Lapsed',
};
export const OPEN_STATES: State[] = ['DISCOVERED', 'REVIEWING', 'SHORTLISTED', 'PREPARING', 'READY_FOR_REVIEW', 'SUBMITTED', 'INTERVIEWING', 'OFFER'];
export const CLOSED_STATES: State[] = ['ACCEPTED', 'REJECTED', 'WITHDRAWN', 'LAPSED'];
export const isClosed = (s: State) => CLOSED_STATES.includes(s);

// The natural step forward, shown as the main button. Everything else is secondary.
export function mainStep(from: State, allowed: State[]): State | null {
  const next = OPEN_STATES[OPEN_STATES.indexOf(from) + 1];
  if (from === 'OFFER') return allowed.includes('ACCEPTED') ? 'ACCEPTED' : null;
  return next && allowed.includes(next) ? next : null;
}
export const STEP_LABEL: Record<State, string> = {
  DISCOVERED: 'Move to discovered', REVIEWING: 'Start reviewing', SHORTLISTED: 'Shortlist', PREPARING: 'Start preparing', READY_FOR_REVIEW: 'Mark ready for review',
  SUBMITTED: 'I submitted it', INTERVIEWING: 'Got an interview', OFFER: 'Got an offer', ACCEPTED: 'Accept offer', REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn', LAPSED: 'Lapsed',
};

export const MODE_LABEL: Record<WorkMode, string> = { onsite: 'On site', hybrid: 'Hybrid', remote: 'Remote' };
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const pct = (n: number | null) => (n === null ? '–' : `${Math.round(n)}%`);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function salary(j: Pick<JobFacts, 'salaryMin' | 'salaryMax' | 'salaryCurrency'>): string | null {
  const k = (v: string) => (Number(v) >= 1000 ? `${Math.round(Number(v) / 1000)}k` : v);
  const cur = j.salaryCurrency ? `${j.salaryCurrency} ` : '';
  if (j.salaryMin && j.salaryMax) return `${cur}${k(j.salaryMin)} to ${k(j.salaryMax)}`;
  if (j.salaryMin) return `${cur}from ${k(j.salaryMin)}`;
  if (j.salaryMax) return `${cur}up to ${k(j.salaryMax)}`;
  return null;
}
export const place = (j: Pick<JobFacts, 'locationRaw' | 'workMode'>) =>
  [j.locationRaw, j.workMode && !(j.locationRaw ?? '').toLowerCase().includes(j.workMode) ? MODE_LABEL[j.workMode] : null].filter(Boolean).join(' · ');

const DAY = 86_400_000;
export function ago(iso: string, now = Date.now()): string {
  const d = Math.floor((now - Date.parse(iso)) / DAY);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 14) return `${d} days ago`;
  if (d < 60) return `${Math.floor(d / 7)} weeks ago`;
  return `${Math.floor(d / 30)} months ago`;
}
export function closing(date: string | null, now = new Date()): { text: string; soon: boolean } | null {
  if (!date) return null;
  const d = Math.round((Date.parse(date) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / DAY);
  if (d < 0) return { text: 'Closed', soon: false };
  return { text: d === 0 ? 'Closes today' : d === 1 ? 'Closes tomorrow' : `Closes in ${d} days`, soon: d <= 7 };
}
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

// Postings come from outside sources: only ever link to web addresses.
export function safeUrl(url: string | null): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

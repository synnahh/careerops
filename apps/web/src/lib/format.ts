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
  if (j.salaryMin && j.salaryMin === j.salaryMax) return `${cur}${k(j.salaryMin)}`;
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

const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const midnight = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
export function dayName(date: string, today: string): string {
  const d = Math.round((Date.parse(date) - Date.parse(today)) / DAY);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  return new Date(`${date}T00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
// "Tomorrow at 10:00 am". Falls back to a plain date once it is more than a day away.
export function when(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const d = Math.round((midnight(at) - midnight(now)) / DAY);
  const day = d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d === -1 ? 'Yesterday' : at.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} at ${time(at)}`;
}
export const midSentence = (s: string) => s.replace(/^(Today|Tomorrow|Yesterday)/, (w) => w.toLowerCase());
// For <input type="datetime-local">, which wants local time with no zone.
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

// Skills are stored in lower case. Show the ones people write a particular way.
const SKILL_NAME: Record<string, string> = {
  typescript: 'TypeScript', javascript: 'JavaScript', postgresql: 'PostgreSQL', mysql: 'MySQL', mongodb: 'MongoDB', graphql: 'GraphQL', sql: 'SQL', nosql: 'NoSQL',
  aws: 'AWS', gcp: 'GCP', html: 'HTML', css: 'CSS', php: 'PHP', api: 'API', rest: 'REST', ci: 'CI', 'ci/cd': 'CI/CD', node: 'Node.js', 'node.js': 'Node.js', 'next.js': 'Next.js', 'vue.js': 'Vue.js',
  github: 'GitHub', gitlab: 'GitLab', devops: 'DevOps', fastapi: 'FastAPI', 'c#': 'C#', 'c++': 'C++', '.net': '.NET', ios: 'iOS', qa: 'QA', ui: 'UI', ux: 'UX',
};
export const skillName = (s: string) => SKILL_NAME[s.toLowerCase()] ?? capital(s);

// Same whole-word rule the API scores with (apps/api/src/matching.ts), so counts agree.
export function mentions(text: string, term: string): boolean {
  const t = term.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return t !== '' && new RegExp(`(?<![a-z0-9+#])${t}s?(?![a-z0-9+#])`).test(text.toLowerCase());
}

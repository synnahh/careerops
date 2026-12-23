// Dashboard read model. Pure functions over rows, so every number is testable.
import { and, eq, gt } from 'drizzle-orm';
import { TERMINAL_STATES, type ApplicationState } from './applicationState.js';
import * as s from './db/schema.js';
import type { Db } from './db/types.js';
import { DAILY_SEND_LIMIT } from './outreach.js';
import { analyticsSummary, opportunitiesWithMatches } from './services.js';
import { mentions } from './matching.js';

const DAY = 86_400_000;
export const FOLLOW_UP_DAYS = 14;
export const CLOSING_SOON_DAYS = 7;
const STRONG_MATCH = 80;
const DECENT_MATCH = 60;
export const UPCOMING_DAYS = 14;

// The API runs on the user's own computer, so "today" and "this week" follow its clock, not UTC.
const startOfDay = (d: Date, plus = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus);
export const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface AppRow {
  id: number;
  state: ApplicationState;
}
export interface ChangeRow {
  applicationId: number;
  toState: ApplicationState;
  changedAt: Date;
}

const STAGES: { key: string; label: string; reachedBy: ApplicationState[] }[] = [
  { key: 'tracked', label: 'Tracked', reachedBy: ['DISCOVERED'] },
  { key: 'prepared', label: 'Prepared', reachedBy: ['PREPARING'] },
  { key: 'submitted', label: 'Submitted', reachedBy: ['SUBMITTED'] },
  { key: 'interviewing', label: 'Interviewing', reachedBy: ['INTERVIEWING'] },
  { key: 'offer', label: 'Offer', reachedBy: ['OFFER'] },
  { key: 'accepted', label: 'Accepted', reachedBy: ['ACCEPTED'] },
];

export interface FlowStage {
  key: string;
  label: string;
  reached: number;
  advanced: number;
  open: number;
  closed: number;
}

// reached = advanced + open + closed at every stage, so widths always reconcile.
export function flowStages(apps: AppRow[], changes: ChangeRow[]): FlowStage[] {
  const furthest = new Map<number, number>();
  for (const a of apps) furthest.set(a.id, 0);
  for (const c of changes) {
    const i = STAGES.findIndex((st) => st.reachedBy.includes(c.toState));
    if (i > (furthest.get(c.applicationId) ?? Infinity)) furthest.set(c.applicationId, i);
  }
  return STAGES.map((st, i) => {
    const here = apps.filter((a) => furthest.get(a.id) === i);
    const reached = apps.filter((a) => furthest.get(a.id)! >= i).length;
    const closed = here.filter((a) => a.state !== 'ACCEPTED' && TERMINAL_STATES.includes(a.state)).length;
    return { key: st.key, label: st.label, reached, advanced: reached - here.length, open: here.length - closed, closed };
  });
}

export function weekly(changes: ChangeRow[], now: Date, weeks = 12) {
  const sinceMonday = (now.getDay() + 6) % 7;
  return Array.from({ length: weeks }, (_, i) => {
    const offset = -sinceMonday - (weeks - 1 - i) * 7;
    const [start, end] = [startOfDay(now, offset), startOfDay(now, offset + 7)];
    const count = (to: ApplicationState) => changes.filter((c) => c.toState === to && c.changedAt >= start && c.changedAt < end).length;
    return { weekStart: localDate(start), submitted: count('SUBMITTED'), interviews: count('INTERVIEWING') };
  });
}

export function medianDaysToReply(changes: ChangeRow[]): number | null {
  const days: number[] = [];
  for (const sub of changes.filter((c) => c.toState === 'SUBMITTED')) {
    const reply = changes
      .filter((c) => c.applicationId === sub.applicationId && c.changedAt > sub.changedAt && ['INTERVIEWING', 'REJECTED'].includes(c.toState))
      .sort((a, b) => a.changedAt.getTime() - b.changedAt.getTime())[0];
    if (reply) days.push((reply.changedAt.getTime() - sub.changedAt.getTime()) / DAY);
  }
  if (days.length === 0) return null;
  days.sort((a, b) => a - b);
  const mid = Math.floor(days.length / 2);
  return Math.round(days.length % 2 ? days[mid]! : (days[mid - 1]! + days[mid]!) / 2);
}

export interface Attention {
  kind: 'offer' | 'review' | 'interview' | 'event' | 'closing' | 'follow_up' | 'outreach' | 'match';
  title: string;
  detail: string;
  view: 'pipeline' | 'opportunities' | 'outreach';
  id: number;
  at?: Date; // when it happens, if it has a time
}
export interface Upcoming {
  kind: 'event' | 'closing' | 'match';
  date: string; // local calendar day
  at?: Date;
  title: string;
  detail: string;
  view: 'pipeline' | 'opportunities';
  id: number;
}
const ORDER: Attention['kind'][] = ['offer', 'review', 'interview', 'event', 'closing', 'outreach', 'follow_up', 'match'];

export const daysUntil = (date: string, now: Date) =>
  Math.round((Date.parse(date) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / DAY);
const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

export async function applicationsDetailed(db: Db) {
  const rows = await db
    .select({ application: s.application, opportunity: s.opportunity })
    .from(s.application)
    .innerJoin(s.opportunity, eq(s.opportunity.id, s.application.opportunityId));
  const changes = await db.select().from(s.applicationStateChange);
  const matches = await db.select().from(s.opportunityMatch);
  const [active] = await db.select().from(s.searchProfile).where(eq(s.searchProfile.isActive, true));
  return rows
    .map(({ application, opportunity: o }) => {
      const last = changes
        .filter((c) => c.applicationId === application.id)
        .reduce((m, c) => (c.changedAt > m ? c.changedAt : m), application.createdAt);
      const match = matches.find((m) => m.opportunityId === o.id && m.searchProfileId === active?.id);
      return {
        ...application,
        lastChangeAt: last,
        score: match ? Number(match.score) : null,
        opportunity: {
          id: o.id,
          title: o.title,
          companyName: o.companyName,
          postingUrl: o.postingUrl,
          locationRaw: o.locationRaw,
          workMode: o.workMode,
          salaryMin: o.salaryMin,
          salaryMax: o.salaryMax,
          salaryCurrency: o.salaryCurrency,
          closingDate: o.closingDate,
        },
      };
    })
    .sort((a, b) => b.lastChangeAt.getTime() - a.lastChangeAt.getTime());
}

export async function outreachQuota(db: Db, now = new Date()) {
  const sent = await db
    .select({ id: s.outreachMessage.id })
    .from(s.outreachMessage)
    .where(and(eq(s.outreachMessage.status, 'SENT'), gt(s.outreachMessage.sentAt, new Date(now.getTime() - DAY))));
  return { sentLast24h: sent.length, limit: DAILY_SEND_LIMIT };
}

export async function dashboard(db: Db, now = new Date()) {
  const apps = await applicationsDetailed(db);
  const changes = await db.select().from(s.applicationStateChange);
  const [active] = await db.select().from(s.searchProfile).where(eq(s.searchProfile.isActive, true));
  const opps = (await opportunitiesWithMatches(db, active?.id ?? null)).filter((o) => o.status === 'ACTIVE');
  const trackedOpps = new Set(apps.map((a) => a.opportunityId));
  const messages = await db
    .select({ m: s.outreachMessage, c: s.contact })
    .from(s.outreachMessage)
    .innerJoin(s.contact, eq(s.contact.id, s.outreachMessage.contactId));

  const attention: Attention[] = [];
  const upcoming: Upcoming[] = [];
  const horizon = startOfDay(now, UPCOMING_DAYS);
  const closesWithin = (date: string | null, days: number): date is string => date !== null && daysUntil(date, now) >= 0 && daysUntil(date, now) < days;
  for (const a of apps) {
    const name = `${a.opportunity.title}, ${a.opportunity.companyName}`;
    const idle = Math.floor((now.getTime() - a.lastChangeAt.getTime()) / DAY);
    const push = (kind: Attention['kind'], title: string, at?: Date) =>
      attention.push({ kind, title, detail: name, view: 'pipeline', id: a.id, at });
    const open = !TERMINAL_STATES.includes(a.state);
    const planned = open && a.nextStepAt && a.nextStepAt >= startOfDay(now) ? a.nextStepAt : undefined;
    const label = a.nextStep ?? (a.state === 'INTERVIEWING' ? 'Interview' : 'Reminder');
    if (planned && planned < horizon) upcoming.push({ kind: 'event', date: localDate(planned), at: planned, title: label, detail: name, view: 'pipeline', id: a.id });
    if (a.state === 'OFFER') push('offer', 'Respond to your offer');
    if (a.state === 'READY_FOR_REVIEW') {
      const closes = a.opportunity.closingDate;
      push('review', closesWithin(closes, CLOSING_SOON_DAYS + 1) ? `Review and submit, closes ${inDays(daysUntil(closes, now))}` : 'Review and submit');
    }
    if (a.state === 'INTERVIEWING') {
      const over = a.nextStepAt !== null && a.nextStepAt < now;
      push('interview', over ? 'How did it go? Record what happened' : 'Prepare for your interview', a.nextStepAt ?? undefined);
    } else if (planned && planned < startOfDay(now, 2)) push('event', label, planned);
    if (a.state === 'SUBMITTED' && idle >= FOLLOW_UP_DAYS && !planned) push('follow_up', `No reply in ${idle} days. Follow up?`);
    if (['DISCOVERED', 'REVIEWING', 'SHORTLISTED', 'PREPARING', 'READY_FOR_REVIEW'].includes(a.state) && a.opportunity.closingDate) {
      const d = daysUntil(a.opportunity.closingDate, now);
      if (a.state !== 'READY_FOR_REVIEW' && d >= 0 && d <= CLOSING_SOON_DAYS) push('closing', `Applications close ${inDays(d)}`);
      if (closesWithin(a.opportunity.closingDate, UPCOMING_DAYS)) {
        upcoming.push({ kind: 'closing', date: a.opportunity.closingDate, title: 'Applications close', detail: name, view: 'pipeline', id: a.id });
      }
    }
  }
  for (const { m, c } of messages) {
    if (m.status === 'APPROVED') attention.push({ kind: 'outreach', title: `Send your message to ${c.name}`, detail: c.companyName, view: 'outreach', id: m.id });
    if (m.status === 'DRAFT') attention.push({ kind: 'outreach', title: `Approve your draft to ${c.name}`, detail: c.companyName, view: 'outreach', id: m.id });
  }
  const untracked = opps
    .filter((o) => o.match && !trackedOpps.has(o.id) && !(o.match.breakdown as { excluded?: boolean }).excluded)
    .sort((a, b) => b.match!.score - a.match!.score);
  const best = untracked[0];
  if (best && best.match!.score >= STRONG_MATCH) {
    attention.push({ kind: 'match', title: `${Math.round(best.match!.score)} match you haven't tracked`, detail: `${best.title}, ${best.companyName}`, view: 'opportunities', id: best.id });
  }
  for (const o of untracked) {
    if (o.match!.score >= DECENT_MATCH && closesWithin(o.closingDate, UPCOMING_DAYS)) {
      upcoming.push({ kind: 'match', date: o.closingDate, title: `${Math.round(o.match!.score)} match closes`, detail: `${o.title}, ${o.companyName}`, view: 'opportunities', id: o.id });
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date) || (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity) || 0);

  // Everyone you're waiting to hear from, longest first.
  const waiting = apps
    .filter((a) => a.state === 'SUBMITTED')
    .map((a) => ({
      id: a.id,
      title: a.opportunity.title,
      companyName: a.opportunity.companyName,
      days: Math.floor((now.getTime() - (a.submittedAt ?? a.lastChangeAt).getTime()) / DAY),
    }))
    .sort((a, b) => b.days - a.days);

  attention.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));

  const skills = await db.select().from(s.skill);
  const mine = new Set((await db.select().from(s.candidateSkill)).map((k) => k.skillId));
  const skillDemand = skills
    .map((k) => ({
      name: k.name,
      have: mine.has(k.id),
      postings: opps.filter((o) => mentions(`${o.title}\n${o.descriptionText ?? ''}`.toLowerCase(), k.name)).length,
    }))
    .filter((k) => k.postings > 0)
    .sort((a, b) => b.postings - a.postings)
    .slice(0, 8);

  const byId = new Map(apps.map((a) => [a.id, a]));
  const activity = [...changes]
    .sort((a, b) => b.changedAt.getTime() - a.changedAt.getTime() || b.id - a.id)
    .slice(0, 8)
    .map((c) => ({
      id: c.id,
      applicationId: c.applicationId,
      toState: c.toState,
      at: c.changedAt,
      title: byId.get(c.applicationId)!.opportunity.title,
      companyName: byId.get(c.applicationId)!.opportunity.companyName,
    }));

  return {
    summary: await analyticsSummary(db),
    medianDaysToReply: medianDaysToReply(changes),
    openApplications: apps.filter((a) => !TERMINAL_STATES.includes(a.state)).length,
    activeOpportunities: opps.length,
    activeProfile: active ? { id: active.id, name: active.name } : null,
    attention,
    upcoming,
    waiting,
    followUpDays: FOLLOW_UP_DAYS,
    today: localDate(now),
    flow: flowStages(apps, changes),
    weekly: weekly(changes, now),
    skillDemand,
    topMatches: untracked.slice(0, 5).map((o) => ({ id: o.id, title: o.title, companyName: o.companyName, locationRaw: o.locationRaw, workMode: o.workMode, score: o.match!.score })),
    activity,
  };
}

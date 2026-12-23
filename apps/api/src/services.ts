import { createHash } from 'node:crypto';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { canTransition, TERMINAL_STATES, type ApplicationState } from './applicationState.js';
import type { Db } from './db/types.js';
import * as s from './db/schema.js';
import { scoreOpportunity, type Level, type MatchProfile } from './matching.js';

const num = (v: string | null | undefined) => (v === null || v === undefined ? null : Number(v));
const numStr = (v: number | null | undefined) => (v === null || v === undefined ? null : String(v));
export const normaliseSkill = (n: string) => n.trim().toLowerCase();

export class HttpError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

// ---------- Search profiles ----------
export async function loadMatchProfile(db: Db, id: number): Promise<MatchProfile> {
  const [p] = await db.select().from(s.searchProfile).where(eq(s.searchProfile.id, id));
  if (!p) throw new HttpError(404, 'Search profile not found');
  const terms = await db.select().from(s.searchProfileTerm).where(eq(s.searchProfileTerm.searchProfileId, id));
  const regions = await db.select().from(s.searchProfileRegion).where(eq(s.searchProfileRegion.searchProfileId, id));
  return {
    includeTerms: terms.filter((t) => t.kind === 'INCLUDE').map((t) => ({ term: t.term, weight: Number(t.weight) })),
    excludeTerms: terms.filter((t) => t.kind === 'EXCLUDE').map((t) => t.term),
    regions: regions.map((r) => r.region),
    workModes: p.workModes,
    salaryFloor: num(p.salaryFloor),
    experienceLevelTarget: p.experienceLevelTarget,
    weights: {
      keywords: Number(p.weightKeywords),
      location: Number(p.weightLocation),
      salary: Number(p.weightSalary),
      experience: Number(p.weightExperience),
      recency: Number(p.weightRecency),
    },
  };
}

// Score every ACTIVE opportunity against a profile, without saving anything.
export async function scoreAll(db: Db, profile: MatchProfile) {
  const opps = await db.select().from(s.opportunity).where(eq(s.opportunity.status, 'ACTIVE'));
  const catalogue = (await db.select().from(s.skill).where(isNull(s.skill.archivedAt))).map((k) => k.name);
  const have = (
    await db
      .select({ name: s.skill.name })
      .from(s.candidateSkill)
      .innerJoin(s.skill, eq(s.skill.id, s.candidateSkill.skillId))
  ).map((r) => r.name);
  return opps.map((o) => ({
    opportunity: o,
    result: scoreOpportunity(
      {
        title: o.title,
        descriptionText: o.descriptionText,
        locationRaw: o.locationRaw,
        locationNormalized: o.locationNormalized,
        workMode: o.workMode,
        salaryMin: num(o.salaryMin),
        salaryMax: num(o.salaryMax),
        experienceLevel: o.experienceLevel,
        postedAt: o.postedDate ? new Date(o.postedDate) : o.firstSeenAt,
      },
      profile,
      { have, catalogue },
    ),
  }));
}

// Recompute and persist matches for every ACTIVE opportunity against one profile.
export async function rescore(db: Db, searchProfileId: number): Promise<number> {
  const rows = (await scoreAll(db, await loadMatchProfile(db, searchProfileId))).map(({ opportunity, result }) => ({
    opportunityId: opportunity.id,
    searchProfileId,
    score: String(result.score),
    scoreBreakdown: result,
    computedAt: new Date(),
  }));
  if (rows.length === 0) return 0;
  await db
    .insert(s.opportunityMatch)
    .values(rows)
    .onConflictDoUpdate({
      target: [s.opportunityMatch.opportunityId, s.opportunityMatch.searchProfileId],
      set: {
        score: sql`excluded.score`,
        scoreBreakdown: sql`excluded.score_breakdown`,
        computedAt: sql`excluded.computed_at`,
      },
    });
  return rows.length;
}

// ---------- Opportunities / discovery ----------
export interface RawOpportunity {
  title: string;
  companyName: string;
  source: string;
  sourceJobId?: string;
  locationRaw?: string | null;
  workMode?: 'onsite' | 'hybrid' | 'remote' | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  salaryRaw?: string | null;
  experienceLevel?: Level | null;
  descriptionText?: string | null;
  postingUrl?: string | null;
  postedDate?: string | null;
  closingDate?: string | null;
  rawPayload?: unknown;
}

const MATERIAL: (keyof RawOpportunity)[] = [
  'title',
  'companyName',
  'locationRaw',
  'workMode',
  'salaryMin',
  'salaryMax',
  'salaryRaw',
  'experienceLevel',
  'descriptionText',
  'closingDate',
];

export function normaliseLocation(raw: string | null | undefined): string | null {
  const t = raw?.trim().replace(/\s+/g, ' ');
  return t ? t.toLowerCase() : null;
}

export function fallbackJobId(o: Pick<RawOpportunity, 'title' | 'companyName' | 'locationRaw'>): string {
  return createHash('sha256')
    .update(`${o.companyName}|${o.title}|${o.locationRaw ?? ''}`.toLowerCase())
    .digest('hex')
    .slice(0, 24);
}

export async function upsertOpportunity(
  db: Db,
  raw: RawOpportunity,
): Promise<{ id: number; outcome: 'created' | 'updated' | 'unchanged' }> {
  const sourceJobId = raw.sourceJobId ?? fallbackJobId(raw);
  const values = {
    title: raw.title.trim(),
    companyName: raw.companyName.trim(),
    locationRaw: raw.locationRaw ?? null,
    locationNormalized: normaliseLocation(raw.locationRaw),
    workMode: raw.workMode ?? null,
    salaryMin: numStr(raw.salaryMin),
    salaryMax: numStr(raw.salaryMax),
    salaryCurrency: raw.salaryCurrency ?? null,
    salaryRaw: raw.salaryRaw ?? null,
    experienceLevel: raw.experienceLevel ?? null,
    descriptionText: raw.descriptionText ?? null,
    postingUrl: raw.postingUrl ?? null,
    postedDate: raw.postedDate ?? null,
    closingDate: raw.closingDate ?? null,
    rawPayload: raw.rawPayload ?? null,
  };
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(s.opportunity)
      .where(and(eq(s.opportunity.source, raw.source), eq(s.opportunity.sourceJobId, sourceJobId)));
    if (!existing) {
      const [row] = await tx
        .insert(s.opportunity)
        .values({ ...values, source: raw.source, sourceJobId })
        .returning({ id: s.opportunity.id });
      return { id: row!.id, outcome: 'created' as const };
    }
    const real = MATERIAL.filter((k) => {
      const col = k as keyof typeof values;
      const before = existing[col as keyof typeof existing] ?? null;
      const after = values[col] ?? null;
      if (k === 'salaryMin' || k === 'salaryMax') return num(before as string | null) !== num(after as string | null);
      return before !== after;
    }).map(String);
    await tx
      .update(s.opportunity)
      // Seen again, so it is live. A posting the user dismissed (REMOVED) stays dismissed.
      .set({ ...(real.length ? values : {}), lastSeenAt: new Date(), status: existing.status === 'REMOVED' ? 'REMOVED' : 'ACTIVE' })
      .where(eq(s.opportunity.id, existing.id));
    if (real.length) {
      await tx
        .insert(s.opportunitySnapshot)
        .values({ opportunityId: existing.id, changedFields: real, rawPayload: existing.rawPayload });
    }
    return { id: existing.id, outcome: real.length ? ('updated' as const) : ('unchanged' as const) };
  });
}

// ---------- Applications ----------
export async function createApplication(
  db: Db,
  input: { opportunityId: number; searchProfileId?: number | null; notes?: string | null; priority?: number | null },
) {
  const [opp] = await db.select({ id: s.opportunity.id }).from(s.opportunity).where(eq(s.opportunity.id, input.opportunityId));
  if (!opp) throw new HttpError(404, 'Opportunity not found');
  return db.transaction(async (tx) => {
    const open = await tx
      .select({ id: s.application.id, state: s.application.state })
      .from(s.application)
      .where(eq(s.application.opportunityId, input.opportunityId));
    if (open.some((a) => !TERMINAL_STATES.includes(a.state))) {
      throw new HttpError(409, 'An open application already exists for this opportunity');
    }
    const [app] = await tx
      .insert(s.application)
      .values({
        opportunityId: input.opportunityId,
        searchProfileId: input.searchProfileId ?? null,
        notes: input.notes ?? null,
        priority: input.priority ?? null,
      })
      .returning();
    await tx
      .insert(s.applicationStateChange)
      .values({ applicationId: app!.id, fromState: null, toState: 'DISCOVERED', actor: 'USER', reason: 'Created' });
    return app!;
  });
}

export async function transitionApplication(db: Db, id: number, to: ApplicationState, reason?: string | null) {
  return db.transaction(async (tx) => {
    const [app] = await tx.select().from(s.application).where(eq(s.application.id, id)).for('update');
    if (!app) throw new HttpError(404, 'Application not found');
    if (!canTransition(app.state, to)) {
      throw new HttpError(409, `Illegal transition ${app.state} -> ${to}`);
    }
    const [updated] = await tx
      .update(s.application)
      .set({ state: to, ...(to === 'SUBMITTED' ? { submittedAt: new Date() } : {}) })
      .where(eq(s.application.id, id))
      .returning();
    await tx
      .insert(s.applicationStateChange)
      .values({ applicationId: id, fromState: app.state, toState: to, actor: 'USER', reason: reason ?? null });
    return updated!;
  });
}

// ---------- Analytics ----------
export async function analyticsSummary(db: Db) {
  const apps = await db.select().from(s.application);
  const changes = await db.select().from(s.applicationStateChange);
  const byState: Record<string, number> = {};
  for (const a of apps) byState[a.state] = (byState[a.state] ?? 0) + 1;

  const reached = (appId: number, states: string[]) =>
    changes.some((c) => c.applicationId === appId && states.includes(c.toState));
  const submitted = apps.filter((a) => reached(a.id, ['SUBMITTED']));
  const responded = submitted.filter((a) => {
    const subAt = changes.find((c) => c.applicationId === a.id && c.toState === 'SUBMITTED')!.changedAt;
    return changes.some(
      (c) => c.applicationId === a.id && c.changedAt >= subAt && ['INTERVIEWING', 'OFFER', 'ACCEPTED', 'REJECTED'].includes(c.toState),
    );
  });
  const interviewed = submitted.filter((a) => reached(a.id, ['INTERVIEWING']));
  const rate = (n: number, d: number) => (d === 0 ? null : Math.round((n / d) * 1000) / 10);

  const profiles = await db.select().from(s.searchProfile);
  const bySearchProfile = profiles
    .map((p) => {
      const sub = submitted.filter((a) => a.searchProfileId === p.id);
      return {
        searchProfileId: p.id,
        name: p.name,
        applications: apps.filter((a) => a.searchProfileId === p.id).length,
        submitted: sub.length,
        interviews: sub.filter((a) => reached(a.id, ['INTERVIEWING'])).length,
      };
    })
    .filter((r) => r.applications > 0);

  const resumes = await db.select().from(s.resumeVersion);
  const byResumeVersion = resumes
    .map((r) => {
      const sub = submitted.filter((a) => a.resumeVersionId === r.id);
      return { resumeVersionId: r.id, label: r.label, submitted: sub.length, interviews: sub.filter((a) => reached(a.id, ['INTERVIEWING'])).length };
    })
    .filter((r) => r.submitted > 0);

  return {
    byResumeVersion,
    totals: { applications: apps.length, submitted: submitted.length },
    byState,
    responseRatePct: rate(responded.length, submitted.length),
    interviewRatePct: rate(interviewed.length, submitted.length),
    bySearchProfile,
  };
}

export async function opportunitiesWithMatches(db: Db, searchProfileId: number | null, ids?: number[]) {
  const opps = ids
    ? await db.select().from(s.opportunity).where(inArray(s.opportunity.id, ids))
    : await db.select().from(s.opportunity);
  const matches = searchProfileId
    ? await db.select().from(s.opportunityMatch).where(eq(s.opportunityMatch.searchProfileId, searchProfileId))
    : [];
  const byOpp = new Map(matches.map((m) => [m.opportunityId, m]));
  return opps.map((o) => ({
    ...o,
    match: byOpp.has(o.id) ? { score: Number(byOpp.get(o.id)!.score), breakdown: byOpp.get(o.id)!.scoreBreakdown } : null,
  }));
}

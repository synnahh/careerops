import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { APPLICATION_STATES, nextStates } from '../applicationState.js';
import * as s from '../db/schema.js';
import type { Db } from '../db/types.js';
import { runDiscovery, SOURCES } from '../discovery.js';
import type { LlmConfig } from '../drafting.js';
import { applicationsDetailed, dashboard } from '../insights.js';
import { registerOutreachRoutes } from './outreach.js';
import {
  analyticsSummary,
  createApplication,
  HttpError,
  normaliseSkill,
  opportunitiesWithMatches,
  rescore,
  scoreAll,
  transitionApplication,
  upsertOpportunity,
} from '../services.js';

const level = z.enum(['student', 'graduate', 'junior', 'mid', 'senior']);
const mode = z.enum(['onsite', 'hybrid', 'remote']);
const id = z.coerce.number().int().positive();
const idParam = z.object({ id });

const profileBody = z.object({
  displayName: z.string().min(1),
  locationBase: z.string().nullish(),
  willingToRelocate: z.boolean().default(false),
  workAuthorization: z.string().nullish(),
  experienceLevel: level,
  headline: z.string().nullish(),
});
const skillsBody = z.array(
  z.object({
    name: z.string().min(1),
    category: z.string().nullish(),
    proficiency: z.enum(['aware', 'working', 'proficient', 'expert']),
    yearsExperience: z.number().nonnegative().nullish(),
    evidence: z.string().nullish(),
  }),
);
const searchProfileBody = z.object({
  name: z.string().min(1),
  description: z.string().nullish(),
  experienceLevelTarget: level.nullish(),
  workModes: z.array(mode).default([]),
  salaryFloor: z.number().nonnegative().nullish(),
  salaryCurrency: z.string().default('AUD'),
  weights: z
    .object({
      keywords: z.number().nonnegative().default(1),
      location: z.number().nonnegative().default(1),
      salary: z.number().nonnegative().default(1),
      experience: z.number().nonnegative().default(1),
      recency: z.number().nonnegative().default(1),
    })
    .default({}),
  includeTerms: z.array(z.object({ term: z.string().min(1), weight: z.number().positive().default(1) })).default([]),
  excludeTerms: z.array(z.string().min(1)).default([]),
  regions: z.array(z.string().min(1)).default([]),
  roleTypes: z.array(z.string().min(1)).default([]),
});
const oppBody = z.object({
  title: z.string().min(1),
  companyName: z.string().min(1),
  locationRaw: z.string().nullish(),
  workMode: mode.nullish(),
  salaryMin: z.number().nonnegative().nullish(),
  salaryMax: z.number().nonnegative().nullish(),
  salaryCurrency: z.string().nullish(),
  experienceLevel: level.nullish(),
  descriptionText: z.string().nullish(),
  postingUrl: z.string().url().nullish(),
  postedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  closingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
});

async function writeSearchProfile(db: Db, profileId: number | null, b: z.infer<typeof searchProfileBody>) {
  return db.transaction(async (tx) => {
    const cols = {
      name: b.name,
      description: b.description ?? null,
      experienceLevelTarget: b.experienceLevelTarget ?? null,
      workModes: b.workModes,
      salaryFloor: b.salaryFloor === null || b.salaryFloor === undefined ? null : String(b.salaryFloor),
      salaryCurrency: b.salaryCurrency,
      weightKeywords: String(b.weights.keywords),
      weightLocation: String(b.weights.location),
      weightSalary: String(b.weights.salary),
      weightExperience: String(b.weights.experience),
      weightRecency: String(b.weights.recency),
    };
    let pid = profileId;
    if (pid === null) {
      const [row] = await tx.insert(s.searchProfile).values(cols).returning({ id: s.searchProfile.id });
      pid = row!.id;
    } else {
      const upd = await tx.update(s.searchProfile).set(cols).where(eq(s.searchProfile.id, pid)).returning({ id: s.searchProfile.id });
      if (upd.length === 0) throw new HttpError(404, 'Search profile not found');
      await tx.delete(s.searchProfileTerm).where(eq(s.searchProfileTerm.searchProfileId, pid));
      await tx.delete(s.searchProfileRegion).where(eq(s.searchProfileRegion.searchProfileId, pid));
      await tx.delete(s.searchProfileRoleType).where(eq(s.searchProfileRoleType.searchProfileId, pid));
    }
    const terms = [
      ...b.includeTerms.map((t) => ({ searchProfileId: pid!, kind: 'INCLUDE' as const, term: t.term, weight: String(t.weight) })),
      ...b.excludeTerms.map((t) => ({ searchProfileId: pid!, kind: 'EXCLUDE' as const, term: t, weight: '1' })),
    ];
    if (terms.length) await tx.insert(s.searchProfileTerm).values(terms);
    if (b.regions.length) await tx.insert(s.searchProfileRegion).values(b.regions.map((region) => ({ searchProfileId: pid!, region })));
    for (const name of b.roleTypes) {
      await tx.insert(s.roleType).values({ name }).onConflictDoNothing();
      const [rt] = await tx.select().from(s.roleType).where(eq(s.roleType.name, name));
      await tx.insert(s.searchProfileRoleType).values({ searchProfileId: pid, roleTypeId: rt!.id });
    }
    return pid;
  });
}

async function getSearchProfile(db: Db, pid: number) {
  const [p] = await db.select().from(s.searchProfile).where(eq(s.searchProfile.id, pid));
  if (!p) throw new HttpError(404, 'Search profile not found');
  const terms = await db.select().from(s.searchProfileTerm).where(eq(s.searchProfileTerm.searchProfileId, pid));
  const regions = await db.select().from(s.searchProfileRegion).where(eq(s.searchProfileRegion.searchProfileId, pid));
  const rts = await db
    .select({ name: s.roleType.name })
    .from(s.searchProfileRoleType)
    .innerJoin(s.roleType, eq(s.roleType.id, s.searchProfileRoleType.roleTypeId))
    .where(eq(s.searchProfileRoleType.searchProfileId, pid));
  return {
    ...p,
    includeTerms: terms.filter((t) => t.kind === 'INCLUDE').map((t) => ({ term: t.term, weight: Number(t.weight) })),
    excludeTerms: terms.filter((t) => t.kind === 'EXCLUDE').map((t) => t.term),
    regions: regions.map((r) => r.region),
    roleTypes: rts.map((r) => r.name),
  };
}

async function activeProfileId(db: Db): Promise<number | null> {
  const [p] = await db.select({ id: s.searchProfile.id }).from(s.searchProfile).where(eq(s.searchProfile.isActive, true));
  return p?.id ?? null;
}

export async function registerRoutes(app: FastifyInstance, db: Db, llm: LlmConfig) {
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) return reply.status(err.statusCode).send({ error: err.message });
    if (err instanceof z.ZodError) return reply.status(400).send({ error: 'Invalid request', issues: err.issues });
    const e = err as { statusCode?: number; code?: string; message: string };
    // Client errors Fastify raises itself, such as malformed JSON.
    if (e.statusCode && e.statusCode < 500) return reply.status(e.statusCode).send({ error: e.message });
    if (e.code === '23505') return reply.status(409).send({ error: 'That name is already in use' });
    if (e.code === '23514') return reply.status(400).send({ error: 'Those values are not valid together' });
    app.log.error(err);
    return reply.status(500).send({ error: 'Internal error' });
  });

  registerOutreachRoutes(app, db, llm);

  app.get('/dashboard', async () => dashboard(db));

  // ----- Candidate profile (single-user singleton) -----
  app.get('/profile', async () => {
    const [p] = await db.select().from(s.candidateProfile).limit(1);
    if (!p) return { profile: null, skills: [] };
    const skills = await db
      .select({
        name: s.skill.name,
        category: s.skill.category,
        proficiency: s.candidateSkill.proficiency,
        yearsExperience: s.candidateSkill.yearsExperience,
        evidence: s.candidateSkill.evidence,
      })
      .from(s.candidateSkill)
      .innerJoin(s.skill, eq(s.skill.id, s.candidateSkill.skillId))
      .where(eq(s.candidateSkill.candidateProfileId, p.id));
    return { profile: p, skills };
  });

  app.put('/profile', async (req) => {
    const b = profileBody.parse(req.body);
    const [existing] = await db.select().from(s.candidateProfile).limit(1);
    if (existing) {
      const [row] = await db.update(s.candidateProfile).set(b).where(eq(s.candidateProfile.id, existing.id)).returning();
      return row;
    }
    const [row] = await db.insert(s.candidateProfile).values(b).returning();
    return row;
  });

  app.put('/profile/skills', async (req, reply) => {
    const [p] = await db.select().from(s.candidateProfile).limit(1);
    if (!p) throw new HttpError(409, 'Create the candidate profile first');
    const list = skillsBody.parse(req.body);
    await db.transaction(async (tx) => {
      await tx.delete(s.candidateSkill).where(eq(s.candidateSkill.candidateProfileId, p.id));
      for (const k of list) {
        const name = normaliseSkill(k.name);
        await tx.insert(s.skill).values({ name, category: k.category ?? null }).onConflictDoUpdate({
          target: s.skill.name,
          set: { archivedAt: null },
        });
        const [row] = await tx.select().from(s.skill).where(eq(s.skill.name, name));
        await tx.insert(s.candidateSkill).values({
          candidateProfileId: p.id,
          skillId: row!.id,
          proficiency: k.proficiency,
          yearsExperience: k.yearsExperience == null ? null : String(k.yearsExperience),
          evidence: k.evidence ?? null,
        });
      }
    });
    const active = await activeProfileId(db);
    if (active) await rescore(db, active);
    return reply.status(204).send();
  });

  // ----- Search profiles -----
  app.get('/search-profiles', async () => {
    const rows = await db.select().from(s.searchProfile).orderBy(s.searchProfile.id);
    return rows.filter((r) => !r.archivedAt);
  });
  app.post('/search-profiles', async (req, reply) => {
    const pid = await writeSearchProfile(db, null, searchProfileBody.parse(req.body));
    return reply.status(201).send(await getSearchProfile(db, pid));
  });
  // Try settings without saving: powers live re-ranking while tuning weights.
  app.post('/search-profiles/preview', async (req) => {
    const b = searchProfileBody.partial({ name: true }).parse(req.body);
    const scored = await scoreAll(db, {
      includeTerms: b.includeTerms,
      excludeTerms: b.excludeTerms,
      regions: b.regions,
      workModes: b.workModes,
      salaryFloor: b.salaryFloor ?? null,
      experienceLevelTarget: b.experienceLevelTarget ?? null,
      weights: b.weights,
    });
    const kept = scored.filter((r) => !r.result.excluded).sort((x, y) => y.result.score - x.result.score);
    return {
      total: scored.length,
      excluded: scored.length - kept.length,
      top: kept.slice(0, 10).map((r) => ({
        id: r.opportunity.id,
        title: r.opportunity.title,
        companyName: r.opportunity.companyName,
        score: r.result.score,
      })),
    };
  });
  app.get('/search-profiles/:id', async (req) => getSearchProfile(db, idParam.parse(req.params).id));
  app.put('/search-profiles/:id', async (req) => {
    const { id: pid } = idParam.parse(req.params);
    await writeSearchProfile(db, pid, searchProfileBody.parse(req.body));
    await rescore(db, pid);
    return getSearchProfile(db, pid);
  });
  app.post('/search-profiles/:id/activate', async (req) => {
    const { id: pid } = idParam.parse(req.params);
    await getSearchProfile(db, pid);
    await db.transaction(async (tx) => {
      await tx.update(s.searchProfile).set({ isActive: false }).where(eq(s.searchProfile.isActive, true));
      await tx.update(s.searchProfile).set({ isActive: true }).where(eq(s.searchProfile.id, pid));
    });
    await rescore(db, pid);
    return getSearchProfile(db, pid);
  });
  app.delete('/search-profiles/:id', async (req, reply) => {
    const { id: pid } = idParam.parse(req.params);
    await db.update(s.searchProfile).set({ archivedAt: new Date(), isActive: false }).where(eq(s.searchProfile.id, pid));
    return reply.status(204).send();
  });
  app.post('/search-profiles/:id/rescore', async (req) => ({ scored: await rescore(db, idParam.parse(req.params).id) }));

  // ----- Opportunities -----
  const listQuery = z.object({
    searchProfileId: id.optional(),
    minScore: z.coerce.number().min(0).max(100).optional(),
    q: z.string().optional(),
    status: z.enum(['ACTIVE', 'EXPIRED', 'CLOSED', 'REMOVED']).default('ACTIVE'),
    includeExcluded: z.enum(['true', 'false']).default('false'),
  });
  app.get('/opportunities', async (req) => {
    const q = listQuery.parse(req.query);
    const pid = q.searchProfileId ?? (await activeProfileId(db));
    let rows = await opportunitiesWithMatches(db, pid);
    rows = rows.filter((r) => r.status === q.status);
    if (q.q) {
      const needle = q.q.toLowerCase();
      rows = rows.filter((r) => `${r.title} ${r.companyName}`.toLowerCase().includes(needle));
    }
    if (q.minScore !== undefined) rows = rows.filter((r) => (r.match?.score ?? 0) >= q.minScore!);
    // Excluded matches are hidden from the ranked view but remain queryable by id.
    if (q.includeExcluded === 'false') rows = rows.filter((r) => !(r.match?.breakdown as { excluded?: boolean } | undefined)?.excluded);
    rows.sort((a, b) => (b.match?.score ?? -1) - (a.match?.score ?? -1));
    const apps = await db.select().from(s.application).orderBy(s.application.id);
    return { searchProfileId: pid, opportunities: rows.map((o) => {
      const mine = apps.filter((a) => a.opportunityId === o.id).at(-1);
      return { ...o, rawPayload: undefined, application: mine ? { id: mine.id, state: mine.state } : null };
    }) };
  });
  app.get('/opportunities/:id', async (req) => {
    const { id: oid } = idParam.parse(req.params);
    const pid = await activeProfileId(db);
    const [row] = await opportunitiesWithMatches(db, pid, [oid]);
    if (!row) throw new HttpError(404, 'Opportunity not found');
    return row;
  });
  app.patch('/opportunities/:id', async (req) => {
    const { id: oid } = idParam.parse(req.params);
    const b = z.object({ status: z.enum(['ACTIVE', 'EXPIRED', 'CLOSED', 'REMOVED']) }).parse(req.body);
    const [row] = await db.update(s.opportunity).set(b).where(eq(s.opportunity.id, oid)).returning({ id: s.opportunity.id, status: s.opportunity.status });
    if (!row) throw new HttpError(404, 'Opportunity not found');
    return row;
  });
  app.post('/opportunities', async (req, reply) => {
    const b = oppBody.parse(req.body);
    const r = await upsertOpportunity(db, { ...b, source: 'MANUAL', sourceJobId: `manual-${crypto.randomUUID()}` });
    const pid = await activeProfileId(db);
    if (pid) await rescore(db, pid);
    return reply.status(201).send(r);
  });
  app.post('/opportunities/import', async (req) => {
    const b = z.object({ source: z.string().min(1), items: z.array(oppBody.extend({ sourceJobId: z.string().optional() })).min(1) }).parse(req.body);
    const tally = { created: 0, updated: 0, unchanged: 0 };
    for (const item of b.items) tally[(await upsertOpportunity(db, { ...item, source: b.source })).outcome]++;
    const pid = await activeProfileId(db);
    if (pid) await rescore(db, pid);
    return tally;
  });

  // ----- Discovery -----
  app.get('/discovery/sources', async () => Object.keys(SOURCES));
  app.post('/discovery/run', async (req) => {
    const b = z.object({ source: z.string(), query: z.string().optional() }).parse(req.body);
    const result = await runDiscovery(db, b.source, b.query);
    const pid = await activeProfileId(db);
    if (pid) await rescore(db, pid);
    return result;
  });

  // ----- Applications -----
  app.get('/applications/transitions', async () => Object.fromEntries(APPLICATION_STATES.map((st) => [st, nextStates(st)])));
  app.get('/applications', async (req) => {
    const q = z.object({ state: z.enum(APPLICATION_STATES).optional() }).parse(req.query);
    const rows = await applicationsDetailed(db);
    return q.state ? rows.filter((r) => r.state === q.state) : rows;
  });
  app.post('/applications', async (req, reply) => {
    const b = z
      .object({ opportunityId: id, searchProfileId: id.nullish(), notes: z.string().nullish(), priority: z.number().int().nullish() })
      .parse(req.body);
    const pid = b.searchProfileId ?? (await activeProfileId(db));
    return reply.status(201).send(await createApplication(db, { ...b, searchProfileId: pid }));
  });
  app.get('/applications/:id', async (req) => {
    const { id: aid } = idParam.parse(req.params);
    const [a] = await db.select().from(s.application).where(eq(s.application.id, aid));
    if (!a) throw new HttpError(404, 'Application not found');
    const history = await db.select().from(s.applicationStateChange).where(eq(s.applicationStateChange.applicationId, aid)).orderBy(s.applicationStateChange.id);
    return { ...a, history };
  });
  app.patch('/applications/:id', async (req) => {
    const { id: aid } = idParam.parse(req.params);
    const b = z.object({ notes: z.string().nullish(), priority: z.number().int().nullish(), externalRef: z.string().nullish(), resumeVersionId: id.nullish() }).parse(req.body);
    if (b.resumeVersionId) {
      const [r] = await db.select().from(s.resumeVersion).where(eq(s.resumeVersion.id, b.resumeVersionId));
      if (!r) throw new HttpError(404, 'Resume version not found');
    }
    const [row] = await db.update(s.application).set(b).where(eq(s.application.id, aid)).returning();
    if (!row) throw new HttpError(404, 'Application not found');
    return row;
  });
  // The human-review checkpoint is structural: SUBMITTED is only reachable from READY_FOR_REVIEW.
  app.post('/applications/:id/transition', async (req) => {
    const { id: aid } = idParam.parse(req.params);
    const b = z.object({ to: z.enum(APPLICATION_STATES), reason: z.string().nullish() }).parse(req.body);
    return transitionApplication(db, aid, b.to, b.reason);
  });

  // ----- Analytics -----
  app.get('/analytics/summary', async () => analyticsSummary(db));

}

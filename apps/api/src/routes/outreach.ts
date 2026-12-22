import { desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import * as s from '../db/schema.js';
import type { Db } from '../db/types.js';
import { draft, type LlmConfig } from '../drafting.js';
import { actOnMessage, createDraft, editMessage } from '../outreach.js';
import { outreachQuota } from '../insights.js';
import { note, optionalShort, short } from '../limits.js';
import { HttpError } from '../services.js';

const id = z.coerce.number().int().positive();
const idParam = z.object({ id });
const contactBody = z.object({
  name: short,
  companyName: short,
  role: optionalShort,
  channel: z.enum(['email', 'linkedin', 'other']),
  handle: z.string().trim().toLowerCase().min(1).max(320),
  notes: note,
  doNotContact: z.boolean().optional(),
});

export function registerOutreachRoutes(app: FastifyInstance, db: Db, llm: LlmConfig) {
  app.get('/contacts', async () => db.select().from(s.contact).orderBy(s.contact.id));
  app.post('/contacts', async (req, reply) => {
    const [row] = await db.insert(s.contact).values(contactBody.parse(req.body)).onConflictDoNothing().returning();
    if (!row) throw new HttpError(409, 'A contact with that channel and handle already exists');
    return reply.status(201).send(row);
  });
  app.patch('/contacts/:id', async (req) => {
    const { id: cid } = idParam.parse(req.params);
    const b = contactBody.pick({ name: true, role: true, notes: true, doNotContact: true }).partial().parse(req.body);
    const [row] = await db.update(s.contact).set(b).where(eq(s.contact.id, cid)).returning();
    if (!row) throw new HttpError(404, 'Contact not found');
    return row;
  });

  app.get('/outreach', async () => {
    const rows = await db
      .select({ message: s.outreachMessage, contact: s.contact })
      .from(s.outreachMessage)
      .innerJoin(s.contact, eq(s.contact.id, s.outreachMessage.contactId))
      .orderBy(desc(s.outreachMessage.id));
    return rows.map((r) => ({ ...r.message, contact: r.contact }));
  });
  app.get('/outreach/quota', async () => outreachQuota(db));
  app.post('/outreach', async (req, reply) => {
    const b = z
      .object({ contactId: id, applicationId: id.nullish(), subject: optionalShort, body: z.string().min(1).max(10_000) })
      .parse(req.body);
    return reply.status(201).send(await createDraft(db, b));
  });
  app.patch('/outreach/:id', async (req) => {
    const b = z.object({ subject: optionalShort, body: z.string().min(1).max(10_000).optional() }).parse(req.body);
    return editMessage(db, idParam.parse(req.params).id, b);
  });
  app.post('/outreach/:id/:action', async (req) => {
    const p = z.object({ id, action: z.enum(['approve', 'discard', 'mark-sent']) }).parse(req.params);
    return actOnMessage(db, p.id, p.action);
  });
  app.get('/outreach/:id/events', async (req) =>
    db
      .select()
      .from(s.outreachEvent)
      .where(eq(s.outreachEvent.messageId, idParam.parse(req.params).id))
      .orderBy(s.outreachEvent.id),
  );

  // ----- Resume versions -----
  app.get('/resumes', async () => db.select().from(s.resumeVersion).orderBy(s.resumeVersion.id));
  app.post('/resumes', async (req, reply) => {
    const b = z.object({ label: short, content: z.string().min(1).max(100_000) }).parse(req.body);
    const [row] = await db.insert(s.resumeVersion).values(b).onConflictDoNothing().returning();
    if (!row) throw new HttpError(409, 'A resume with that label already exists');
    return reply.status(201).send(row);
  });

  // ----- Drafting (returns text only, saves nothing) -----
  app.post('/drafts', async (req) => {
    const b = z
      .object({ kind: z.enum(['outreach', 'cover_letter', 'interview_prep']), applicationId: id, contactId: id.optional() })
      .parse(req.body);
    const [row] = await db
      .select({ opp: s.opportunity })
      .from(s.application)
      .innerJoin(s.opportunity, eq(s.opportunity.id, s.application.opportunityId))
      .where(eq(s.application.id, b.applicationId));
    if (!row) throw new HttpError(404, 'Application not found');
    const [me] = await db.select().from(s.candidateProfile).limit(1);
    const skills = me
      ? await db
          .select({ name: s.skill.name })
          .from(s.candidateSkill)
          .innerJoin(s.skill, eq(s.skill.id, s.candidateSkill.skillId))
          .where(eq(s.candidateSkill.candidateProfileId, me.id))
      : [];
    const [c] = b.contactId ? await db.select().from(s.contact).where(eq(s.contact.id, b.contactId)) : [];
    return draft(
      b.kind,
      {
        candidateName: me?.displayName ?? '[your name]',
        skills: skills.map((k) => k.name),
        jobTitle: row.opp.title,
        companyName: row.opp.companyName,
        description: row.opp.descriptionText ?? '',
        contactName: c?.name,
      },
      llm,
    );
  });
}

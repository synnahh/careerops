// Outreach rules. The tool never sends: the user sends by hand, then marks SENT.
import { and, desc, eq, gt, sql } from 'drizzle-orm';
import * as s from './db/schema.js';
import type { Db } from './db/types.js';
import { HttpError } from './services.js';

export const DAILY_SEND_LIMIT = 5;
export const CONTACT_COOLDOWN_DAYS = 14;

async function getMessage(db: Db, id: number) {
  const [m] = await db.select().from(s.outreachMessage).where(eq(s.outreachMessage.id, id)).for('update');
  if (!m) throw new HttpError(404, 'Message not found');
  return m;
}

async function assertContactable(db: Db, contactId: number) {
  const [c] = await db.select().from(s.contact).where(eq(s.contact.id, contactId));
  if (!c) throw new HttpError(404, 'Contact not found');
  if (c.doNotContact) throw new HttpError(409, 'Contact is marked do-not-contact');
}

export async function createDraft(
  db: Db,
  input: { contactId: number; applicationId?: number | null; subject?: string | null; body: string },
) {
  await assertContactable(db, input.contactId);
  if (input.applicationId) {
    const [a] = await db.select().from(s.application).where(eq(s.application.id, input.applicationId));
    if (!a) throw new HttpError(404, 'Application not found');
  }
  return db.transaction(async (tx) => {
    const pending = await tx.select().from(s.outreachMessage).where(eq(s.outreachMessage.contactId, input.contactId));
    if (pending.some((m) => m.status === 'DRAFT' || m.status === 'APPROVED')) {
      throw new HttpError(409, 'This contact already has an unsent message');
    }
    const [m] = await tx.insert(s.outreachMessage).values(input).returning();
    await tx.insert(s.outreachEvent).values({ messageId: m!.id, event: 'CREATED' });
    return m!;
  });
}

export type Action = 'approve' | 'discard' | 'mark-sent';

// Outreach changes run one at a time. Without this, two sends at the same moment could both pass the
// daily limit, or an edit could slip in under an approval. Held until the transaction ends.
const OUTREACH_LOCK = 7_140_001;
const lockOutreach = (tx: Pick<Db, 'execute'>) => tx.execute(sql`SELECT pg_advisory_xact_lock(${OUTREACH_LOCK}::bigint)`);

export async function actOnMessage(db: Db, id: number, action: Action, now = new Date()) {
  return db.transaction(async (tx) => {
    await lockOutreach(tx);
    const m = await getMessage(tx, id);
    let set: Partial<typeof s.outreachMessage.$inferInsert>;
    if (action === 'approve') {
      if (m.status !== 'DRAFT') throw new HttpError(409, `Cannot approve a ${m.status} message`);
      await assertContactable(tx, m.contactId);
      set = { status: 'APPROVED', approvedAt: now };
    } else if (action === 'discard') {
      if (m.status === 'SENT' || m.status === 'DISCARDED') throw new HttpError(409, `Cannot discard a ${m.status} message`);
      set = { status: 'DISCARDED' };
    } else {
      if (m.status !== 'APPROVED') throw new HttpError(409, 'Only an approved message can be marked sent');
      await assertContactable(tx, m.contactId);
      const since = (days: number) => new Date(now.getTime() - days * 86_400_000);
      const today = await tx
        .select()
        .from(s.outreachMessage)
        .where(and(eq(s.outreachMessage.status, 'SENT'), gt(s.outreachMessage.sentAt, since(1))));
      if (today.length >= DAILY_SEND_LIMIT) throw new HttpError(429, `Daily limit of ${DAILY_SEND_LIMIT} reached`);
      const [recent] = await tx
        .select()
        .from(s.outreachMessage)
        .where(
          and(
            eq(s.outreachMessage.contactId, m.contactId),
            eq(s.outreachMessage.status, 'SENT'),
            gt(s.outreachMessage.sentAt, since(CONTACT_COOLDOWN_DAYS)),
          ),
        )
        .orderBy(desc(s.outreachMessage.sentAt));
      if (recent) throw new HttpError(429, `Contacted within the last ${CONTACT_COOLDOWN_DAYS} days`);
      set = { status: 'SENT', sentAt: now };
    }
    const [updated] = await tx.update(s.outreachMessage).set(set).where(eq(s.outreachMessage.id, id)).returning();
    await tx.insert(s.outreachEvent).values({ messageId: id, event: set.status! });
    return updated!;
  });
}

// Editing any text voids an earlier approval.
export async function editMessage(db: Db, id: number, input: { subject?: string | null; body?: string }) {
  return db.transaction(async (tx) => {
    await lockOutreach(tx);
    const m = await getMessage(tx, id);
    if (m.status === 'SENT' || m.status === 'DISCARDED') throw new HttpError(409, `Cannot edit a ${m.status} message`);
    const [updated] = await tx
      .update(s.outreachMessage)
      .set({ ...input, status: 'DRAFT', approvedAt: null })
      .where(eq(s.outreachMessage.id, id))
      .returning();
    await tx.insert(s.outreachEvent).values({ messageId: id, event: 'EDITED' });
    return updated!;
  });
}

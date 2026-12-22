import type { PgTable } from 'drizzle-orm/pg-core';
import * as s from './db/schema.js';
import type { Db } from './db/types.js';

// Every table, so the file is a complete copy of the user's data. Matches are left out:
// they are recomputed from the rest.
const TABLES = {
  candidateProfile: s.candidateProfile,
  skill: s.skill,
  candidateSkill: s.candidateSkill,
  roleType: s.roleType,
  searchProfile: s.searchProfile,
  searchProfileTerm: s.searchProfileTerm,
  searchProfileRegion: s.searchProfileRegion,
  searchProfileRoleType: s.searchProfileRoleType,
  opportunity: s.opportunity,
  opportunitySnapshot: s.opportunitySnapshot,
  application: s.application,
  applicationStateChange: s.applicationStateChange,
  resumeVersion: s.resumeVersion,
  contact: s.contact,
  outreachMessage: s.outreachMessage,
  outreachEvent: s.outreachEvent,
} satisfies Record<string, PgTable>;

export const EXPORT_VERSION = 1;

export async function exportAll(db: Db, now = new Date()) {
  // One repeatable-read transaction: every table comes from the same moment, so related rows agree.
  const tables = await db.transaction(
    async (tx) => {
      const out: Record<string, unknown[]> = {};
      for (const [name, table] of Object.entries(TABLES)) out[name] = await tx.select().from(table as PgTable);
      return out;
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
  return { app: 'CareerOps', version: EXPORT_VERSION, exportedAt: now.toISOString(), tables };
}

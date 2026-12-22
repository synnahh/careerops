// Backup and restore of everything the user has entered.
import { getTableColumns, getTableName, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import * as s from './db/schema.js';
import type { Db } from './db/types.js';
import { HttpError } from './services.js';

// Every table, in an order where each table comes after the tables it references, so a restore
// can insert them front to back. Matches are left out: they are recomputed from the rest.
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
  resumeVersion: s.resumeVersion,
  application: s.application,
  applicationStateChange: s.applicationStateChange,
  contact: s.contact,
  outreachMessage: s.outreachMessage,
  outreachEvent: s.outreachEvent,
} satisfies Record<string, PgTable>;
type TableName = keyof typeof TABLES;
const NAMES = Object.keys(TABLES) as TableName[];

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

const backupFile = z.object({
  app: z.literal('CareerOps', { error: 'This is not a CareerOps backup' }),
  version: z.literal(EXPORT_VERSION, { error: `Only version ${EXPORT_VERSION} backups can be restored` }),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown())).max(500_000)),
});

async function isEmpty(db: Db): Promise<boolean> {
  for (const table of [...Object.values(TABLES), s.opportunityMatch] as PgTable[]) {
    const [row] = await db.select({ one: sql`1` }).from(table).limit(1);
    if (row) return false;
  }
  return true;
}

// JSON turns timestamps into strings; drizzle wants Date objects back. Unknown keys are dropped.
function revive(table: PgTable, row: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [key, col] of Object.entries(getTableColumns(table))) {
    if (!(key in row)) continue;
    const v = row[key];
    out[key] = col.columnType === 'PgTimestamp' && typeof v === 'string' ? new Date(v) : v;
  }
  return out;
}

const CHUNK = 500; // stays well under Postgres's 65,535 parameters per statement

// Restores a backup into an empty database. It never overwrites: with any data present it refuses.
export async function restoreAll(db: Db, body: unknown): Promise<Record<TableName, number>> {
  const parsed = backupFile.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'This is not a CareerOps backup');
  const file = parsed.data;
  const unknown = Object.keys(file.tables).filter((n) => !NAMES.includes(n as TableName));
  if (unknown.length) throw new HttpError(400, `This backup has tables this version doesn't know: ${unknown.join(', ')}`);
  if (!(await isEmpty(db))) {
    throw new HttpError(409, 'Restore only works into an empty CareerOps, so nothing gets overwritten. Start the API with an empty data folder, then restore.');
  }

  return db.transaction(async (tx) => {
    const counts = {} as Record<TableName, number>;
    for (const name of NAMES) {
      const table = TABLES[name] as PgTable;
      const rows = (file.tables[name] ?? []).map((r) => revive(table, r));
      counts[name] = rows.length;
      const hasId = 'id' in getTableColumns(table);
      for (let i = 0; i < rows.length; i += CHUNK) {
        const chunk = rows.slice(i, i + CHUNK);
        try {
          // Keep the backup's ids so links between rows survive.
          await (hasId ? tx.insert(table).overridingSystemValue() : tx.insert(table)).values(chunk as never);
        } catch {
          throw new HttpError(400, `Couldn't restore ${name}: the backup is damaged or from a different version. Nothing was changed.`);
        }
      }
      if (hasId && rows.length) {
        // Move the id counter past the restored rows. Table names are constants from the schema, not input.
        const t = sql.identifier(getTableName(table));
        await tx.execute(sql`SELECT setval(pg_get_serial_sequence(${getTableName(table)}, 'id'), (SELECT max(id) FROM ${t}))`);
      }
    }
    return counts;
  });
}

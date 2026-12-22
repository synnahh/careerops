import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { buildApp } from '../src/app.js';
import * as schema from '../src/db/schema.js';
import type { Db } from '../src/db/types.js';

// Migrating is slow, so each test file does it once and every test starts from a copy of the result.
let migrated: Promise<File | Blob> | undefined;
async function migratedCopy() {
  const client = new PGlite();
  await migrate(drizzle(client), { migrationsFolder: './drizzle' });
  const copy = await client.dumpDataDir('none');
  await client.close();
  return copy;
}

// Real Postgres semantics (partial unique indexes, identity columns) in-process.
export async function testDb(): Promise<Db> {
  migrated ??= migratedCopy();
  const client = new PGlite({ loadDataDir: await migrated });
  return drizzle(client, { schema }) as unknown as Db;
}

export async function testApp() {
  const db = await testDb();
  const app = await buildApp({ NODE_ENV: 'test', WEB_ORIGIN: 'http://localhost:5173' }, db);
  return { app, db };
}

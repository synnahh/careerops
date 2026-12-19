import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { buildApp } from '../src/app.js';
import * as schema from '../src/db/schema.js';
import type { Db } from '../src/db/types.js';

// Real Postgres semantics (partial unique indexes, identity columns) in-process.
export async function testDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './drizzle' });
  return db as unknown as Db;
}

export async function testApp() {
  const db = await testDb();
  const app = await buildApp({ NODE_ENV: 'test', WEB_ORIGIN: 'http://localhost:5173' }, db);
  return { app, db };
}

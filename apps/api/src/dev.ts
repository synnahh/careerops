// Runs without Supabase, on PGlite (Postgres in-process) with the real migrations.
//   npm run dev:local  saves to apps/api/.data and keeps your data between restarts (DATA_DIR changes the folder)
//   npm run demo       in-memory with fictional data, reset on every start
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { buildApp } from './app.js';
import { sourceKeys } from './config.js';
import * as schema from './db/schema.js';
import type { Db } from './db/types.js';
import { seedDemo } from './demo.js';

const demo = process.argv.includes('--demo');
const pg = demo ? new PGlite() : new PGlite(process.env.DATA_DIR ?? './.data');
const pgDb = drizzle(pg, { schema });
await migrate(pgDb, { migrationsFolder: './drizzle' });
const db = pgDb as unknown as Db;
if (demo) await seedDemo(db);

const app = await buildApp(
  { NODE_ENV: 'development', WEB_ORIGIN: process.env.WEB_ORIGIN ?? 'http://localhost:5173' },
  db,
  { url: process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434', model: process.env.OLLAMA_MODEL },
  demo ? 'demo' : 'local',
  sourceKeys(process.env),
);
await app.listen({ port: Number(process.env.PORT ?? 3000), host: '127.0.0.1' });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close().then(() => pg.close()).then(() => process.exit(0)));
}

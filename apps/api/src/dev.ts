// Runs without Supabase, on PGlite (Postgres in-process) with the real migrations.
//   The desktop app    runs this with --app: also serves the built web app, on your data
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
import { dailyBackup, lockData } from './localData.js';
import { serveWeb } from './web.js';

const demo = process.argv.includes('--demo');
const desktop = process.argv.includes('--app');
const dataDir = process.env.DATA_DIR ?? './.data';
const onDisk = !demo && !dataDir.startsWith('memory://');
if (onDisk && !lockData(dataDir)) {
  console.error('CareerOps is already open with this data. Close the other one first.');
  process.exit(1);
}
const pg = demo ? new PGlite() : new PGlite(dataDir);
const pgDb = drizzle(pg, { schema });
const db = pgDb as unknown as Db;
const backup = () => dailyBackup(db, `${dataDir}-backups`).catch((e: Error) => console.error(`Today's backup failed: ${e.message}`));
await migrate(pgDb, { migrationsFolder: './drizzle' });
if (demo) await seedDemo(db);
if (onDisk) {
  await backup();
  setInterval(() => void backup(), 3_600_000).unref(); // for a window left open for days
}

const port = Number(process.env.PORT ?? 3000);
const app = await buildApp(
  { NODE_ENV: 'development', WEB_ORIGIN: desktop ? `http://localhost:${port}` : (process.env.WEB_ORIGIN ?? 'http://localhost:5173') },
  db,
  { url: process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434', model: process.env.OLLAMA_MODEL },
  demo ? 'demo' : 'local',
  sourceKeys(process.env),
);
if (desktop) serveWeb(app, '../web/dist');
await app.listen({ port, host: '127.0.0.1' });

let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  void app.close().then(() => pg.close()).then(() => process.exit(0));
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, stop);
if (desktop) {
  // Windows has no polite signals. The window closes this pipe when it goes, even if it crashes.
  process.stdin.on('end', stop).on('error', stop).resume();
}

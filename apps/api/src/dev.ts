// Zero-setup local mode: in-memory Postgres (PGlite) with the real migrations applied.
// Data is lost on restart. Use `npm run dev` with a real DATABASE_URL for persistence.
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { buildApp } from './app.js';
import * as schema from './db/schema.js';
import type { Db } from './db/types.js';

const db = drizzle(new PGlite(), { schema });
await migrate(db, { migrationsFolder: './drizzle' });
const app = await buildApp(
  { NODE_ENV: 'development', WEB_ORIGIN: process.env.WEB_ORIGIN ?? 'http://localhost:5173' },
  db as unknown as Db,
  { url: process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434', model: process.env.OLLAMA_MODEL },
);
await app.listen({ port: Number(process.env.PORT ?? 3000), host: '127.0.0.1' });

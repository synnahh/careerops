import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

export function createDb(databaseUrl: string) {
  // prepare:false is required for Supabase's transaction pooler.
  const sql = postgres(databaseUrl, { prepare: false });
  return { db: drizzle(sql, { schema }), sql };
}

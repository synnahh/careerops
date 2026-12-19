import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { loadConfig } from '../config.js';

const { DATABASE_URL } = loadConfig();
const sql = postgres(DATABASE_URL, { max: 1, prepare: false });
await migrate(drizzle(sql), { migrationsFolder: './drizzle' });
await sql.end();

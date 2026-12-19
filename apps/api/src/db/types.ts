import type { PgDatabase } from 'drizzle-orm/pg-core';
import type * as schema from './schema.js';

// Driver-agnostic handle: postgres-js in production, PGlite in tests.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = PgDatabase<any, typeof schema>;

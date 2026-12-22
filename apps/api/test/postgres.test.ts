import { randomBytes } from 'node:crypto';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { exportAll } from '../src/backup.js';
import { createDb } from '../src/db/client.js';
import type { Db } from '../src/db/types.js';
import { seedDemo } from '../src/demo.js';
import { DAILY_SEND_LIMIT } from '../src/outreach.js';

// Runs on a real Postgres server through the production driver. The in-process database the other tests
// use has one connection, so it can't show races. Set TEST_DATABASE_URL to run these; CI does.
// Each run makes its own scratch database and drops only that one.
const server = process.env.TEST_DATABASE_URL;

describe.skipIf(!server)('on a real Postgres server', () => {
  const made: { name: string; close: () => Promise<void> }[] = [];
  let admin: postgres.Sql;

  async function scratch() {
    const name = `careerops_test_${randomBytes(6).toString('hex')}`;
    await admin.unsafe(`CREATE DATABASE ${name}`);
    const url = new URL(server!);
    url.pathname = `/${name}`;
    const { db, sql } = createDb(url.toString());
    made.push({ name, close: () => sql.end() });
    await migrate(drizzle(sql), { migrationsFolder: './drizzle' });
    const app = await buildApp({ NODE_ENV: 'test', WEB_ORIGIN: 'http://localhost:5173' }, db as unknown as Db);
    return { app, db: db as unknown as Db };
  }

  beforeAll(() => {
    admin = postgres(server!, { max: 1, onnotice: () => {} });
  });
  afterAll(async () => {
    for (const m of made) {
      await m.close();
      await admin.unsafe(`DROP DATABASE ${m.name}`);
    }
    await admin.end();
  });

  it('holds the daily limit when sends arrive at the same moment', async () => {
    const { app } = await scratch();
    const post = (url: string, payload?: object) => app.inject({ method: 'POST', url, payload });
    const ids: number[] = [];
    for (let i = 0; i < DAILY_SEND_LIMIT + 4; i++) {
      const c = (await post('/contacts', { name: `P${i}`, companyName: 'Acme', channel: 'email', handle: `p${i}@acme.test` })).json();
      const m = (await post('/outreach', { contactId: c.id, body: 'Hello' })).json();
      await post(`/outreach/${m.id}/approve`);
      ids.push(m.id);
    }
    const codes = (await Promise.all(ids.map((id) => post(`/outreach/${id}/mark-sent`)))).map((r) => r.statusCode);
    expect(codes.filter((c) => c === 200)).toHaveLength(DAILY_SEND_LIMIT);
    expect(codes.filter((c) => c === 429)).toHaveLength(4);
  });

  it('exports, restores and serves the main pages', async () => {
    const json = (v: unknown) => JSON.parse(JSON.stringify(v));
    const from = await scratch();
    await seedDemo(from.db);
    const backup = json(await exportAll(from.db));
    const to = await scratch();
    expect((await to.app.inject({ method: 'POST', url: '/import', payload: backup })).statusCode).toBe(200);
    const sorted = (t: Record<string, unknown[]>) =>
      Object.fromEntries(Object.entries(t).map(([k, rows]) => [k, rows.map((r) => JSON.stringify(r)).sort()]));
    expect(sorted(json(await exportAll(to.db)).tables)).toEqual(sorted(backup.tables));
    for (const url of ['/dashboard', '/opportunities', '/applications', '/outreach', '/profile']) {
      expect((await to.app.inject({ method: 'GET', url })).statusCode, url).toBe(200);
    }
  });
});

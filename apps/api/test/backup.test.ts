import { describe, expect, it } from 'vitest';
import { exportAll } from '../src/backup.js';
import { seedDemo } from '../src/demo.js';
import { testApp } from './helpers.js';

const json = (v: unknown) => JSON.parse(JSON.stringify(v));

async function demoBackup() {
  const { db } = await testApp();
  await seedDemo(db);
  return json(await exportAll(db));
}

describe('backup and restore', () => {
  it('round-trips every table exactly, ids included', async () => {
    const backup = await demoBackup();
    const { app, db } = await testApp();
    const res = await app.inject({ method: 'POST', url: '/import', payload: backup });
    expect(res.statusCode).toBe(200);
    expect(res.json().restored.opportunity).toBe(backup.tables.opportunity.length);
    const again = json(await exportAll(db));
    expect(again.tables).toEqual(backup.tables);
  });

  it('works through the app afterwards: matches are rebuilt and new rows get fresh ids', async () => {
    const backup = await demoBackup();
    const { app } = await testApp();
    await app.inject({ method: 'POST', url: '/import', payload: backup });
    const ranked = (await app.inject({ method: 'GET', url: '/opportunities' })).json().opportunities;
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked.every((o: { match: unknown }) => o.match !== null)).toBe(true);
    const added = await app.inject({ method: 'POST', url: '/opportunities', payload: { title: 'New one', companyName: 'Fresh Co' } });
    expect(added.statusCode).toBe(201);
    const maxId = Math.max(...backup.tables.opportunity.map((o: { id: number }) => o.id));
    expect(added.json().id).toBeGreaterThan(maxId);
    expect((await app.inject({ method: 'GET', url: '/dashboard' })).statusCode).toBe(200);
  });

  it('still restores backups made before next steps existed', async () => {
    const backup = await demoBackup();
    for (const a of backup.tables.application) {
      delete a.nextStep;
      delete a.nextStepAt;
    }
    const { app } = await testApp();
    expect((await app.inject({ method: 'POST', url: '/import', payload: backup })).statusCode).toBe(200);
  });

  it('never overwrites: refuses when any data exists', async () => {
    const backup = await demoBackup();
    const { app } = await testApp();
    await app.inject({ method: 'PUT', url: '/profile', payload: { displayName: 'Rob', experienceLevel: 'student' } });
    const res = await app.inject({ method: 'POST', url: '/import', payload: backup });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatch(/empty/);
    expect((await app.inject({ method: 'GET', url: '/profile' })).json().profile.displayName).toBe('Rob');
  });

  it('rejects files that are not CareerOps backups, with a clear reason', async () => {
    const { app } = await testApp();
    const post = (payload: object) => app.inject({ method: 'POST', url: '/import', payload });
    expect((await post({ app: 'Other', version: 1, tables: {} })).json().error).toBe('This is not a CareerOps backup');
    expect((await post({ app: 'CareerOps', version: 2, tables: {} })).json().error).toMatch(/version 1/);
    const extra = await post({ app: 'CareerOps', version: 1, tables: { secrets: [] } });
    expect([extra.statusCode, extra.json().error]).toEqual([400, expect.stringMatching(/secrets/)]);
  });

  it('rolls back completely when a row is damaged', async () => {
    const backup = await demoBackup();
    backup.tables.application[0].opportunityId = 999_999; // points at nothing
    const { app, db } = await testApp();
    const res = await app.inject({ method: 'POST', url: '/import', payload: backup });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/application.*Nothing was changed/);
    const after = await exportAll(db);
    expect(Object.values(after.tables).every((rows) => rows.length === 0)).toBe(true);
  });

  it('is a write, so other websites cannot trigger it', async () => {
    const { app } = await testApp();
    const res = await app.inject({ method: 'POST', url: '/import', headers: { origin: 'https://evil.example' }, payload: { app: 'CareerOps', version: 1, tables: {} } });
    expect(res.statusCode).toBe(403);
  });
});

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dailyBackup, KEEP_BACKUPS, lockData } from '../src/localData.js';
import { serveWeb } from '../src/web.js';
import { testApp } from './helpers.js';

const tmp = () => mkdtempSync(path.join(tmpdir(), 'careerops-'));

describe('the desktop app', () => {
  it('serves the web app beside the API, and nothing outside its folder', async () => {
    const dir = tmp();
    mkdirSync(path.join(dir, 'web/assets'), { recursive: true });
    writeFileSync(path.join(dir, 'web/index.html'), '<title>CareerOps</title>');
    writeFileSync(path.join(dir, 'web/assets/a.js'), 'let a');
    writeFileSync(path.join(dir, 'secret.json'), '{"key":"s3cret"}');
    const { app } = await testApp();
    serveWeb(app, path.join(dir, 'web'));
    const page = await app.inject('/');
    expect([page.statusCode, page.body, page.headers['content-type']]).toEqual([200, '<title>CareerOps</title>', 'text/html; charset=utf-8']);
    expect(page.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect((await app.inject('/assets/a.js')).body).toBe('let a');
    expect((await app.inject('/dashboard')).json()).toHaveProperty('attention');
    for (const url of ['/../secret.json', '/%2e%2e/secret.json', '/assets/..%2f..%2fsecret.json']) expect((await app.inject(url)).statusCode, url).toBe(404);
    expect((await app.inject({ url: '/', headers: { host: 'evil.example' } })).statusCode).toBe(403);
  });

  it('backs up once a day, restores from it, and keeps only the newest', async () => {
    const dir = path.join(tmp(), 'backups');
    const { app, db } = await testApp();
    const day = (n: number) => new Date(2026, 0, n, 9);
    expect(await dailyBackup(db, dir, day(1))).toBeNull(); // nothing entered yet
    await app.inject({ method: 'POST', url: '/opportunities', payload: { title: 'Dev', companyName: 'Acme' } });
    writeFileSync(path.join(dir, 'my-own-copy.json'), 'mine');
    const first = (await dailyBackup(db, dir, day(1)))!;
    expect(await dailyBackup(db, dir, day(1))).toBeNull();
    const fresh = await testApp();
    expect((await fresh.app.inject({ method: 'POST', url: '/import', payload: JSON.parse(readFileSync(first, 'utf8')) })).statusCode).toBe(200);
    for (let n = 2; n <= KEEP_BACKUPS + 3; n++) await dailyBackup(db, dir, day(n));
    const kept = readdirSync(dir).filter((f) => f.startsWith('careerops-'));
    expect([kept.length, kept[0]]).toEqual([KEEP_BACKUPS, 'careerops-2026-01-04.json']);
    expect(existsSync(path.join(dir, 'my-own-copy.json'))).toBe(true);
  });

  it('lets only one program use a data folder', () => {
    const data = path.join(tmp(), '.data');
    expect([lockData(data), lockData(data)]).toEqual([true, false]);
  });
});

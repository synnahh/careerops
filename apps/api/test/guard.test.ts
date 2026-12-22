import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { hostName, originAllowed } from '../src/guard.js';
import { testApp } from './helpers.js';

const WEB = 'http://localhost:5173';

describe('request guard', () => {
  it('blocks a cross-site write that needs no preflight, and changes nothing', async () => {
    const { app } = await testApp();
    const res = await app.inject({ method: 'PUT', url: '/profile', headers: { origin: 'https://evil.example' }, payload: { displayName: 'X', experienceLevel: 'student' } });
    expect(res.statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/profile' })).json().profile).toBeNull();
    // A bodiless POST such as approving outreach is the case CORS cannot stop.
    expect((await app.inject({ method: 'POST', url: '/outreach/1/approve', headers: { origin: 'https://evil.example' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/outreach/1/approve', headers: { origin: 'null' } })).statusCode).toBe(403);
  });

  it('allows the web app and tools that send no Origin', async () => {
    const { app } = await testApp();
    const body = { displayName: 'Rob', experienceLevel: 'student' };
    expect((await app.inject({ method: 'PUT', url: '/profile', headers: { origin: WEB }, payload: body })).statusCode).toBe(200);
    expect((await app.inject({ method: 'PUT', url: '/profile', payload: body })).statusCode).toBe(200);
  });

  it('allows reads from anywhere on this computer but answers only local host names', async () => {
    const { app } = await testApp();
    expect((await app.inject({ method: 'GET', url: '/health', headers: { origin: 'https://evil.example' } })).statusCode).toBe(200);
    for (const host of ['localhost:3000', '127.0.0.1:3000', '[::1]:3000']) {
      expect((await app.inject({ method: 'GET', url: '/health', headers: { host } })).statusCode).toBe(200);
    }
    // DNS rebinding: a hostile name that now resolves to 127.0.0.1.
    expect((await app.inject({ method: 'GET', url: '/profile', headers: { host: 'rebind.evil.example:3000' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/profile', headers: { host: 'localhost.evil.example' } })).statusCode).toBe(403);
  });

  it('accepts extra host names from configuration, with or without a port', async () => {
    const app = await buildApp({ NODE_ENV: 'test', WEB_ORIGIN: WEB, ALLOWED_HOSTS: ['careerops.lan', 'Box.LAN:3000'] });
    for (const host of ['careerops.lan:3000', 'box.lan:3000', 'box.lan']) {
      expect((await app.inject({ method: 'GET', url: '/health', headers: { host } })).statusCode, host).toBe(200);
    }
    expect((await app.inject({ method: 'GET', url: '/health', headers: { host: 'other.lan' } })).statusCode).toBe(403);
  });

  it('refuses a cross-site write even when the browser leaves Origin out', async () => {
    const { app } = await testApp();
    const body = { displayName: 'X', experienceLevel: 'student' };
    const res = await app.inject({ method: 'PUT', url: '/profile', headers: { 'sec-fetch-site': 'cross-site' }, payload: body });
    expect(res.statusCode).toBe(403);
    // The web app on another localhost port is same-site, and its Origin is trusted.
    const ok = await app.inject({ method: 'PUT', url: '/profile', headers: { 'sec-fetch-site': 'same-site', origin: WEB }, payload: body });
    expect(ok.statusCode).toBe(200);
    // Same-site but a different local port: Origin still decides.
    const otherPort = await app.inject({ method: 'PUT', url: '/profile', headers: { 'sec-fetch-site': 'same-site', origin: 'http://localhost:8080' }, payload: body });
    expect(otherPort.statusCode).toBe(403);
  });

  it('trusts the web app by any local name, and nothing else', async () => {
    for (const o of [WEB, 'http://127.0.0.1:5173', 'http://[::1]:5173']) expect(originAllowed(o, WEB), o).toBe(true);
    for (const o of ['http://localhost:9999', 'https://localhost:5173', 'http://evil.example:5173', 'null', 'garbage']) expect(originAllowed(o, WEB), o).toBe(false);
    const { app } = await testApp();
    const res = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'http://127.0.0.1:5173' } });
    expect(res.headers['access-control-allow-origin']).toBe('http://127.0.0.1:5173');
    const other = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'https://evil.example' } });
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('parses host headers safely', () => {
    expect(hostName('LOCALHOST:5173')).toBe('localhost');
    expect(hostName('[::1]:3000')).toBe('[::1]');
    expect(hostName(undefined)).toBeNull();
    expect(hostName('bad host')).toBeNull();
  });

  it('defaults to listening on this computer only', () => {
    const c = loadConfig({ DATABASE_URL: 'postgresql://u:p@localhost:5432/db', ALLOWED_HOSTS: ' a.lan, b.lan ,' });
    expect(c.HOST).toBe('127.0.0.1');
    expect(c.ALLOWED_HOSTS).toEqual(['a.lan', 'b.lan']);
  });
});

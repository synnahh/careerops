import { defineConfig } from '@playwright/test';

// Uses the Chrome already on the machine, and its own ports so it never touches a running dev server.
const web = 'http://localhost:5183';
const api = (port: number, script: string, env: Record<string, string> = {}) => ({
  command: `npm run ${script}`,
  cwd: '../api',
  url: `http://127.0.0.1:${port}/health`,
  env: { PORT: String(port), WEB_ORIGIN: web, OLLAMA_MODEL: '', ADZUNA_APP_ID: '', ADZUNA_APP_KEY: '', ...env },
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.ts',
  outputDir: './node_modules/.playwright-results',
  workers: 1, // the tests share one demo server
  reporter: 'list',
  use: { baseURL: web, channel: 'chrome', viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure' },
  webServer: [
    api(3183, 'demo'),
    api(3184, 'dev:local', { DATA_DIR: 'memory://' }), // empty, so a restore can succeed
    { command: 'npm run dev -- --port 5183 --strictPort', url: web, env: { VITE_API_URL: 'http://localhost:3183' }, reuseExistingServer: false },
  ],
});

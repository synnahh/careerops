// Runs the real app on a throwaway data folder: open, add a job, close, reopen, crash. Needs npm run build first.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

const here = import.meta.dirname;
const { _electron } = createRequire(path.join(here, '../web/package.json'))('@playwright/test');
const dir = mkdtempSync(path.join(tmpdir(), 'careerops-app-'));
const DATA_DIR = path.join(dir, 'data');
const env = { ...process.env, DATA_DIR, CAREEROPS_PROFILE: path.join(dir, 'profile'), ADZUNA_APP_ID: '', ADZUNA_APP_KEY: '', OLLAMA_MODEL: '' };
delete env.ELECTRON_RUN_AS_NODE;
let pid = 0;
const open = async () => {
  const app = await _electron.launch({ executablePath: createRequire(import.meta.url)('electron'), args: [here], env });
  pid = await app.evaluate(() => process.pid); // app.process() is only a launcher on Windows
  const page = await app.firstWindow({ timeout: 60_000 });
  return { app, page };
};
const gone = async (url) => {
  for (let i = 0; i < 40; i++) {
    if (!(await fetch(url).then(() => true, () => false))) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
};

try {
  let { app, page } = await open();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.getByText('Set up in three steps').waitFor();
  assert.equal(await page.getByText('Demo data').count(), 0, 'your own data, not the demo');
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'first-run.png') });
  await page.goto(`${new URL(page.url()).origin}/#/opportunities`);
  await page.getByRole('button', { name: 'Find jobs' }).first().click();
  await page.getByText('Job search key').waitFor();
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'find-jobs.png') });
  await page.keyboard.press('Escape');
  await page.evaluate(() => fetch('/opportunities', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Kept Job', companyName: 'Acme' }) }).then((r) => { if (!r.ok) throw new Error(`save ${r.status}`); }));

  const second = spawnSync(process.execPath, ['dist/dev.js', '--app'], { cwd: path.join(here, '../api'), env: { ...env, PORT: '4799' }, encoding: 'utf8', timeout: 20_000 });
  assert.match(second.stderr, /already open with this data/, 'a second program is refused');

  const origin = new URL(page.url()).origin;
  await app.close();
  assert.ok(await gone(`${origin}/health`), 'closing the window stops the API');

  ({ app, page } = await open());
  await page.goto(`${new URL(page.url()).origin}/#/opportunities`);
  await page.getByText('Kept Job').first().waitFor();
  assert.deepEqual(readdirSync(`${DATA_DIR}-backups`).length, 1, 'backed up on the next start');
  const again = new URL(page.url()).origin;
  process.kill(pid, 'SIGKILL');
  assert.ok(await gone(`${again}/health`), 'a crash does not leave the API running');

  ({ app, page } = await open());
  await page.goto(`${new URL(page.url()).origin}/#/opportunities`);
  await page.getByText('Kept Job').first().waitFor();
  await app.close();
  assert.deepEqual(errors, []);
  console.log('ok: opens, saves, refuses a second copy, closes cleanly, survives a crash');
} finally {
  try {
    process.kill(pid, 'SIGKILL'); // only still there if a check failed
  } catch {
    // already closed
  }
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch {
    console.warn(`Could not remove ${dir}`); // must not hide a real failure
  }
}

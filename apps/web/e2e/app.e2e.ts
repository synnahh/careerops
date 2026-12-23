import { expect, test } from '@playwright/test';

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors).toEqual([]));

test('every page loads', async ({ page }) => {
  for (const [view, title] of [
    ['dashboard', /need you|Nothing needs you/],
    ['opportunities', 'Opportunities'],
    ['pipeline', 'Pipeline'],
    ['searches', /search/i],
    ['outreach', 'Outreach'],
    ['me', 'Your profile'],
  ] as const) {
    await page.goto(`/#/${view}`);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  }
});

test('each skill count opens exactly that many postings', async ({ page }) => {
  await page.goto('/#/dashboard');
  const rows = page.locator('.skills .hbars a');
  await rows.first().waitFor();
  const counts = await rows.evaluateAll((as) => as.map((a) => [a.getAttribute('href')!, parseInt(a.querySelector('b')!.textContent!)] as const));
  expect(counts.length).toBeGreaterThan(3);
  for (const [link, n] of counts) {
    await page.goto(`/${link}`);
    await expect(page.locator('.active-filter')).toBeVisible();
    await expect(page.locator('.rows > li')).toHaveCount(n);
  }
  await page.locator('.active-filter a').click();
  await expect(page.locator('.active-filter')).toHaveCount(0);
});

test('an interview date reaches the dashboard', async ({ page }) => {
  await page.goto('/#/pipeline');
  await page.locator('.card', { hasText: 'Northline Rail' }).click();
  const drawer = page.getByRole('dialog');
  const at = new Date(Date.now() + 2 * 86_400_000);
  const local = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}T09:30`;
  // Hold back the first save, so it would land last if saves could overtake each other.
  let held = false;
  let landed = 0;
  page.on('response', (res) => { if (res.request().method() === 'PATCH') landed++; });
  await page.route('**/applications/*', async (route) => {
    if (route.request().method() === 'PATCH' && !held) {
      held = true;
      await new Promise((r) => setTimeout(r, 600));
    }
    await route.continue();
  });
  await drawer.getByLabel('Next step').fill('Panel interview');
  await drawer.getByLabel('When', { exact: true }).fill(local);
  // The date box stays inside the drawer (measured together, as the drawer slides in).
  const spill = await drawer.evaluate((d) => d.querySelector('input[type=datetime-local]')!.getBoundingClientRect().right - d.querySelector('textarea')!.getBoundingClientRect().right);
  expect(spill).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape'); // closing saves too
  await expect(drawer).toHaveCount(0);
  await page.goto('/#/dashboard');
  await expect.poll(() => landed).toBe(2);
  await page.reload();
  await expect(page).toHaveURL(/dashboard$/); // a slow save must not pull you back to the pipeline
  await expect(page.locator('.upcoming li', { hasText: 'Panel interview' })).toContainText('9:30');
});

test('the dashboard fits a phone, and a new user gets a clear start', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/#/dashboard');
  await expect(page.locator('.lead')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.route('http://localhost:3183/**', (route) => route.continue({ url: route.request().url().replace(':3183', ':3184') }));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome to CareerOps' })).toBeVisible();
  await expect(page.getByText('Set up in three steps')).toBeVisible();
});

test('dismiss a posting, find it, restore it', async ({ page }) => {
  await page.goto('/#/opportunities');
  await page.getByLabel('Hide tracked').check();
  const title = await page.locator('.detail h2').innerText();
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect(page.getByText(`Dismissed ${title}.`)).toBeVisible();
  await page.getByLabel('Show dismissed').check();
  await expect(page.locator('.detail h2')).toHaveText(title);
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.getByText('Nothing dismissed')).toBeVisible();
});

test('track a job, move it along, and keep notes', async ({ page }) => {
  await page.goto('/#/opportunities');
  await page.getByLabel('Hide tracked').check();
  await page.getByRole('button', { name: 'Track this job' }).click();
  await expect(page.getByText('Added to your pipeline')).toBeVisible();
  await page.getByLabel('Hide tracked').uncheck();

  const apps = await (await page.request.get('http://localhost:3183/applications')).json();
  const id = Math.max(...apps.map((a: { id: number }) => a.id));
  await page.goto(`/#/pipeline/${id}`);
  const drawer = page.getByRole('dialog');
  const before = await drawer.locator('.state').innerText();
  await drawer.locator('.actions .primary').first().click();
  await expect(drawer.locator('.state')).not.toHaveText(before);
  await drawer.getByLabel('Notes').fill('Ask about the team');
  await drawer.getByLabel('Notes').blur();
  await expect(page.getByText('Notes saved')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('dialog').getByLabel('Notes')).toHaveValue('Ask about the team');
});

test('a message needs approval before it can be marked sent', async ({ page }) => {
  await page.goto('/#/outreach');
  const drafts = page.locator('.queue > section').first();
  const card = drafts.locator('.message').first();
  await expect(card.getByRole('button', { name: 'I sent it' })).toHaveCount(0);
  const name = await card.locator('h3').innerText();
  await card.getByRole('button', { name: 'Approve' }).click();
  const ready = page.locator('.queue > section').nth(1).locator('.message', { hasText: name });
  await ready.getByRole('button', { name: 'I sent it' }).click();
  await expect(page.locator('.queue > section').nth(2).locator('.message', { hasText: name })).toBeVisible();
});

test('download a backup and restore it into an empty CareerOps', async ({ page }) => {
  await page.goto('/#/me');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download a backup' }).click();
  const file = await (await download).path();

  // Into the server that has data: refused.
  const picker = page.locator('input[type=file]');
  await picker.setInputFiles(file);
  await expect(page.locator('.toast', { hasText: /only works into an empty CareerOps/ })).toBeVisible();

  // Point the same page at the empty server.
  await page.route('http://localhost:3183/**', (route) => route.continue({ url: route.request().url().replace(':3183', ':3184') }));
  await page.reload();
  await expect(page.getByLabel('Name')).toHaveValue('');
  await picker.setInputFiles(file);
  await expect(page.getByText('Backup restored')).toBeVisible();
  await expect(page.getByLabel('Name')).toHaveValue('Demo Candidate');
});

test('a failed save keeps the panel open and your text in it', async ({ page }) => {
  await page.goto('/#/pipeline');
  await page.locator('.card', { hasText: 'Quill Studio' }).click();
  const notes = page.getByRole('dialog').getByLabel('Notes');
  await page.route('**/applications/*', (route) => (route.request().method() === 'PATCH' ? route.abort() : route.continue()));
  await notes.fill('Ask who reviews the code');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape'); // Chrome closes a dialog on the second press whatever the page says
  await expect(page.getByText(/Can't reach the CareerOps API/).first()).toBeVisible();
  await page.waitForTimeout(300);
  await expect(notes).toBeVisible();
  await expect(notes).toHaveValue('Ask who reviews the code');

  await page.unroute('**/applications/*');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.card', { hasText: 'Quill Studio' }).click();
  await expect(notes).toHaveValue('Ask who reviews the code');
});

test('the newest notes win when saves overlap', async ({ page }) => {
  await page.goto('/#/pipeline');
  await page.locator('.card', { hasText: 'Bluegum Tools' }).click();
  const drawer = page.getByRole('dialog');
  let held = false;
  let landed = 0;
  page.on('response', (res) => { if (res.request().method() === 'PATCH') landed++; });
  await page.route('**/applications/*', async (route) => {
    if (route.request().method() === 'PATCH' && !held) {
      held = true;
      await new Promise((r) => setTimeout(r, 600));
    }
    await route.continue();
  });
  await drawer.getByLabel('Notes').fill('First thought');
  await drawer.getByLabel('Next step').focus();
  await drawer.getByLabel('Notes').fill('Better thought');
  await drawer.getByLabel('Next step').focus();
  await expect.poll(() => landed).toBe(2);
  await page.reload();
  await expect(drawer.getByLabel('Notes')).toHaveValue('Better thought');
});

test('finding Australian jobs: setup steps first, then a search', async ({ page }) => {
  await page.goto('/#/opportunities');
  await page.getByRole('button', { name: 'Find jobs' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('link', { name: 'Register with Adzuna' })).toBeVisible();
  await expect(dialog.getByText('ADZUNA_APP_KEY=')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Search Adzuna' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Pretend a key is set, and answer the search here: tests never call Adzuna.
  await page.route('**/discovery/sources', (r) => r.fulfill({ json: { sources: [{ id: 'adzuna', ready: true }], search: { words: ['typescript'], where: 'sydney' } } }));
  let sent: unknown;
  let answer = { created: 0, updated: 0, unchanged: 0, total: 0 };
  await page.route('**/discovery/run', (r) => {
    sent = r.request().postDataJSON();
    return r.fulfill({ json: answer });
  });
  await page.getByRole('button', { name: 'Find jobs' }).click();
  await expect(dialog.getByLabel('What')).toBeFocused();
  await expect(dialog.getByText('your active search: TypeScript')).toBeVisible();
  await dialog.getByRole('button', { name: 'Search Adzuna' }).click();
  await expect(page.getByText('Nothing found. Try fewer words')).toBeVisible();
  expect(sent).toEqual({ source: 'adzuna', where: 'Sydney' });
  answer = { created: 48, updated: 0, unchanged: 2, total: 312 };
  await dialog.getByLabel('What').fill('graduate developer');
  await page.keyboard.press('Enter');
  await expect(page.getByText('48 new postings, 0 updated, 2 already here. These are the newest 50 of 312')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(sent).toEqual({ source: 'adzuna', query: 'graduate developer', where: 'Sydney' });
});

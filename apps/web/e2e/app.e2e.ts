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
  await expect(page.getByText(/only works into an empty CareerOps/)).toBeVisible();

  // Point the same page at the empty server.
  await page.route('http://localhost:3183/**', (route) => route.continue({ url: route.request().url().replace(':3183', ':3184') }));
  await page.reload();
  await expect(page.getByLabel('Name')).toHaveValue('');
  await picker.setInputFiles(file);
  await expect(page.getByText('Backup restored')).toBeVisible();
  await expect(page.getByLabel('Name')).toHaveValue('Demo Candidate');
});

// The shared server's index page in a real browser: React takes over the list
// the server drew, a change shows without a reload, and a lost server is said
// and found again. The bundle is the one served, not the development build.
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { startHub } from '../src/review-hub.mjs';

const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-index-page-'));
const hubs = [];
test.afterEach(async () => { for (const h of hubs.splice(0)) await h.close(); });
test.afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

const hub = async (port = 0) => {
  const h = await startHub({ start: async () => { throw new Error('no folders register here'); }, port, file: path.join(dir, 'hub.json'), log: () => {} });
  hubs.push(h);
  return h;
};
const folder = (title, now) => ({ dir, title: () => title, open: () => 0, summary: () => ({ kind: 'Library contract', status: { text: 'Draft', draft: true }, left: now.left }) });

test('the index: a decision and a new review show without a reload, and a lost server is said, then found again', async ({ page }) => {
  const said = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) said.push(m.text()); });
  page.on('pageerror', (e) => said.push(String(e)));
  let h = await hub();
  const now = { left: 2 };
  h.api.mount('one', () => {}, folder('first-review', now));
  await page.goto(h.url);
  await page.evaluate(() => { window.sameDocument = true; });
  const cards = page.locator('.card');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('2 left to decide');
  now.left = 0;
  h.api.changed('one');
  await expect(cards.first()).toContainText('All decided');
  h.api.mount('two', () => {}, folder('second-review', { left: 1 }));
  await expect(cards).toHaveCount(2);
  expect(said, 'the console stays empty').toEqual([]);

  const port = Number(new URL(h.url).port);
  await hubs.pop().close();
  await expect(page.locator('.live')).toContainText('Not connected');
  await expect(cards, 'the list stays as it was').toHaveCount(2);
  h = await hub(port);
  h.api.mount('three', () => {}, folder('third-review', { left: 1 }));
  await expect(page.locator('.live')).toHaveCount(0, { timeout: 15_000 });
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('third-review');
  expect(await page.evaluate(() => window.sameDocument)).toBe(true);
});

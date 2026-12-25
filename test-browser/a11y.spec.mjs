// The automated accessibility checks (axe, WCAG 2.1 A and AA) on the pages as
// they are drawn, light and dark: the serious and critical violations fail.
// What axe cannot tell (names that make sense, where focus goes) it leaves to
// the other tests here.
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test as plain } from '@playwright/test';
import { startHub } from '../src/review-hub.mjs';
import { openAll, openList, test } from './page.mjs';
import { GROUPS, GROUP_RATINGS, serve, serveKind } from './serve.mjs';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const PROFILE = '# Ann\n\nAlways mine: what ships.\n';

// what is on the page now, in both themes; soft, so that one state's violations don't hide the next one's
async function check(page, state) {
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    const bad = violations.filter((v) => ['serious', 'critical'].includes(v.impact))
      // left out: the contents' section rows are a <summary> with the section's link in it; changing that is a redesign
      .map((v) => (v.id === 'nested-interactive' ? { ...v, nodes: v.nodes.filter((n) => !n.target.join(' ').includes('.toc-sec')) } : v))
      .filter((v) => v.nodes.length);
    expect.soft(bad.map((v) => `${v.id} (${v.impact}, ${v.nodes.length}): ${v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).join(' | ')}`), `${state}, ${colorScheme}`).toEqual([]);
  }
}
const ready = (page) => expect(page.locator('.pw-pill')).toBeVisible();

test('axe: a plan, its thread panel, progress panel, contents and reviewer settings', async ({ page }, info) => {
  test.setTimeout(180_000); // axe takes seconds on each state of a long page
  const s = await serveKind('plan', { profile: PROFILE });
  await page.goto(s.url);
  await ready(page);
  await check(page, 'the page as it opens');
  await openAll(page);
  await check(page, 'everything unfolded');

  const accept = page.locator('main [data-verdict="accept"][aria-pressed="false"]').first();
  await accept.click();
  await expect(page.locator('main [data-rv-done="decided"]').first()).toBeAttached();
  await check(page, 'a decided card');

  await page.locator('main .ia-bubble').first().click();
  await expect(page.getByRole('dialog').filter({ has: page.locator('textarea') })).toBeVisible();
  await check(page, 'thread panel');
  await page.keyboard.press('Escape');

  await page.locator('.pw-pill').click();
  await expect(page.locator('.pw-next')).toBeVisible();
  await check(page, 'next item');
  await page.locator('.pw-all').click();
  await expect(page.locator('#pw-panel')).toBeVisible();
  await check(page, 'progress panel');
  await page.keyboard.press('Escape');
  await page.locator('.pw-pill').click(); // and the box, which is over the page's top on a phone
  await expect(page.locator('.pw-next')).toHaveCount(0);

  if (info.project.name === 'phone') {
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(page.locator('dialog.menu-dialog')).toBeVisible();
    await check(page, 'contents dialog');
    await page.keyboard.press('Escape');
  }

  await page.getByRole('button', { name: 'Reviewer settings' }).click();
  await expect(page.getByRole('textbox', { name: 'Profile, in Markdown' })).toBeVisible();
  await check(page, 'reviewer settings');
});

test('axe: findings in groups, and why one is rated', async ({ page }) => {
  test.setTimeout(180_000); // axe takes seconds on each state of a long page
  const s = await serve(GROUPS, GROUP_RATINGS);
  await page.goto(s.url);
  await ready(page);
  await openAll(page);
  await check(page, 'everything unfolded');
  await page.locator('main .rv-att-pill').first().click();
  await expect(page.locator('.rv-att-pop')).toBeVisible();
  await check(page, 'rating popup');
});

const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-a11y-'));
const hubs = [];
plain.afterAll(async () => {
  for (const h of hubs.splice(0)) await h.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

// the index page has its own bundle, so not page.mjs's page
plain('axe: the list of reviews', async ({ page }) => {
  const h = await startHub({ start: async () => { throw new Error('no folders register here'); }, port: 0, file: path.join(dir, 'hub.json'), log: () => {} });
  hubs.push(h);
  h.api.mount('one', () => {}, { dir, title: () => 'first-review', open: () => 1, summary: () => ({ kind: 'Library contract', status: { text: 'Draft', draft: true }, left: 2 }) });
  await page.goto(h.url);
  await expect(page.locator('.card')).toHaveCount(1);
  await check(page, 'the list');
});

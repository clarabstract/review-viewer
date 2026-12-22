// The Changes control in a real browser: switching what to compare with
// without a reload, the last visit kept through reloads and tabs, and
// "Reload and show changes" after a revision.
import { expect, test } from './page.mjs';
import { endRevision, startRevision } from '../src/review-revision.mjs';
import { notesAdapter, serveNotes } from './serve.mjs';

const LINES = Array.from({ length: 30 }, (_, i) => `n${i}: The text of note ${i}, long enough to take a line of its own.`);
const edited = (n, text) => LINES.map((l, i) => (i === n ? `n${i}: ${text}` : l));
const item = (page, key) => page.locator(`.doc-item[data-target="note:${key}"]`);
const marked = (page) => page.locator('main .doc-item.chg');
const lastVisit = (page) => page.locator('.chg-opt', { hasText: 'Since my last visit' });
// the control: in the sidebar, or on a phone in the menu
async function choose(page, name) {
  const radio = page.locator('.chg-opt', { hasText: name }).locator('input');
  const menu = !(await radio.isVisible());
  if (menu) await page.locator('.menu-btn').click();
  await radio.check();
  if (menu) await page.keyboard.press('Escape');
}

test('a first visit says so; once the files change, the last visit is compared with, and a reload or a second tab keeps it', async ({ page, context }) => {
  const s = await serveNotes(LINES);
  await page.goto(s.url);
  await expect(lastVisit(page)).toContainText('This is your first visit');
  await expect(marked(page)).toHaveCount(0);
  s.write(edited(3, 'Now it says something else.'));
  await expect(page.locator('.rv-update')).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await page.reload();
    await expect(marked(page)).toHaveCount(1);
    await expect(item(page, 'n3')).toHaveClass(/chg-changed/);
  }
  const second = await context.newPage();
  await second.goto(s.url);
  await expect(marked(second)).toHaveCount(1);
  await page.reload();
  await expect(marked(page)).toHaveCount(1);
  await expect(lastVisit(page)).toContainText('what changed since you first opened the page');
});

test('switching keeps the page: no reload, the draft, the open fold and the scroll position', async ({ page }) => {
  const s = await serveNotes(LINES);
  await page.goto(s.url);
  await expect(lastVisit(page)).toContainText('This is your first visit');
  s.write(edited(3, 'Now it says something else.'));
  await expect(page.locator('.rv-update')).toBeVisible();
  await page.reload();
  await expect(marked(page)).toHaveCount(1);
  await item(page, 'n3').locator('.chg-tag').click(); // an open box of what changed
  await page.evaluate(() => { window.samePage = true; });
  await item(page, 'n20').locator('[data-verdict="overrule"]').click();
  const draft = item(page, 'n20').locator('textarea').first();
  await draft.fill('half a thought');
  await draft.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  const top = async () => (await draft.boundingBox()).y;
  const before = await top();

  await choose(page, 'Off');
  await expect(marked(page)).toHaveCount(0);
  await expect(page.locator('.chg-strip, .chg-host, .chg-box')).toHaveCount(0);
  expect(new URL(page.url()).search).toBe('?changes=off');
  expect(Math.abs(await top() - before)).toBeLessThan(3);
  await expect(draft).toHaveValue('half a thought');

  await choose(page, 'Since my last visit');
  await expect(marked(page)).toHaveCount(1);
  expect(new URL(page.url()).search).toBe('');
  expect(Math.abs(await top() - before)).toBeLessThan(3);
  await expect(draft).toHaveValue('half a thought');
  expect(await page.evaluate(() => window.samePage)).toBe(true);

  // the address carries the choice: off stays off after a reload
  await choose(page, 'Off');
  await expect(marked(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.pw-pill')).toBeVisible();
  await expect(marked(page)).toHaveCount(0);
});

test('after a revision, "Reload and show changes" shows what it changed, as the last update', async ({ page }) => {
  const s = await serveNotes(LINES);
  await page.goto(s.url);
  await expect(page.locator('.pw-pill')).toBeVisible();
  startRevision(s.dir, notesAdapter);
  await expect(page.locator('.rv-conn')).toContainText('revising');
  s.write(edited(5, 'The revision reworded this.'));
  endRevision(s.dir);
  await page.locator('.rv-update-changes').click();
  await expect(page).toHaveURL(/\?changes=revision$/);
  await expect(item(page, 'n5')).toHaveClass(/chg-changed/);
  await expect(marked(page)).toHaveCount(1);
  await expect(page.locator('.chg-opt', { hasText: 'Last update' }).locator('input')).toBeChecked();
});

test('a revision while the page still waits for what it can compare with: the notice asks for itself, and offers the changes', async ({ page }) => {
  const s = await serveNotes(LINES);
  let asked = 0;
  let letGo;
  const held = new Promise((r) => { letGo = r; });
  await page.route('**/graphql', async (route) => {
    if (!(route.request().postData() ?? '').includes('ChangeSources')) return route.fallback();
    asked += 1;
    if (asked > 1) return route.fallback();
    const response = await route.fetch(); // answered as things were
    await held;
    return route.fulfill({ response });
  });
  await page.goto(s.url);
  await expect(page.locator('.pw-pill')).toBeVisible();
  await expect.poll(() => asked).toBe(1);
  startRevision(s.dir, notesAdapter);
  await expect(page.locator('.rv-conn')).toContainText('revising');
  s.write(edited(5, 'The revision reworded this.'));
  endRevision(s.dir);
  await expect(page.locator('.rv-update')).toBeVisible();
  letGo();
  await expect(page.locator('.rv-update-changes')).toBeVisible();
});

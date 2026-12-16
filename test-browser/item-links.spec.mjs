// Links to things on the page in a real browser: in the list of changes, in
// what a reply says, and the commits named there.
import { expect, test } from './page.mjs';
import { serveChanged, serveKind } from './serve.mjs';

const SLUG = 'expiry-judged-before-key-fetch';
const item = (kind, id, over = {}) => ({ kind, id, title: id, code: true, body: `About ${id}.`, target: { on: id }, ...over });
const page = (items) => ({ title: 'Links', kicker: 'Library contract', summary: 'See {claims}.', sections: [{ key: 'all', title: 'All of it', blocks: [{ block: 'items', items }] }] });
const before = page([item('export', 'claims'), item('rule', 'old-rule', { body: 'It said this.' })]);
const now = page([
  item('export', 'claims', { body: 'About claims, now.' }),
  item('finding', `finding:${SLUG}`, { title: SLUG, target: { finding: SLUG }, accepts: ['verdict', 'comment'], tags: [{ text: 'medium', dot: 'medium', why: { title: 'Severity: medium', text: 'How much harm it would do if left.' } }], body: 'The expiry is judged before the key has been fetched, so a token that runs out during a slow `fetchKey` is still let through. It should be judged after.' }),
  ...Array.from({ length: 20 }, (_, i) => item('operation', `op-${i}`)),
]);
const answers = (sha) => [{ finding: SLUG, comment: 'Fix it.', outcome: `Done in ${sha.slice(0, 8)}, see [that](https://example.com/${sha.slice(0, 8)}) and \`claims\`. <b>Not bold</b>`, resolved: '2026-12-01T10:00:00Z' }];
const open = async (page) => {
  const s = await serveChanged(before, now, answers);
  await page.goto(`${s.url}${s.url.includes('?') ? '&' : '?'}changes=git:HEAD`);
  await expect(page.locator('.chg-strip li').first()).toBeVisible();
  await expect(page.locator('.pw-pill')).toBeVisible();
  return s;
};
const preview = (page) => page.locator('[data-preview]');

test('the list of changes: each name has the icon of its kind, previews on hover, focus or a tap, and wraps whole', async ({ page, isMobile }) => {
  await open(page);
  const link = page.locator(`.chg-strip a[href="#finding-finding-${SLUG}"]`);
  await expect(link).toHaveText(/^The expiry is judged before .* still let through$/);
  await expect(link.getByRole('img', { name: 'finding' })).toBeVisible();
  if (isMobile) await link.tap();
  else await link.hover();
  await expect(preview(page)).toBeVisible();
  await expect(preview(page).locator('.doc-peek-kind')).toHaveText('finding');
  await expect(preview(page).locator('h4')).toContainText(SLUG);
  await page.keyboard.press('Escape');
  await expect(preview(page)).toBeHidden();
  if (isMobile) {
    await link.tap();
    await expect(preview(page)).toBeVisible();
    expect(new URL(page.url()).hash).toBe('');
    await link.tap();
    await expect(page).toHaveURL(new RegExp(`#finding-finding-${SLUG}$`));
    await page.goBack();
  } else {
    await link.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(preview(page)).toBeVisible();
    await page.keyboard.press('Escape');
  }
  // the icon stands before the first line, inside the row
  const box = await link.evaluate((a) => {
    const row = a.closest('li').getBoundingClientRect();
    const icon = a.querySelector('.kind-icon svg').getBoundingClientRect();
    const line = a.getClientRects()[0];
    return { icon: [icon.left, icon.right, icon.top, icon.bottom], line: [line.left, line.right, line.top, line.bottom], row: [row.left, row.right], lines: a.getClientRects().length };
  });
  expect(box.icon[0]).toBeGreaterThanOrEqual(box.row[0] - 1);
  expect(box.icon[1]).toBeLessThanOrEqual(box.row[1] + 1);
  expect(box.icon[0]).toBeGreaterThanOrEqual(box.line[0] - 1);
  expect(box.icon[2]).toBeGreaterThanOrEqual(box.line[2] - 2);
  expect(box.icon[3]).toBeLessThanOrEqual(box.line[3] + 2);
  if (isMobile) expect(box.lines, 'a long title wraps').toBeGreaterThan(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('what was removed previews what it was, and goes nowhere', async ({ page, isMobile }) => {
  await open(page);
  const gone = page.locator('.chg-strip .ref-gone');
  if (isMobile) await gone.tap();
  else await gone.hover();
  await expect(preview(page)).toContainText('rule, removed');
  await expect(preview(page)).toContainText('It said this.');
  if (isMobile) await page.locator('h1').tap();
  else await page.mouse.move(0, 0);
  await expect(preview(page)).toBeHidden();
});

test('an outcome: its links and commits are the page\'s own, and HTML in it is text', async ({ page, isMobile }) => {
  const s = await open(page);
  const outcome = page.locator('main .ia-outcome').first();
  await expect(outcome).toContainText('<b>Not bold</b>');
  await expect(outcome.locator('a[href="#export-claims"]').getByRole('img', { name: 'export' })).toBeVisible();
  const commit = outcome.locator('.git-ref').first();
  await expect(commit).toHaveText(s.sha.slice(0, 8));
  const says = page.locator('.git-ref-pop');
  if (isMobile) await commit.tap();
  else await commit.hover();
  await expect(says).toContainText('Say what it was');
  await page.keyboard.press('Escape');
  await expect(says).toBeHidden();
  if (isMobile) {
    await commit.tap();
    await expect(says).toBeVisible();
    await commit.tap();
    await expect(says).toBeHidden();
  } else {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400); // the mouse's leaving has nothing more to close
    await page.keyboard.press('Tab'); // the keyboard is in use: focus shows
    await commit.focus();
    await expect(says).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(says).toBeHidden();
    await expect(commit).toBeFocused();
  }
});

test('a tag that says what it means: on hover, focus or a press, and in words alone inside a preview', async ({ page, isMobile }) => {
  await open(page);
  const tag = page.locator(`main .doc-item[data-target="finding:${SLUG}"] .doc-head button.doc-tag`);
  await expect(tag).toHaveText('medium');
  const says = preview(page).getByText('How much harm it would do if left.');
  if (isMobile) {
    await tag.tap();
    await expect(says).toBeVisible();
    await tag.tap();
    await expect(says).toBeHidden();
  } else {
    await tag.hover();
    await expect(says).toBeVisible();
    await tag.click(); // it stays
    await expect(says).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(says).toBeHidden();
    await page.keyboard.press('Tab');
    await tag.focus();
    await expect(says).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(says).toBeHidden();
    await expect(tag).toBeFocused();
    await page.locator(`.chg-strip a[href="#finding-finding-${SLUG}"]`).hover();
    await expect(preview(page).locator('span.doc-tag')).toHaveText('medium');
    await expect(preview(page).locator('button.doc-tag')).toHaveCount(0);
  }
});

test('a press on the text of a preview leaves it open, and what is selected there stays selected', async ({ page, isMobile }) => {
  await open(page);
  const link = page.locator(`.chg-strip a[href="#finding-finding-${SLUG}"]`);
  const text = preview(page).locator('.doc-body p, p').filter({ hasText: 'It should be judged after' }).first();
  if (isMobile) {
    await link.tap();
    await text.tap();
  } else {
    await page.keyboard.press('Tab');
    await link.focus();
    await expect(text).toBeVisible();
    const box = await text.boundingBox();
    await page.mouse.move(box.x + 5, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + 8, { steps: 5 });
    await page.waitForTimeout(400);
    await page.mouse.up();
    expect(await page.evaluate(() => String(getSelection()).length)).toBeGreaterThan(3);
  }
  await page.waitForTimeout(700);
  await expect(text).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(preview(page)).toBeHidden();
});

test('icons: one to a row that has its own, none over the words in the contents, and none left at the end of a line', async ({ page }) => {
  const s = await serveKind('plan');
  await page.goto(s.url);
  await expect(page.locator('.pw-pill')).toBeVisible();
  const twice = await page.locator('.doc-callout li').evaluateAll((rows) => rows.filter((r) => r.querySelector(':scope > .doc-kind svg') && r.querySelector(':scope > .doc-kind + a.ref .kind-icon')).length);
  expect(twice).toBe(0);
  const apart = (links) => links.filter((a) => {
    const icon = a.querySelector('.kind-icon svg')?.getBoundingClientRect();
    if (!icon?.width) return false;
    const walk = document.createTreeWalker(a, NodeFilter.SHOW_TEXT, (n) => (n.parentElement.closest('.kind-icon') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
    const range = document.createRange();
    const first = walk.nextNode();
    range.setStart(first, 0);
    range.setEnd(first, 1);
    const letter = range.getBoundingClientRect();
    return letter.left < icon.right - 0.5 || letter.top > icon.bottom;
  }).map((a) => a.textContent);
  expect(await page.locator('main a.ref').evaluateAll(apart)).toEqual([]);
  const menu = page.locator('.menu-btn');
  if (await menu.isVisible()) await menu.click();
  await page.locator('.toc-nav .toc-sec').evaluateAll((all) => all.forEach((d) => { d.open = true; }));
  const links = page.locator('.toc-nav .toc-sec ul a');
  expect(await links.count()).toBeGreaterThan(5);
  expect(await links.evaluateAll(apart)).toEqual([]);
});

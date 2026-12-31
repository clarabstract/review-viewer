// A list of findings in groups by what they are about, each with its
// ratings: what is on show and in what order, what goes ahead without the
// reviewer, and that Hide approved and the contents follow the groups.

import { expect, test } from './page.mjs';
import { GROUPS, GROUP_RATINGS, ratingsOf, serve } from './serve.mjs';

const list = (page) => page.locator('#section-findings');
const group = (page, title) => list(page).locator('.doc-item-group').filter({ has: page.getByRole('heading', { level: 3, name: title, exact: true }) });
const item = (page, key) => page.locator(`main .doc-item[data-target="finding:${key}"]:not(.doc-occurrence)`);
const shown = (where) => where.locator('.doc-item:visible').evaluateAll((all) => all.map((el) => el.dataset.target.slice(8)));
const toggle = (page) => list(page).locator('[data-hide-approved]');
const approve = (page) => list(page).getByRole('checkbox', { name: /^List approved/ });
const open = async (page, options = GROUP_RATINGS) => {
  const s = await serve(GROUPS, options);
  await page.goto(s.url);
  await expect(page.locator('.pw-pill')).toBeVisible();
  return s;
};
const contents = async (page) => {
  const menu = page.locator('.menu-btn');
  const phone = await menu.isVisible();
  if (phone) await menu.click();
  const links = await page.locator('.toc-nav .toc-sec ul a').evaluateAll((all) => all.map((a) => a.getAttribute('href')).filter((h) => h.startsWith('#finding')));
  if (phone) {
    await page.keyboard.press('Escape');
    await expect(page.locator('.toc-nav')).toBeHidden();
  }
  return links;
};

test('each group has its heading and what it is for; in it come Look, the unrated, Maybe, then Skip in a fold that says they go ahead', async ({ page }) => {
  await open(page);
  await expect(list(page).getByRole('heading', { level: 3 })).toHaveText(['About the contract', 'About the code', 'About the plan']);
  const contract = group(page, 'About the contract');
  await expect(contract.getByText('Approved ones are fixed in it.')).toBeVisible();
  expect(await shown(contract)).toEqual(['look-one', 'unrated-one', 'maybe-one']);
  const fold = contract.locator('[data-fold="low"] > summary');
  await expect(fold).toHaveText('2 findings rated Skip go ahead without you');
  await expect(group(page, 'About the plan').locator('[data-fold="low"] > summary')).toHaveText('1 finding rated Skip goes ahead without you');
  await fold.click();
  expect(await shown(contract)).toEqual(['look-one', 'unrated-one', 'maybe-one', 'skip-one', 'skip-two']);
  await expect(item(page, 'skip-one').locator('[data-rv-state]')).toHaveText('Rated Skip: goes ahead unless you dismiss it');
  // dismissed, it doesn't go ahead, and the fold stops saying so of it
  await item(page, 'skip-one').getByRole('button', { name: 'Dismiss' }).click();
  await expect(fold).toHaveText('2 findings rated Skip, 1 of them going ahead without you');
  await approve(page).first().click();
  await expect(fold).toHaveText('2 findings rated Skip');
  // nothing is wider than the page
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test('the heading says the kind, so a card in its group doesn\'t; a preview elsewhere does. The severity is plain text that says what it means', async ({ page, isMobile }) => {
  await open(page);
  const card = item(page, 'look-one');
  await expect(card.locator('.doc-kind')).toHaveCount(0);
  const severity = card.locator('.doc-tag-dotted');
  await expect(severity).toHaveText('low');
  expect(await severity.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('0px');
  await (isMobile ? severity.tap() : severity.click());
  await expect(page.getByText('How much harm it would do.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('How much harm it would do.')).toBeHidden();
  const link = page.locator('#section-after a[href="#finding-finding-look-one"]');
  await (isMobile ? link.tap() : link.hover());
  await expect(page.locator('.rv-peek .doc-kind', { hasText: 'contract' }).first()).toBeVisible();
});

test('a finding\'s pill opens why it is rated so; corrected up it waits, corrected down it goes ahead', async ({ page }) => {
  await open(page);
  const row = async () => {
    await page.locator('.pw-pill').click();
    const text = await page.locator('.pw-list').first().innerText();
    await page.keyboard.press('Escape');
    return text;
  };
  expect(await row()).toContain('3');
  const code = group(page, 'About the code');
  await item(page, 'code-look').locator('.rv-att-pill').click();
  await page.locator('.rv-att-pop select').first().selectOption('partly');
  await page.locator('.rv-att-pop select').nth(1).selectOption('medium');
  await expect(item(page, 'code-look').locator('.rv-att-pill')).toHaveText(/Maybe/);
  await page.keyboard.press('Escape');
  await expect(code.locator('[data-rv-state]')).toHaveText('Rated Maybe: goes ahead unless you dismiss it');
  const plan = group(page, 'About the plan');
  await plan.locator('[data-fold="low"] > summary').click();
  await item(page, 'plan-skip').locator('.rv-att-pill').click();
  await page.locator('.rv-att-pop select').nth(2).selectOption('high');
  await expect(item(page, 'plan-skip').locator('[data-rv-state]')).toHaveText('Rated Maybe: goes ahead unless you dismiss it');
  await expect(plan.locator('[data-fold="low"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await item(page, 'plan-skip').locator('.rv-att-pill').click();
  await page.locator('.rv-att-pop select').nth(1).selectOption('high');
  await expect(item(page, 'plan-skip').locator('[data-rv-state]')).toHaveText('Agreed when you approve the list');
});

test('Hide approved leaves out what goes ahead, and the heading of a group with nothing left; approved, the list is one line', async ({ page }) => {
  await open(page);
  expect(await contents(page)).toHaveLength(7);
  await toggle(page).click();
  await expect(list(page).locator('.doc-hide-said')).toHaveText('4 hidden');
  await expect(group(page, 'About the plan')).toBeHidden();
  await expect(group(page, 'About the contract').locator('[data-fold="low"]')).toBeHidden();
  expect(await shown(list(page))).toEqual(['look-one', 'unrated-one', 'code-look']);
  expect(await contents(page)).toEqual(['look-one', 'unrated-one', 'code-look'].map((k) => `#finding-finding-${k}`));
  // the last of a group dismissed from the keyboard: its heading goes, and focus stays in the list
  const button = item(page, 'code-look').getByRole('button', { name: 'Dismiss' });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(group(page, 'About the code')).toBeHidden();
  expect(await page.evaluate(() => document.activeElement.closest('#section-findings') !== null)).toBe(true);
  await approve(page).first().click();
  await expect(list(page).locator('.doc-hide-said')).toHaveText('Approved · 7 findings hidden');
  await expect(list(page).getByRole('heading', { level: 3 })).toHaveCount(0);
  await toggle(page).click();
  await expect(list(page).getByRole('heading', { level: 3 })).toHaveCount(3);
});

test('every finding rated Skip: nothing waits, and the page says so; a fixed one can still be dismissed', async ({ page }) => {
  const all = ['look-one', 'unrated-one', 'maybe-one', 'skip-one', 'skip-two', 'code-look', 'plan-skip'];
  await open(page, { ...GROUP_RATINGS, ratings: ratingsOf(Object.fromEntries(all.map((k) => [`finding:${k}`, 'skip']))), answers: [{ finding: 'code-look', outcome: 'Read the state first.', status: 'fixed', resolved: '2026-12-15T10:00:00Z' }] });
  await expect(list(page).locator('.rv-approve [data-rv-state]').first()).toHaveText('Not approved. Nothing here waits for you.');
  expect(await shown(list(page))).toEqual([]);
  await expect(page.locator('.pw-new')).toBeHidden();
  await page.locator('.pw-pill').click();
  await expect(page.locator('.pw-list').first()).not.toContainText('Findings');
  await page.keyboard.press('Escape');
  await group(page, 'About the code').locator('[data-fold="low"] > summary').click();
  await expect(item(page, 'code-look')).toContainText('Read the state first.');
  await item(page, 'code-look').getByRole('button', { name: 'Dismiss' }).click();
  await expect(item(page, 'code-look').locator('[data-rv-state]')).toHaveText('Dismissed');
});

test('a finding its specialist hasn\u2019t looked at can\u2019t be set to already decided, and its popup says why; the others can', async ({ page }) => {
  const ratings = ratingsOf({ 'finding:look-one': 'review', 'finding:maybe-one': 'maybe' });
  Object.assign(ratings.items['finding:look-one'], { specialist: 'security', route: 'specialist:security' });
  await open(page, { ...GROUP_RATINGS, ratings });
  const pop = page.locator('.rv-att-pop');
  await item(page, 'look-one').locator('.rv-att-pill').click();
  await expect(pop).toContainText('The security specialist hasn\u2019t reviewed this yet, or their review isn\u2019t recorded. You can decide it once they have, or dismiss it now.');
  await expect(pop.getByLabel('Already decided')).toHaveCount(0);
  await expect(pop.getByLabel('Impact')).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('held.png') });
  await page.keyboard.press('Escape');
  await item(page, 'maybe-one').locator('.rv-att-pill').click();
  await expect(pop.getByLabel('Already decided')).toHaveCount(1);
});

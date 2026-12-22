// Hide approved, on a list of findings: what it leaves out, where it is
// remembered, and where the reader is left when it hides what was pressed.

import { expect, test } from './page.mjs';
import { CONTRACT, FINDINGS, TWO_LISTS, serve } from './serve.mjs';

const ready = (page) => expect(page.locator('.pw-pill')).toBeVisible();
const item = (page, target) => page.locator(`main .doc-item[data-target="${target}"]:not(.doc-occurrence)`);

const list = (page) => page.locator('#section-findings');
const toggle = (page) => list(page).locator('[data-hide-approved]');
const approve = (page) => list(page).getByRole('checkbox', { name: /^List approved/ });
const top = (locator) => locator.evaluate((el) => el.getBoundingClientRect().top);
const focused = (page) => page.evaluate(() => {
  const el = document.activeElement;
  return el.dataset.hideApproved !== undefined ? 'switch' : el.closest('.doc-item')?.dataset.target ?? el.tagName;
});
const open = async (page, doc, options, hash = '') => {
  const s = await serve(doc, options);
  await page.goto(s.url + hash);
  await ready(page);
  return s;
};
const APPROVED = { answers: [{ at: 'findings', verdict: 'accept' }] };
// the contents, in the sidebar or the phone's menu
const contents = async (page) => {
  const menu = page.locator('.menu-btn');
  const phone = await menu.isVisible();
  if (phone) await menu.click();
  const links = await page.locator('.toc-nav .toc-sec ul a').evaluateAll((all) => all.map((a) => a.getAttribute('href')));
  if (phone) await page.keyboard.press('Escape');
  return links;
};

test('an approved list is one line with its switch, is left out of the contents, stays so over a reload, and can be shown and taken back', async ({ page }) => {
  await open(page, FINDINGS, APPROVED);
  await expect(approve(page)).toHaveCount(2);
  expect(await contents(page)).toContain('#finding-finding-one');
  await toggle(page).click();
  const short = async () => {
    await expect(list(page).locator('.doc-hide-said')).toHaveText('Approved · 3 findings hidden');
    await expect(approve(page)).toHaveCount(0);
    await expect(list(page).locator('.doc-item:visible')).toHaveCount(0);
    await expect(list(page).getByText('Each is agreed unless')).toBeHidden();
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
    expect((await list(page).boundingBox()).height).toBeLessThan(130); // the heading and the line, on two lines on a phone
    expect((await contents(page)).filter((h) => h.startsWith('#finding'))).toEqual([]);
  };
  await short();
  expect(await focused(page)).toMatch(/switch|BUTTON/);
  await page.reload();
  await ready(page);
  await short();
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(approve(page)).toHaveCount(2);
  await approve(page).first().click();
  await expect(approve(page).first()).toHaveAttribute('aria-checked', 'false');
  await toggle(page).click();
  await expect(list(page).locator('.doc-item:visible')).toHaveCount(3);
});

test('it leaves out findings and nothing else; Hide finished items leaves out the rest too, until the next load', async ({ page }) => {
  await open(page, CONTRACT);
  const others = page.locator('main .doc-item:not([data-target^="finding:"]):visible');
  const before = await others.count();
  expect(before).toBeGreaterThan(0);
  await toggle(page).click();
  await item(page, 'finding:open-one').getByRole('button', { name: 'Dismiss' }).click();
  await expect(item(page, 'finding:open-one')).toBeHidden();
  await expect(others).toHaveCount(before);
  const inPanel = page.getByRole('button', { name: 'Hide finished items' });
  await page.locator('.pw-pill').click();
  await expect(inPanel).toHaveAttribute('aria-pressed', 'false');
  await inPanel.click();
  await expect.poll(() => others.count()).toBeLessThan(before);
  await page.reload();
  await ready(page);
  await expect(others).toHaveCount(before);
  await expect(item(page, 'finding:open-one')).toBeHidden();
  // with both on, the list's own switch brings its findings back
  await page.locator('.pw-pill').click();
  await inPanel.click();
  await page.keyboard.press('Escape');
  await toggle(page).click();
  await expect(item(page, 'finding:open-one')).toBeVisible();
  await expect(others).toHaveCount(before);
});

test('a partly hidden list says how many: what was dismissed goes, what is open stays, and so does a fix whose outcome is new to the reviewer', async ({ page }) => {
  await open(page, FINDINGS, { answers: [{ finding: 'one', verdict: 'overrule' }, { finding: 'three', outcome: 'Done.', status: 'fixed' }] });
  await toggle(page).click();
  await expect(list(page).locator('.doc-hide-said')).toHaveText('1 hidden');
  await expect(list(page).locator('.doc-item:visible')).toHaveCount(2);
  await expect(item(page, 'finding:two')).toBeVisible();
  await expect(item(page, 'finding:three')).toBeVisible();
  await expect(approve(page)).toHaveCount(2);
  expect((await contents(page)).filter((h) => h.startsWith('#finding'))).toEqual(['#finding-finding-two', '#finding-finding-three']);
});

test('a link to a hidden finding shows it, and only it', async ({ page }) => {
  const s = await open(page, FINDINGS, APPROVED);
  await toggle(page).click();
  await expect(item(page, 'finding:two')).toBeHidden();
  await page.goto('about:blank');
  await page.goto(`${s.url}#finding-finding-two`);
  await ready(page);
  await expect(item(page, 'finding:two')).toBeInViewport();
  await expect(list(page).locator('.doc-item:visible')).toHaveCount(1);
  await expect(list(page).locator('.doc-hide-said')).toHaveText('2 hidden');
  await expect(approve(page)).toHaveCount(2);
});

test('a link on the page to a hidden finding shows it; Back hides it again', async ({ page }) => {
  const doc = { ...TWO_LISTS, sections: [{ key: 'see', title: 'See', text: 'Read {finding:second} first.' }, ...TWO_LISTS.sections] };
  await open(page, doc, { answers: [{ at: 'findings-first', verdict: 'accept' }, { at: 'findings-second', verdict: 'accept' }] });
  await page.locator('[data-hide-approved]').first().click();
  await expect(page.locator('.doc-hide-said')).toHaveText(['Approved · 1 finding hidden', 'Approved · 1 finding hidden']);
  await page.locator('#section-see a[href="#finding-finding-second"]').click();
  // a touch shows a preview first, and goes there from it
  if (await item(page, 'finding:second').isHidden()) await page.locator('.rv-peek a[href="#finding-finding-second"]').first().click();
  await expect(item(page, 'finding:second')).toBeInViewport();
  await expect(item(page, 'finding:first')).toBeHidden();
  await page.goBack();
  await expect(item(page, 'finding:second')).toBeHidden();
});

test('only a list with findings has the switch, and a choice made in one tab leaves the others as they are', async ({ page, context }) => {
  const s = await open(page, CONTRACT);
  await expect(page.locator('[data-hide-approved]')).toHaveCount(1);
  const other = await context.newPage();
  await other.goto(s.url);
  await ready(other);
  await toggle(page).click();
  await other.waitForTimeout(300);
  await item(other, 'finding:open-one').getByRole('button', { name: 'Dismiss' }).click();
  await expect(item(other, 'finding:open-one')).toBeVisible();
  await expect(toggle(other)).toHaveAttribute('aria-pressed', 'false');
  await other.close();
});

for (const which of ['first', 'last']) {
  test(`approving from the ${which} button: focus is on the switch, and the page stays where it is`, async ({ page }) => {
    await open(page, FINDINGS);
    await toggle(page).click();
    const button = approve(page)[which]();
    await button.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(200);
    // what is beside the button and doesn't go: the list's top above the first, the next list below the last
    const beside = page.locator(which === 'first' ? '#section-findings' : '#section-after');
    const was = await top(beside);
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(approve(page)).toHaveCount(0);
    expect(await focused(page)).toBe('switch');
    await page.waitForTimeout(300);
    expect(Math.abs(await top(beside) - was)).toBeLessThanOrEqual(2);
  });
}

test('dismissing a finding that is then hidden: focus goes to the next one, where the last was', async ({ page }) => {
  await open(page, FINDINGS);
  await toggle(page).click();
  const button = item(page, 'finding:one').getByRole('button', { name: 'Dismiss' });
  await button.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  const was = await top(item(page, 'finding:two'));
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(item(page, 'finding:one')).toBeHidden();
  expect(await focused(page)).toBe('finding:two');
  await page.waitForTimeout(300);
  const now = await top(item(page, 'finding:two'));
  expect(now).toBeLessThanOrEqual(was + 2);
  expect(now).toBeGreaterThan(-2);
});

// A choice the reviewer accepted shows only under All: Must look and Normal
// leave it out, and the section says how many, with a button that shows them.
// A switch the reader pressed (Hide approved, Hide finished items) holds in
// every view; the view decides only what has no switch of its own.

import { expect, test } from './page.mjs';
import { NESTED, serve } from './serve.mjs';

const ready = (page) => expect(page.locator('.pw-pill')).toBeVisible();
const item = (page, target) => page.locator(`main .doc-item[data-target="${target}"]:not(.doc-occurrence)`);
const line = (page) => page.locator('#section-choices .doc-accepted-hidden');
const view = async (page, name) => {
  const menu = page.locator('.menu-btn');
  const phone = await menu.isVisible();
  if (phone) await menu.click();
  await page.getByRole('radio', { name, exact: true }).click();
  if (phone) await page.keyboard.press('Escape');
};

test('an accepted choice is left out under Must look and Normal, shown under All and by the line\'s button; a link to it still shows it', async ({ page }) => {
  const s = await serve(NESTED, { answers: [{ note: 'settled', verdict: 'accept' }] });
  await page.goto(s.url);
  await ready(page);
  await expect(item(page, 'note:settled')).toBeHidden();
  await expect(item(page, 'note:waiting')).toBeVisible();
  await expect(line(page)).toHaveText('1 accepted choice hidden: they show under All. Show all');
  await view(page, 'Must look');
  await expect(item(page, 'note:settled')).toBeHidden();
  await line(page).getByRole('button', { name: 'Show all' }).click();
  await expect(item(page, 'note:settled')).toBeVisible();
  await expect(line(page)).toHaveCount(0);
  await view(page, 'Normal');
  await expect(item(page, 'note:settled')).toBeHidden();
  // what the address names is never left out
  await page.goto(`${s.url}#${await item(page, 'note:settled').getAttribute('id')}`);
  await ready(page);
  await expect(item(page, 'note:settled')).toBeVisible();
});

test('accepting a choice under Normal leaves it out at once; taking the verdict back under All brings it back under Normal', async ({ page }) => {
  const s = await serve(NESTED);
  await page.goto(s.url);
  await ready(page);
  await expect(line(page)).toHaveCount(0);
  await item(page, 'note:waiting').locator('[data-verdict="accept"]').first().click();
  await expect(item(page, 'note:waiting')).toBeHidden();
  await expect(line(page)).toContainText('1 accepted choice hidden');
  await view(page, 'All');
  await item(page, 'note:waiting').locator('[data-verdict="accept"]').first().click();
  await expect(item(page, 'note:waiting').locator('[data-verdict="accept"]').first()).toHaveAttribute('aria-pressed', 'false');
  await view(page, 'Normal');
  await expect(item(page, 'note:waiting')).toBeVisible();
});

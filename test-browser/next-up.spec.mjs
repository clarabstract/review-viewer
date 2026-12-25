// The progress widget's flow: the pill opens the next item to decide, which
// goes to it and gives way to the one after once it is decided; after the
// last, telling the thread that asked for the review, until it has it.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from './page.mjs';
import { PLAN, gql, serve } from './serve.mjs';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test', 'stub-cli.mjs');
const received = (s) => spawnSync(process.execPath, [CLI, 'received', s.dir], { encoding: 'utf8' });
const note = (key, level) => ({ id: `note:${key}`, kind: 'choice', title: `Choice ${key}`, body: Array.from({ length: 14 }, (_, i) => `Why ${key}, part ${i + 1}.`).join('\n\n'), target: { note: key }, accepts: ['verdict', 'comment'], level });
const THREE = { ...PLAN, topBlocks: [], sections: [{ key: 'notes', title: 'What needs your decision', blocks: [{ block: 'items', items: [note('a', 'high'), note('b', 'high'), note('c', 'high')] }] }] };
const item = (page, key) => page.locator(`main .doc-item[data-target="note:${key}"]:not(.doc-occurrence)`).first();
const accept = (page, key) => item(page, key).locator('[data-verdict="accept"]').click();
const next = (page) => page.locator('.pw-next');
const start = async (page, s) => {
  await page.goto(s.url);
  await expect(page.locator('.pw-pill')).toBeVisible();
};

test('one item after the other, then telling the thread, until it has it', async ({ page }) => {
  const s = await serve(THREE);
  await start(page, s);
  await expect(next(page)).toHaveCount(0);
  await page.locator('.pw-pill').click();
  for (const [key, after] of [['a', 'b'], ['b', 'c'], ['c', null]]) {
    const go = next(page).locator('.pw-item');
    await expect(go).toContainText(`Choice ${key}`);
    await go.click();
    await expect(item(page, key)).toBeInViewport();
    await expect(item(page, key)).toBeFocused();
    await expect(next(page), 'it stays while the reader decides').toBeVisible();
    await accept(page, key);
    if (after) await expect(go).toContainText(`Choice ${after}`);
  }
  const tell = next(page).getByRole('button', { name: 'Tell the planner I’m done' });
  await tell.click();
  await expect(next(page)).toContainText('Sent.');
  await expect(next(page)).toContainText('isn’t listening right now');
  await expect(next(page)).toBeFocused();
  expect(received(s).status).toBe(0);
  await expect(next(page), 'the thread has it, so it goes').toHaveCount(0);
  await expect(page.locator('.pw-pill')).toBeFocused();
  await expect(page.locator('.pw-pill-text')).toHaveText('All decided');
  await page.locator('.pw-pill').click();
  await expect(next(page)).toContainText('The planner has your review.');
  await expect(tell).toHaveCount(0);
});

test('with nothing left, the pill and the whole panel both offer it', async ({ page }) => {
  const s = await serve(THREE, { answers: ['a', 'b', 'c'].map((k) => ({ note: k, verdict: 'accept' })) });
  await start(page, s);
  await page.locator('.pw-pill').click();
  await expect(next(page).locator('.pw-tell')).toBeFocused();
  await next(page).locator('.pw-all').click();
  await expect(next(page), 'the panel takes its place').toHaveCount(0);
  await page.locator('.pw-panel .pw-tell').click();
  await expect(page.locator('.pw-panel')).toContainText('Sent.');
  // taken back by opening one again: it isn't complete any more
  await gql(s, 'mutation { answer(input: { target: "note:b" }) { target } }');
  await expect(page.locator('.pw-panel .pw-item')).toHaveCount(1);
  expect(received(s).status).toBe(1);
});

test('it stays through a reload; Escape and its cross close it', async ({ page }) => {
  const s = await serve(THREE);
  await start(page, s);
  const pill = page.locator('.pw-pill');
  await pill.click();
  await page.reload();
  await expect(next(page).locator('.pw-item')).toContainText('Choice a');
  await pill.click();
  await expect(next(page)).toHaveCount(0);
  await pill.click();
  await page.keyboard.press('Escape');
  await expect(next(page)).toHaveCount(0);
  await expect(pill).toBeFocused();
  await expect(pill).toHaveAttribute('aria-expanded', 'false');
});

test('an item whose question waits for an answer lets the next one go first', async ({ page }) => {
  const s = await serve(THREE);
  await start(page, s);
  await page.locator('.pw-pill').click();
  await gql(s, 'mutation { ask(target: "note:a", text: "Why?") { id } }');
  await expect(next(page).locator('.pw-item')).toContainText('Choice b');
  await accept(page, 'b');
  await accept(page, 'c');
  await expect(next(page).locator('.pw-item')).toContainText('Choice a');
  await expect(next(page)).toContainText('once your question is answered');
});

test('something new to decide, or a page out of date, is said and not sent', async ({ page }) => {
  const s = await serve(THREE, { answers: ['a', 'b', 'c'].map((k) => ({ note: k, verdict: 'accept' })) });
  await start(page, s);
  await page.locator('.pw-pill').click();
  await page.route('**/graphql', (route) => {
    if (!(route.request().postData() ?? '').includes('"CompleteReview"')) return route.fallback();
    return route.fulfill({ json: { data: null, errors: [{ message: 'Not sent: the files have changed. Reload.', extensions: { code: 'CONFLICT', reload: true } }] } });
  });
  await next(page).locator('.pw-tell').click();
  await expect(next(page).getByRole('alert')).toContainText('Not sent: the files have changed. Reload.');
  await expect(next(page).getByRole('button', { name: 'Reload' })).toBeVisible();
  await expect(next(page).locator('.pw-tell')).toBeEnabled();
});

test('what it goes to lands clear of the box, by its start when it is taller than the window', async ({ page }) => {
  const tall = { ...note('a', 'high'), body: Array.from({ length: 60 }, (_, i) => `Why a, part ${i + 1}.`).join('\n\n') };
  const s = await serve({ ...THREE, sections: [{ ...THREE.sections[0], blocks: [{ block: 'items', items: [tall, note('b', 'high'), note('c', 'high')] }] }] });
  await start(page, s);
  await page.locator('.pw-pill').click();
  await next(page).locator('.pw-item').click();
  await expect(item(page, 'a')).toBeFocused();
  const [box, card, height] = [await next(page).boundingBox(), await item(page, 'a').boundingBox(), page.viewportSize().height];
  expect(card.y).toBeGreaterThanOrEqual(0);
  expect(card.y).toBeLessThan(height / 2);
  // a phone's box is at the top, over the whole width; a desktop's is in the corner
  if (box.y < height / 3) expect(card.y).toBeGreaterThanOrEqual(box.y + box.height);
});

test('on a phone on its side, the box leaves the heading and the buttons of what it goes to clear', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  const s = await serve(THREE);
  await start(page, s);
  await page.locator('.pw-pill').click();
  await next(page).locator('.pw-item').click();
  await expect(item(page, 'a')).toBeFocused();
  const box = await next(page).boundingBox();
  const card = await item(page, 'a').boundingBox();
  expect(card.y).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThan(card.y + 60);
  expect(box.y + box.height).toBeLessThanOrEqual(390);
  await accept(page, 'a');
  await expect(next(page).locator('.pw-item')).toContainText('Choice b');
});

test('telling the thread that fails keeps focus on the button, and Escape on the pill closes the box', async ({ page }) => {
  const s = await serve(THREE, { answers: ['a', 'b', 'c'].map((k) => ({ note: k, verdict: 'accept' })) });
  await start(page, s);
  await page.locator('.pw-pill').click();
  await page.route('**/graphql', (route) => (route.request().postData()?.includes('completeReview') ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'No.', extensions: { code: 'CONFLICT' } }] }) }) : route.fallback()));
  await page.keyboard.press('Enter');
  await expect(next(page).getByRole('alert')).toContainText('Not sent');
  await expect(next(page).locator('.pw-tell')).toBeFocused();
  await page.locator('.pw-pill').focus();
  await page.keyboard.press('Escape');
  await expect(next(page)).toHaveCount(0);
});

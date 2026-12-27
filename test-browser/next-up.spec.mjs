// The progress widget's flow: the pill's arrow opens the next item to decide
// in the pill, which goes to it and gives way to the one after once it is decided; after the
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
const box = (page) => page.locator('.pw-box');
const go = (page) => page.locator('.pw-go');
const turn = (page) => page.locator('.pw-turn');
const count = (page) => page.locator('.pw-pill');
const panel = (page) => page.locator('.pw-panel');
const DONE = { answers: ['a', 'b', 'c'].map((k) => ({ note: k, verdict: 'accept' })) };
const start = async (page, s) => {
  await page.goto(s.url);
  await expect(count(page)).toBeVisible();
};
const refuse = (page, error) => page.route('**/graphql', (route) => {
  if (!(route.request().postData() ?? '').includes('"CompleteReview"')) return route.fallback();
  return route.fulfill({ json: { data: null, errors: [error] } });
});

test('one item after the other, then telling the thread, until it has it', async ({ page }) => {
  const s = await serve(THREE);
  await start(page, s);
  await expect(go(page)).toHaveCount(0);
  await expect(count(page).locator('.pw-pill-text')).toHaveText('3 left to decide');
  const { height } = await box(page).boundingBox();
  await turn(page).click();
  let left = 3;
  for (const [key, after] of [['a', 'b'], ['b', 'c'], ['c', null]]) {
    await expect(go(page)).toContainText(`Choice ${key}`);
    await expect(count(page).locator('.pw-pill-text')).toHaveText(String(left));
    expect((await box(page).boundingBox()).height, 'no taller than it was').toBeCloseTo(height, 0);
    await go(page).click();
    await expect(item(page, key)).toBeInViewport();
    await expect(item(page, key)).toBeFocused();
    await accept(page, key);
    left -= 1;
    if (after) await expect(go(page)).toContainText(`Choice ${after}`);
  }
  await page.getByRole('button', { name: 'Tell the planner I’m done' }).and(go(page)).click();
  await expect(go(page)).toHaveText('Not picked up. What to do');
  await expect(go(page)).toBeFocused();
  await go(page).click();
  await expect(panel(page)).toContainText('hasn’t picked it up, and nothing is listening');
  await page.keyboard.press('Escape');
  await go(page).focus();
  expect(received(s).status).toBe(0);
  await expect(go(page), 'the thread has it, so it goes').toHaveCount(0);
  await expect(turn(page)).toBeFocused();
  await expect(count(page).locator('.pw-pill-text')).toHaveText('All decided');
  await turn(page).click();
  await expect(go(page)).toHaveText('The planner has your review');
});

test('the count opens the whole list, which offers it too when nothing is left', async ({ page }) => {
  const s = await serve(THREE, DONE);
  await start(page, s);
  await count(page).click();
  await panel(page).locator('.pw-tell').click();
  await expect(panel(page)).toContainText('Saved.');
  // taken back by opening one again: it isn't complete any more
  await gql(s, 'mutation { answer(input: { target: "note:b" }) { target } }');
  await expect(panel(page).locator('.pw-item')).toHaveCount(1);
  expect(received(s).status).toBe(1);
});

test('it stays through a reload; the arrow and Escape put the pill back as it was', async ({ page }) => {
  const s = await serve(THREE);
  await start(page, s);
  const was = await box(page).boundingBox();
  await turn(page).click();
  await expect(turn(page)).toHaveAttribute('aria-expanded', 'true');
  await page.reload();
  await expect(go(page)).toContainText('Choice a');
  await turn(page).click();
  await expect(go(page)).toHaveCount(0);
  await expect(count(page).locator('.pw-pill-text')).toHaveText('3 left to decide');
  expect(await box(page).boundingBox()).toEqual(was);
  await turn(page).click();
  await go(page).focus();
  await page.keyboard.press('Escape');
  await expect(go(page)).toHaveCount(0);
  await expect(turn(page)).toBeFocused();
  await expect(turn(page)).toHaveAttribute('aria-expanded', 'false');
});

test('a long name is shown whole over several lines, and the pill stays narrow', async ({ page }) => {
  const long = { ...note('a', 'high'), title: 'Whether a reminder that bounced is sent again to the second address on file, and after how long' };
  const s = await serve({ ...THREE, sections: [{ ...THREE.sections[0], blocks: [{ block: 'items', items: [long] }] }] });
  await start(page, s);
  await turn(page).click();
  const text = go(page).locator('.pw-go-text');
  await expect(text).toContainText(long.title);
  expect(await text.evaluate((el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1)).toBe(false);
  expect(await text.evaluate((el) => getComputedStyle(el).textOverflow)).not.toBe('ellipsis');
  await expect(go(page)).toHaveAttribute('title', long.title);
  expect((await box(page).boundingBox()).width).toBeLessThanOrEqual(340);
});

test('an item whose question waits for an answer lets the next one go first', async ({ page }) => {
  const s = await serve(THREE);
  await start(page, s);
  await turn(page).click();
  await gql(s, 'mutation { ask(target: "note:a", text: "Why?") { id } }');
  await expect(go(page)).toContainText('Choice b');
  await accept(page, 'b');
  await accept(page, 'c');
  await expect(go(page)).toContainText('Choice a');
  await expect(go(page)).toHaveText(/^Once answered: Choice a/);
});

test('with a question still waiting, it says so in the list before anything is sent', async ({ page }) => {
  const s = await serve(THREE, DONE);
  await gql(s, 'mutation { ask(target: "note:a", text: "Why?") { id } }');
  await start(page, s);
  await turn(page).click();
  await go(page).click();
  await expect(panel(page)).toContainText('1 question is still waiting for an answer.');
  expect(received(s).status, 'not sent yet').toBe(1);
  await panel(page).locator('.pw-tell').click();
  await expect(panel(page)).toContainText('Saved.');
});

test('a refusal is said in the pill, with why and Reload in the list; focus stays', async ({ page }) => {
  const s = await serve(THREE, DONE);
  await start(page, s);
  await turn(page).click();
  await refuse(page, { message: 'Not sent: the files have changed. Reload.', extensions: { code: 'CONFLICT', reload: true } });
  await go(page).press('Enter');
  await expect(go(page)).toHaveText('Not sent. See why');
  await expect(go(page)).toBeFocused();
  await go(page).press('Enter');
  await expect(panel(page).getByRole('alert')).toContainText('Not sent: the files have changed. Reload.');
  await expect(panel(page).getByRole('button', { name: 'Reload' })).toBeVisible();
  await expect(panel(page).locator('.pw-tell')).toBeEnabled();
  // something left to decide again: that refusal is over
  await gql(s, 'mutation { answer(input: { target: "note:b" }) { target } }');
  await expect(go(page)).toContainText('Choice b');
  await gql(s, 'mutation { answer(input: { target: "note:b", verdict: "accept" }) { target } }');
  await expect(go(page)).toHaveText('Tell the planner I’m done');
});

test('Escape in the pill closes its line and leaves a thread panel open', async ({ page }) => {
  const s = await serve(THREE);
  await start(page, s);
  await item(page, 'a').locator('.ia-bubble').first().click();
  await expect(page.locator('.ia-panel')).toBeVisible();
  await turn(page).dispatchEvent('click');
  await turn(page).focus();
  await page.keyboard.press('Escape');
  await expect(go(page)).toHaveCount(0);
  await expect(page.locator('.ia-panel')).toBeVisible();
  await expect(turn(page)).toBeFocused();
});

for (const [name, size] of [['', null], [', on a phone on its side', { width: 844, height: 390 }]]) {
  test(`what it goes to lands clear of the pill, by its start when it is too tall${name}`, async ({ page }) => {
    if (size) await page.setViewportSize(size);
    const tall = { ...note('a', 'high'), body: Array.from({ length: 60 }, (_, i) => `Why a, part ${i + 1}.`).join('\n\n') };
    const s = await serve({ ...THREE, sections: [{ ...THREE.sections[0], blocks: [{ block: 'items', items: [tall, note('b', 'high'), note('c', 'high')] }] }] });
    await start(page, s);
    await turn(page).click();
    await go(page).click();
    await expect(item(page, 'a')).toBeFocused();
    const [pill, card, height] = [await box(page).boundingBox(), await item(page, 'a').boundingBox(), page.viewportSize().height];
    expect(card.y).toBeGreaterThanOrEqual(0);
    expect(card.y).toBeLessThan(height / 2);
    // on a phone the pill is at the top, under the bar with the section's name; on a desktop in the corner
    if (pill.y < height / 3) {
      expect(card.y).toBeGreaterThanOrEqual(pill.y + pill.height);
      const bar = await page.locator('.menu-bar').boundingBox();
      expect(pill.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    }
  });
}

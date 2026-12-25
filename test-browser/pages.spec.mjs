// Both page kinds in a real browser: the Must look / Normal / All
// filter, a rating correction taking effect, and the counts of what is left
// to decide (header, Look at these first), which follow the open items only.
import { expect, test } from './page.mjs';
import { CONTRACT, NESTED, PLAN, TWO_LISTS, gql, serve } from './serve.mjs';

// the detail control: in the sidebar, or on a phone in the menu
const VIEW = { 'Must look': 'high', Normal: 'default', All: 'all' };
const view = (page, name) => ({
  async click() {
    const v = VIEW[name];
    const shown = page.locator(`.view-ctl:visible button[data-view="${v}"]`);
    const menu = !(await shown.count());
    if (menu) await page.locator('.menu-btn').click();
    await page.locator(`.view-ctl:visible button[data-view="${v}"]`).first().click();
    await expect(page.locator(`.view-ctl:visible button[data-view="${v}"]`).first()).toHaveAttribute('aria-checked', 'true');
    if (menu) await page.keyboard.press('Escape');
  },
});
const item = (page, target) => page.locator(`.doc-item[data-target="${target}"]:not(.doc-occurrence)`).first();
const visibleBody = (page, target) => item(page, target).locator(':scope > :not(.doc-head)').first();

test('planner page: the filter shows rated Look alone, the default, or everything opened', async ({ page }) => {
  const s = await serve(PLAN);
  await page.goto(s.url);
  await expect(page.locator('.pw-pill')).toBeVisible();
  // Normal: Look and Maybe on show, Skip folded
  await expect(item(page, 'on:normal-one')).toBeVisible();
  await expect(item(page, 'on:skipped-one')).toBeHidden();
  await expect(page.locator('details[data-fold="low"] > summary').first()).toContainText('rated Skip');
  // Must look: the normal ones fold away
  await view(page, 'Must look').click();
  await expect(item(page, 'on:doc')).toBeVisible();
  await expect(item(page, 'on:normal-one')).toBeHidden();
  // All: every fold open, Skip included
  await view(page, 'All').click();
  await expect(item(page, 'on:skipped-one')).toBeVisible();
  await expect(item(page, 'note:b')).toBeVisible();
});

// a verdict on findings, given on the page as it is now
async function judge(s, target, verdict) {
  const { version } = (await gql(s, '{ review { version } }')).data.review;
  const { errors } = await gql(s, 'mutation($input: AnswerInput!, $v: String) { answer(input: $input, seenVersion: $v) { target } }', { input: { target, verdict }, v: version });
  expect(errors).toBeUndefined();
}

test('contract page: unrated findings show in full in every view; a fixed one needs no decision', async ({ page }) => {
  const s = await serve(CONTRACT, { answers: [{ finding: 'fixed-one', outcome: 'Fixed: it says so now.', status: 'fixed' }] });
  await page.goto(s.url);
  await expect(page.locator('.pw-pill')).toBeVisible();
  for (const mode of ['Must look', 'Normal', 'All']) {
    await view(page, mode).click();
    await expect(item(page, 'finding:open-one')).toBeVisible();
    await expect(item(page, 'finding:open-one').locator('p').filter({ hasText: 'Something is wrong.' })).toBeVisible();
  }
  await expect(item(page, 'finding:fixed-one')).toHaveAttribute('data-rv-finished', /.*/);
  await expect(item(page, 'finding:fixed-one')).toContainText('nothing to decide');
  await expect(item(page, 'finding:fixed-one').locator('[data-state="fixed"]')).toHaveCount(1);
  await expect(item(page, 'finding:open-one').locator('[data-state="open"]')).toHaveCount(1);
  // the header counts the open finding's list only: one thing to decide (approving the list)
  await expect(page.locator('[data-left-count]')).toHaveText('1 left to decide');
  // dismissed, the open one is decided: no list left to approve
  await judge(s, 'finding:open-one', 'overrule');
  await expect(page.locator('[data-left-count]')).toHaveText(/All decided/);
});

test('planner page: counts come from the open items, in the header and in Look at these first', async ({ page }) => {
  const s = await serve(PLAN);
  await page.goto(s.url);
  const left = page.locator('[data-left-count]');
  // note a (high) and the cases of doc (rated Look, 2 cases) are open; note b is a note too
  await expect(left).toHaveText(/^\d+ left to decide$/);
  const before = Number((await left.textContent()).match(/\d+/)[0]);
  const strip = page.locator('.doc-callout');
  await expect(strip.locator('[data-open-count]')).toHaveText('2 of 2 left');
  await expect(strip.locator('li[data-state-row="note:a"]')).toHaveAttribute('data-state', 'open');
  await gql(s, 'mutation($input: AnswerInput!) { answer(input: $input) { target } }', { input: { target: 'note:a', verdict: 'accept' } });
  await expect(strip.locator('li[data-state-row="note:a"]')).toHaveAttribute('data-state', 'decided');
  await expect(strip.locator('[data-open-count]')).toHaveText('1 of 2 left');
  await expect(left).toHaveText(`${before - 1} left to decide`);
  // the progress pill says the same
  await expect(page.locator('.pw-pill')).toContainText(`${before - 1} left to decide`);
});

test('a correction that changes a rating moves the item: out of Look, its fold and counts follow', async ({ page }) => {
  const s = await serve(PLAN);
  await page.goto(s.url);
  await expect(item(page, 'on:doc')).toHaveAttribute('data-attention', 'high');
  await expect(page.locator('.doc-callout [data-open-count]')).toHaveText('2 of 2 left');
  const r = await gql(s, 'mutation { setFactor(target: "on:doc", factor: "decided", value: "yes") { rating { page } } }');
  expect(r.data.setFactor.rating.page).toBe('low');
  await page.reload();
  await expect(item(page, 'on:doc')).toHaveAttribute('data-attention', 'low');
  await expect(item(page, 'on:doc')).toBeHidden(); // in the Skip fold now
  await expect(item(page, 'on:doc').locator('xpath=ancestor::details[@data-fold="low"]')).toHaveCount(1);
  await view(page, 'Must look').click();
  await expect(item(page, 'on:doc')).toBeHidden();
  // its cases are no longer to be reviewed: one fewer left
  await expect(page.locator('.doc-callout li[data-state-row="on:doc"]')).toHaveAttribute('data-state', 'decided');
});

test('when nothing in a notes group needs a decision it says so', async ({ page }) => {
  const s = await serve({ ...PLAN, sections: [PLAN.sections[1]].map((sec) => ({ ...sec, blocks: [{ ...sec.blocks[0], items: sec.blocks[0].items.map((n) => ({ ...n, level: 'low' })) }] })) });
  await page.goto(s.url);
  await expect(page.locator('.doc-empty')).toHaveText('Nothing needs your decision');
});

test('the comment bubble opens the panel with a question or a comment to choose', async ({ page }) => {
  const s = await serve(PLAN);
  await page.goto(s.url);
  const bubble = item(page, 'note:a').locator('.ia-bubble').first();
  await expect(bubble).toBeVisible();
  await bubble.click();
  const panel = page.locator('.ia-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.ia-p-acts button')).toHaveCount(2);
});

test('the attention popup stays inside the window: it opens above a pill near the bottom', async ({ page }) => {
  const s = await serve(PLAN);
  await page.goto(s.url);
  const pill = item(page, 'on:doc').locator('.rv-att-pill').first();
  await expect(pill).toBeVisible();
  // a short window, so the pill sits near its bottom
  const pb = await pill.boundingBox();
  await page.setViewportSize({ width: page.viewportSize().width, height: Math.round(pb.y + pb.height + 50) });
  const before = await pill.boundingBox();
  expect(before.y).toBeGreaterThan(page.viewportSize().height - 120);
  await pill.click();
  const pop = page.locator('.rv-att-pop');
  await expect(pop).toBeVisible();
  const box = await pop.boundingBox();
  const vh = page.viewportSize().height;
  const p = await pill.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(vh);
  expect(box.y + box.height).toBeLessThanOrEqual(p.y + 1); // above the pill
});

test('the attention popup keeps what was typed in it when another comment is saved elsewhere', async ({ page }) => {
  const s = await serve(PLAN);
  await page.goto(s.url);
  await item(page, 'on:doc').locator('.rv-att-pill').first().click();
  const pop = page.locator('.rv-att-pop');
  await pop.getByLabel('Already decided').selectOption('yes'); // asks where it was said, and opens the box to type it
  const typed = pop.getByLabel('The decision, in your words');
  await typed.fill('We keep the old export.');
  const hint = pop.getByLabel('Where you think you said it');
  if (await hint.count()) await hint.fill('last week');
  // an unrelated comment is saved: the page gets an event, and the popup is drawn again
  const r = await gql(s, 'mutation($input: AnswerInput!) { answer(input: $input) { target } }', { input: { target: 'note:a', verdict: 'accept', comment: 'Fine.' } });
  expect(r.errors).toBeFalsy();
  await page.waitForTimeout(600); // the event reaches the page and the popup is drawn again
  await expect(typed).toHaveValue('We keep the old export.');
  if (await hint.count()) await expect(hint).toHaveValue('last week');
});

const ANSWER = 'mutation($input: AnswerInput!) { answer(input: $input) { target } }';

test('two lists of findings, one approved: the header, the callout and the cards agree on the one left', async ({ page }) => {
  const s = await serve(TWO_LISTS, { answers: [{ at: 'findings-first', verdict: 'accept' }] });
  await page.goto(s.url);
  const left = page.locator('[data-left-count]');
  const strip = page.locator('.doc-callout');
  await expect(left).toHaveText('1 left to decide');
  await expect(item(page, 'finding:first').locator('.doc-card-state')).toHaveAttribute('data-state', 'decided');
  await expect(item(page, 'finding:second').locator('.doc-card-state')).toHaveAttribute('data-state', 'open');
  await expect(strip.locator('[data-open-count]')).toHaveText('1 of 2 left');
  await expect(strip.locator('li[data-state-row="finding:second"]')).toHaveAttribute('data-state', 'open');
  await judge(s, 'at:findings-second', 'accept');
  await expect(left).toHaveText(/All decided/);
  await expect(strip.locator('[data-open-count]')).toHaveText(/all decided/);
});

test('the phone menu says how many are left to look at first, and follows a decision', async ({ page }) => {
  test.skip(page.viewportSize().width > 900, 'the menu is the phone page\'s');
  const s = await serve(PLAN, { answers: [{ note: 'a', verdict: 'accept' }] });
  await page.goto(s.url);
  await expect(page.locator('[data-left-count]')).toHaveText('1 left to decide');
  await page.locator('.menu-btn').click();
  await page.locator('.view-ctl:visible button[data-view="high"]').click();
  const line = page.locator('.menu-effect');
  await expect(line).toHaveText('Must look: 1 to look at first');
  await gql(s, ANSWER, { input: { target: 'note:a' } });
  await expect(line).toHaveText('Must look: 2 to look at first');
});

test('Hide finished items keeps only what is open, and what holds something open', async ({ page }) => {
  const s = await serve(NESTED, { answers: [{ note: 'settled', verdict: 'accept' }] });
  await page.goto(s.url);
  await expect(page.locator('[data-left-count]')).toHaveText('2 left to decide');
  await page.locator('.pw-pill').click();
  await page.locator('.pw-filter').click();
  const onShow = () => page.locator('.doc-item').evaluateAll((all) => all.filter((n) => n.getClientRects().length).map((n) => n.getAttribute('data-target') || n.id));
  await expect.poll(onShow).toEqual(['note:waiting', 'on:holder', 'on:inside']);
  // a card around it goes with the last open thing in it
  await gql(s, 'mutation($input: AnswerInput!, $v: String) { answer(input: $input, seenVersion: $v) { target } }', { input: { target: 'on:inside', cases: 'reviewed' }, v: (await gql(s, '{ review { version } }')).data.review.version });
  await expect.poll(onShow).toEqual(['note:waiting']);
});

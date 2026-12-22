// v0.28.0, from the second-model review of v0.18.0-v0.20.0: a proposed
// verdict on a finding saved through "Edit first", a refusal said once with
// Reload where sending it again can't help, taking back the list's approval
// on a page that is out of date, and the rating popup after a correction that
// leaves the level as it was.

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { reply } from '../src/review-server.mjs';
import { expect, test } from './page.mjs';
import { CONTRACT, GROUPS, GROUP_RATINGS, gql, serve } from './serve.mjs';

const ready = (page) => expect(page.locator('.pw-pill')).toBeVisible();
const item = (page, target) => page.locator(`main .doc-item[data-target="${target}"]:not(.doc-occurrence)`);
const said = async (s, target) => (await gql(s, '{ review { answers { target verdict comment } } }')).data.review.answers.find((a) => a.target === target) ?? {};
const open = async (page, s) => {
  await page.goto(s.url);
  await ready(page);
};
// the page is drawn; then what it is drawn from changes under it (an export's
// text, here), and the server says so
const stale = async (page, s, doc) => {
  const before = (await gql(s, '{ review { version } }')).data.review.version;
  doc.sections[1].blocks[0].items[0].body = 'The main export, said otherwise.';
  writeFileSync(path.join(s.dir, 'doc', 'notes.txt'), 'changed: since the page was drawn\n');
  await expect.poll(async () => (await gql(s, '{ review { version } }')).data.review.version, { timeout: 15000 }).not.toBe(before);
};
const contract = () => structuredClone(CONTRACT);

test('Edit first on a proposed verdict for a finding saves the comment with the verdict', async ({ page }) => {
  const s = await serve(CONTRACT, { watch: true }); // the reply is written to the file, as the reply command does
  const q = (await gql(s, 'mutation { ask(target: "finding:open-one", text: "Is this real?") { id } }')).data.ask;
  reply(s.dir, q.id, 'It isn\u2019t: the caller checks it first.', { adapter: s.adapter, proposal: { verdict: 'overrule', comment: 'The caller checks it first.' } });
  await open(page, s);
  await item(page, 'finding:open-one').locator('.ia-bubble').first().click();
  const panel = page.locator('.ia-panel');
  await panel.getByRole('button', { name: 'Edit first' }).click();
  const box = panel.locator('textarea.ia-text');
  await expect(box).toHaveValue('The caller checks it first.');
  await box.fill('The caller checks it first, in confirm().');
  await panel.getByRole('button', { name: 'Save comment' }).click();
  await expect(panel).toContainText('Comment saved, with the verdict Overrule');
  await expect.poll(() => said(s, 'finding:open-one')).toMatchObject({ verdict: 'overrule', comment: 'The caller checks it first, in confirm().' });
});

test('Edit first, refused on a page that is out of date: after Reload what was typed is still there, and Edit first again keeps it', async ({ page }) => {
  const doc = contract();
  const s = await serve(doc, { watch: true });
  const q = (await gql(s, 'mutation { ask(target: "finding:open-one", text: "Is this real?") { id } }')).data.ask;
  reply(s.dir, q.id, 'It isn\u2019t.', { adapter: s.adapter, proposal: { verdict: 'overrule', comment: 'The caller checks it first.' } });
  await open(page, s);
  const panel = page.locator('.ia-panel');
  const box = panel.locator('textarea.ia-text');
  const edit = async () => {
    await item(page, 'finding:open-one').locator('.ia-bubble').first().click();
    await panel.getByRole('button', { name: 'Edit first' }).click();
  };
  await edit();
  await box.fill('Edited by me.');
  await stale(page, s, doc);
  await panel.getByRole('button', { name: 'Save comment' }).click();
  await panel.locator('.ia-form').getByRole('button', { name: 'Reload' }).click();
  await ready(page);
  await edit();
  await expect(box).toHaveValue('Edited by me.');
  await expect(panel.locator('.ia-hint')).toContainText('What you typed before is kept');
  await panel.getByRole('button', { name: 'Save comment' }).click();
  await expect.poll(() => said(s, 'finding:open-one')).toMatchObject({ verdict: 'overrule', comment: 'Edited by me.' });
  page.said.length = 0; // the refusal
});

test('a verdict refused on a page that is out of date says "Not saved" once and offers Reload, not Retry', async ({ page }) => {
  const doc = contract();
  const s = await serve(doc, { watch: true });
  await open(page, s);
  await stale(page, s, doc);
  await item(page, 'finding:open-one').getByRole('button', { name: 'Dismiss' }).click();
  const fail = page.locator('.rv[data-rv="finding:open-one"] .rv-fail');
  await expect(fail).toContainText('Not saved: the findings have changed since this page was drawn. Reload to read them as they are now. What you entered is kept.');
  await expect(fail).not.toContainText('Not saved: Not saved');
  await expect(fail).not.toContainText('..');
  await expect(fail.getByRole('button', { name: 'Reload' })).toBeVisible();
  await expect(fail.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  expect((await said(s, 'finding:open-one')).verdict ?? null).toBeNull();
  await fail.getByRole('button', { name: 'Reload' }).click();
  await ready(page);
  await item(page, 'finding:open-one').getByRole('button', { name: 'Dismiss' }).click();
  await expect.poll(async () => (await said(s, 'finding:open-one')).verdict).toBe('overrule');
});

test('the list\u2019s approval can be taken back on a page that is out of date, and not given', async ({ page }) => {
  const doc = contract();
  const s = await serve(doc, { watch: true, answers: [{ at: 'findings', verdict: 'accept' }] });
  await open(page, s);
  const box = page.locator('#section-findings').getByRole('checkbox', { name: /^List approved/ }).first();
  await expect(box).toHaveAttribute('aria-checked', 'true');
  await stale(page, s, doc);
  await box.click();
  await expect(box).toHaveAttribute('aria-checked', 'false');
  await expect.poll(async () => (await said(s, 'at:findings')).verdict ?? null).toBeNull();
  await expect(page.locator('#section-findings .rv-fail')).toHaveCount(0);
  // approving again on that page is refused: it would agree with what the page doesn't show
  await box.click();
  await expect(page.locator('#section-findings .rv-fail').first()).toContainText('Not saved: the findings have changed');
  expect((await said(s, 'at:findings')).verdict ?? null).toBeNull();
});

test('a correction in the rating popup that leaves the level as it was says Saved, not Saving\u2026 for ever', async ({ page }) => {
  const s = await serve(GROUPS, GROUP_RATINGS);
  await open(page, s);
  // look-one is rated Look (decided no, uncertainty low, impact and leverage high); decided partly leaves it Look
  await item(page, 'finding:look-one').locator('.rv-att-pill').click();
  const pop = page.locator('.rv-att-pop');
  await expect(pop).toBeVisible();
  await pop.locator('select').first().selectOption('partly');
  await expect(item(page, 'finding:look-one').locator('.rv-att-pill')).toHaveText(/Look/);
  await expect(pop).toContainText('Saved.');
  await expect(pop).not.toContainText('Saving…', { timeout: 3000 });
});

test('a correction and a typed decision on a finding whose words changed under the page are refused with Reload; two corrections in a row are not', async ({ page }) => {
  const doc = structuredClone(GROUPS);
  const s = await serve(doc, { ...GROUP_RATINGS, watch: true });
  await open(page, s);
  const pop = page.locator('.rv-att-pop');
  const factors = async () => (await gql(s, '{ review { answers { target factors decision { quote } } } }')).data.review.answers.find((a) => a.target === 'finding:look-one') ?? {};
  // up to date: one correction moves the item, and another follows on the page as it then is
  await item(page, 'finding:look-one').locator('.rv-att-pill').click();
  await pop.getByLabel('Impact').selectOption('low');
  await expect(item(page, 'finding:look-one').locator('.rv-att-pill')).toHaveText(/Maybe/);
  await expect(pop).toHaveCount(0);
  await item(page, 'finding:look-one').locator('.rv-att-pill').click();
  await pop.getByLabel('Impact').selectOption('high');
  await expect(item(page, 'finding:look-one').locator('.rv-att-pill')).toHaveText(/Look/);
  expect((await factors()).factors ?? null).toBeNull();

  const before = (await gql(s, '{ review { version } }')).data.review.version;
  doc.sections[0].blocks[0].items[0].body = 'What look-one says now is something else.';
  writeFileSync(path.join(s.dir, 'doc', 'notes.txt'), 'changed: since the page was drawn\n');
  await expect.poll(async () => (await gql(s, '{ review { version } }')).data.review.version, { timeout: 15000 }).not.toBe(before);
  if (!await pop.count()) await item(page, 'finding:look-one').locator('.rv-att-pill').click();
  await pop.getByLabel('Reviewer leverage').selectOption('low');
  await expect(pop).toContainText('Not saved: the findings have changed since this page was drawn. Reload to read them as they are now.');
  await expect(pop.getByRole('button', { name: 'Reload' })).toHaveCount(1);
  await expect(pop.getByLabel('Reviewer leverage')).toHaveValue('high');
  await pop.getByLabel('Already decided').selectOption('yes');
  await pop.getByLabel('The decision, in your words').fill('Do as it suggests');
  await pop.getByRole('button', { name: 'Save as decided' }).click();
  await expect(pop.locator('.rv-att-find')).toContainText('What you typed is kept.');
  expect(await factors()).toEqual({});
  await pop.locator('.rv-att-find').getByRole('button', { name: 'Reload' }).click();
  await expect(item(page, 'finding:look-one')).toContainText('something else');
  await ready(page);
  await item(page, 'finding:look-one').locator('.rv-att-pill').click();
  await expect(pop.getByLabel('The decision, in your words')).toHaveValue('Do as it suggests');
  await pop.getByRole('button', { name: 'Save as decided' }).click();
  await expect.poll(async () => (await factors()).decision?.quote).toBe('Do as it suggests');
});

test('two failures in a row where a decision was made: the last one is what shows', async ({ page }) => {
  const s = await serve(GROUPS, GROUP_RATINGS);
  await open(page, s);
  await item(page, 'finding:look-one').locator('.rv-att-pill').click();
  const pop = page.locator('.rv-att-pop');
  let refuse = '';
  await page.route('**/graphql', (route) => {
    const body = route.request().postData() ?? '';
    if (body.includes('FindDecision')) return route.fulfill({ json: { errors: [{ message: 'Nobody to ask', extensions: { code: 'UNAVAILABLE' } }] } });
    if (body.includes('SayDecision')) return route.fulfill({ json: { errors: [{ message: refuse, extensions: { code: 'CONFLICT' } }] } });
    return route.fallback();
  });
  await pop.getByLabel('Already decided').selectOption('yes');
  const find = pop.locator('.rv-att-find');
  await find.getByLabel('The decision, in your words').fill('Leave it.');
  for (const said of ['Refused once', 'Refused twice']) {
    refuse = said;
    await find.getByRole('button', { name: 'Save as decided' }).click();
    await expect(find.locator('.rv-att-status')).toContainText(said);
  }
  await expect(find.locator('.rv-att-status')).not.toContainText('Refused once');
  await expect(find.getByLabel('The decision, in your words')).toHaveValue('Leave it.');
  page.said.length = 0;
});

test('Edit first over an unsaved answer keeps it and says so; over an earlier proposal not touched, the new one takes its place', async ({ page }) => {
  const doc = contract();
  doc.sections.unshift({ key: 'open', title: 'Open', blocks: [{ block: 'items', items: [{ id: 'note:who', kind: 'unresolved', title: 'Who owns it?', target: { note: 'who' }, accepts: ['answer', 'comment'], level: 'high' }] }] });
  const s = await serve(doc, { watch: true });
  const propose = async (target, text, proposal) => {
    const q = (await gql(s, `mutation { ask(target: "${target}", text: "${text}") { id } }`)).data.ask;
    reply(s.dir, q.id, 'Like so.', { adapter: s.adapter, proposal });
  };
  await propose('note:who', 'Who?', { answer: 'Ann owns it.' });
  await propose('finding:open-one', 'Real?', { verdict: 'overrule', comment: 'First proposal.' });
  await propose('finding:open-one', 'Sure?', { verdict: 'accept', comment: 'Second proposal.' });
  await open(page, s);
  const panel = page.locator('.ia-panel');
  const answer = item(page, 'note:who').locator('[data-rv-answer]');
  await answer.fill('Bob owns it.');
  await item(page, 'note:who').locator('.ia-bubble').first().click();
  await panel.getByRole('button', { name: 'Edit first' }).click();
  await expect(panel).toContainText('You have an unsaved answer');
  await expect(answer).toHaveValue('Bob owns it.');
  await page.keyboard.press('Escape');
  await answer.fill('');
  await item(page, 'note:who').locator('.ia-bubble').first().click();
  await panel.getByRole('button', { name: 'Edit first' }).click();
  await expect(answer).toHaveValue('Ann owns it.');

  const box = panel.locator('textarea.ia-text');
  await item(page, 'finding:open-one').locator('.ia-bubble').first().click();
  await panel.getByRole('button', { name: 'Edit first' }).first().click();
  const first = await box.inputValue();
  await panel.getByRole('button', { name: 'Edit first' }).last().click();
  await expect(box).not.toHaveValue(first);
  await expect(box).toHaveValue(/^(First|Second) proposal\.$/);
  await expect(panel.locator('.ia-hint')).not.toContainText('is kept');
});

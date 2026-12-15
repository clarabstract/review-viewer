// What the page keeps as its own state, in a real browser: folds through a
// reload, Back and Forward; one draft for everywhere a note is shown; what
// another tab saved meanwhile; text typed while a save is on its way; and
// what floats over the page staying with what it is about.
import { expect, openAll, test } from './page.mjs';
import { PLAN, gql, serve, serveKind, serveNotes } from './serve.mjs';

const ANSWER = 'mutation($input: AnswerInput!) { answer(input: $input) { target } }';
const REVIEW = '{ review { answers { target verdict answer comment missing } } }';
const said = async (s, target) => (await gql(s, REVIEW)).data.review.answers.find((a) => a.target === target) ?? {};
const save = (s, input) => gql(s, ANSWER, { input });
const item = (page, target) => page.locator(`main .doc-item[data-target="${target}"]:not(.doc-occurrence)`).first();
const ready = (page) => expect(page.locator('.pw-pill')).toBeVisible();
const comment = async (page, target) => {
  await item(page, target).locator('.ia-bubble').first().click();
  const panel = page.locator('.ia-panel');
  await panel.locator('.ia-p-acts [data-mode="comment"]').click();
  return panel;
};
// holds back the requests of one operation until let go
async function hold(page, operation) {
  const held = [];
  let on = true;
  await page.route('**/graphql', async (route) => {
    if (!on || !(route.request().postData() ?? '').includes(`"${operation}"`)) return route.fallback();
    await new Promise((r) => { held.push(r); });
    return route.fallback();
  });
  return { arrived: () => expect.poll(() => held.length).toBeGreaterThan(0), letGo() { on = false; for (const r of held) r(); } };
}
const QUESTION = { id: 'note:q', kind: 'unresolved', title: 'Who owns it?', target: { note: 'q' }, accepts: ['answer', 'comment'], level: 'high' };
const WITH_FOLDS = { ...PLAN, sections: [...PLAN.sections, { key: 'more', title: 'More', blocks: [{ block: 'prose', text: 'It ends with {note:b}.' }, { block: 'items', items: Array.from({ length: 12 }, (_, i) => ({ id: `x${i}`, kind: 'part', title: `x${i}`, dom: `x${i}`, body: 'A line of text.\n\nAnd one more.', target: { on: `x${i}` } })) }] }] };

test('folds the reader set, and those a jump opened, are there after a reload; Back closes only the jump\'s', async ({ page }) => {
  const s = await serve(WITH_FOLDS);
  await page.goto(s.url);
  await ready(page);
  const own = item(page, 'on:doc').locator('details.doc-cases');
  await own.locator(':scope > summary').click();
  const skipped = page.locator('#section-notes details[data-fold="low"]');
  await expect(skipped).not.toHaveAttribute('open');
  await page.locator('#section-more a.ref[href="#choice-note-b"]').click(); // in a closed fold: a first tap goes there too
  await expect(page).toHaveURL(/#choice-note-b$/);
  await expect(skipped).toHaveAttribute('open');
  await page.reload();
  await ready(page);
  await expect(skipped).toHaveAttribute('open');
  await expect(own).toHaveAttribute('open');
  await page.goBack();
  await expect(skipped).not.toHaveAttribute('open');
  await expect(own).toHaveAttribute('open');
  await page.goForward();
  await expect(skipped).toHaveAttribute('open');
});

test('an item a jump shows whole stays whole after Back', async ({ page }) => {
  const s = await serveKind('library');
  await page.goto(s.url);
  await ready(page);
  const folded = item(page, 'on:parseRoomCode');
  const height = async () => (await folded.boundingBox()).height;
  const before = await height();
  const id = await folded.getAttribute('id');
  await page.evaluate((to) => { [...document.querySelectorAll('main a.ref')].find((a) => a.getAttribute('href') === `#${to}` && a.checkVisibility()).click(); }, id);
  await expect(page).toHaveURL(new RegExp(`#${id}$`));
  await expect.poll(height).toBeGreaterThan(before);
  await page.goBack();
  await expect(page).not.toHaveURL(/#/);
  await page.waitForTimeout(200);
  expect(await height()).toBeGreaterThan(before);
});

test('an item shown twice has one draft: typed in one, it is in the other, and saved from either it goes', async ({ page }) => {
  const s = await serveKind('plan');
  await page.goto(s.url);
  await ready(page);
  await openAll(page);
  // the box for a missing case, in the requirement and in the cards that show it again
  const target = await page.evaluate(() => {
    const all = [...document.querySelectorAll('main .rv[data-rv]')].filter((n) => n.querySelector('.rv-add-case')).map((n) => n.dataset.rv);
    return all.find((t, i) => all.indexOf(t) !== i);
  });
  const box = (i) => page.locator(`main .rv[data-rv="${target}"] .rv-add-case input`).nth(i);
  await box(1).fill('an empty list');
  await expect(box(0)).toHaveValue('an empty list');
  await box(0).press('Enter');
  await expect(box(1)).toHaveValue('');
  await expect(box(0)).toHaveValue('');
  expect((await said(s, target)).missing).toContain('an empty list');
});

test('what another tab saved meanwhile shows beside what is typed, and the reader chooses', async ({ page }) => {
  const s = await serve({ ...PLAN, sections: [{ key: 'open', title: 'Open', blocks: [{ block: 'items', items: [QUESTION, ...PLAN.sections[1].blocks[0].items] }] }] });
  await page.goto(s.url);
  await ready(page);
  const answer = item(page, 'note:q');
  const box = answer.locator('[data-rv-answer]');
  await box.fill('Mine');
  await save(s, { target: 'note:q', answer: 'Theirs' });
  const newer = answer.locator('.rv-newer');
  await expect(newer.locator('blockquote')).toHaveText('Theirs');
  await expect(box).toHaveValue('Mine');
  await box.press('Control+Enter');
  await expect(answer.locator('.rv-status')).toContainText('Choose between');
  expect((await said(s, 'note:q')).answer).toBe('Theirs');
  await newer.getByRole('button', { name: 'Keep mine' }).click();
  await box.press('Control+Enter');
  await expect.poll(async () => (await said(s, 'note:q')).answer).toBe('Mine');
});

test('the panel: a comment another tab saved is offered, and kept through a reload', async ({ page }) => {
  const s = await serve(PLAN, { answers: [{ note: 'a', comment: 'First.' }] });
  await page.goto(s.url);
  await ready(page);
  let panel = await comment(page, 'note:a');
  await panel.locator('textarea').fill('Mine.');
  await page.reload();
  await ready(page);
  await save(s, { target: 'note:a', comment: 'Theirs.' });
  panel = await comment(page, 'note:a');
  await expect(panel.locator('textarea')).toHaveValue('Mine.');
  await expect(panel.locator('.rv-newer blockquote')).toHaveText('Theirs.');
  await panel.getByRole('button', { name: 'Use the saved text' }).click();
  await expect(panel.locator('textarea')).toHaveValue('Theirs.');
  await expect(panel.locator('.rv-newer')).toHaveCount(0);
});

test('a comment that finishes saving leaves the panel as the reader has it by then', async ({ page }) => {
  const s = await serve(PLAN);
  await page.goto(s.url);
  await ready(page);
  const panel = await comment(page, 'note:a');
  await panel.locator('textarea').fill('On its way.');
  const saving = await hold(page, 'Answer');
  await panel.locator('textarea').press('Control+Enter');
  await panel.locator('textarea').press('Control+Enter'); // twice sends once
  await saving.arrived();
  // on to a question meanwhile
  await panel.locator('.ia-close').click();
  await item(page, 'note:a').locator('.ia-bubble').first().click();
  await panel.locator('.ia-p-acts [data-mode="ask"]').click();
  await panel.locator('textarea').fill('And why?');
  saving.letGo();
  await expect.poll(async () => (await said(s, 'note:a')).comment).toBe('On its way.');
  await page.waitForTimeout(300);
  await expect(panel.locator('textarea')).toBeVisible();
  await expect(panel.locator('textarea')).toHaveValue('And why?');
  await expect(panel.locator('textarea')).toBeFocused();
});

test('typing while a save is on its way: the caret and the text stay', async ({ page }) => {
  const s = await serve(PLAN);
  await page.goto(s.url);
  await ready(page);
  const panel = await comment(page, 'note:a');
  const box = panel.locator('textarea');
  await box.fill('The end.');
  const saving = await hold(page, 'Answer');
  await box.press('Control+Enter');
  await saving.arrived();
  await box.press('Home');
  await box.pressSequentially('Not ');
  saving.letGo();
  await expect.poll(async () => (await said(s, 'note:a')).comment).toBe('The end.');
  await page.waitForTimeout(300);
  await box.pressSequentially('yet: ');
  await expect(box).toHaveValue('Not yet: The end.');
  await expect(panel.locator('.ia-form .ia-status')).toContainText('What you typed since is not');
});

test('the decision typed in the attention popup is kept when it closes, and over a reload', async ({ page }) => {
  const s = await serve(PLAN);
  const open = async () => {
    await item(page, 'on:doc').locator('.rv-att-pill').first().click();
    await page.locator('.rv-att-pop').getByLabel('Already decided').selectOption('yes');
    return page.getByLabel('The decision, in your words');
  };
  await page.goto(s.url);
  await ready(page);
  await (await open()).fill('We keep it.');
  await page.keyboard.press('Escape');
  await expect(page.locator('.rv-att-pop')).toHaveCount(0);
  await expect(await open()).toHaveValue('We keep it.');
  await page.reload();
  await ready(page);
  await expect(await open()).toHaveValue('We keep it.');
});

test('a corrected rating regroups the page where it is: no reload, a draft stays, focus is on the item\'s pill', async ({ page }) => {
  const s = await serve(PLAN);
  await page.goto(s.url);
  await ready(page);
  await page.evaluate(() => { window.samePage = true; });
  const panel = await comment(page, 'note:a');
  await panel.locator('textarea').fill('Half a comment');
  await panel.locator('.ia-close').click();
  await item(page, 'on:doc').locator('.rv-att-pill').first().click();
  const pop = page.locator('.rv-att-pop');
  const impact = pop.locator('select').nth(1);
  const now = await impact.inputValue();
  const values = await impact.locator('option').evaluateAll((all) => all.map((o) => o.value));
  const level = () => item(page, 'on:doc').getAttribute('data-attention');
  const before = await level();
  for (const v of values.filter((x) => x !== now)) {
    if (await level() !== before || !await pop.count()) break;
    await impact.selectOption(v);
    await page.waitForTimeout(500);
  }
  expect(await level()).not.toBe(before);
  expect(await page.evaluate(() => window.samePage)).toBe(true);
  const again = await comment(page, 'note:a');
  await expect(again.locator('textarea')).toHaveValue('Half a comment');
});

const LINES = Array.from({ length: 12 }, (_, i) => `n${i}: The text of note ${i}.`);
test('the open panel stays with its item when the comparison is switched', async ({ page }) => {
  const s = await serveNotes(LINES);
  await page.goto(s.url);
  await expect(page.locator('.chg-opt', { hasText: 'Since my last visit' })).toContainText('first visit');
  s.write(LINES.map((l, i) => (i === 1 ? 'n1: Now something else.' : l)));
  await expect(page.locator('.rv-update')).toBeVisible();
  await page.goto(`${s.url}?changes=off`);
  await ready(page);
  const panel = await comment(page, 'note:n6');
  const apart = async () => (await panel.boundingBox()).y - (await item(page, 'note:n6').boundingBox()).y;
  const before = await apart();
  await page.evaluate(() => document.querySelector('.chg-opt input[value="last-visit"]').click()); // in the menu, on a phone
  await expect(page.locator('main .doc-item.chg')).toHaveCount(1);
  await expect.poll(async () => Math.abs(await apart() - before)).toBeLessThan(3);
});

test('Escape over an open panel closes the preview first, then the panel', async ({ page }) => {
  const s = await serve(WITH_FOLDS);
  await page.goto(s.url);
  await ready(page);
  await comment(page, 'on:x3');
  await page.keyboard.press('Tab'); // focus from the keyboard previews; focus a click or a script moves doesn't
  await page.locator('#section-more a.ref[href="#choice-note-b"]').focus();
  await expect(page.locator('[data-preview]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-preview]')).toBeHidden();
  await expect(page.locator('.ia-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ia-panel')).toBeHidden();
});

test('a jump from the progress panel outlines the item it lands on, a copy too, and Back takes the outline away', async ({ page }) => {
  // the first place the choice shows is a copy
  const s = await serve({ ...PLAN, sections: [{ key: 'about', title: 'About', blocks: [{ block: 'prose', text: 'Before anything else.' }, { block: 'items', items: [{ ref: 'note:a' }] }] }, ...PLAN.sections] });
  await page.goto(s.url);
  await ready(page);
  const outlined = () => page.locator('main .doc-target').evaluateAll((all) => all.map((n) => `${n.dataset.target}${n.classList.contains('doc-occurrence') ? ' copy' : ''}`));
  expect(await outlined()).toEqual([]);
  await page.locator('.pw-pill').click();
  await page.locator('.pw-panel .pw-item', { hasText: 'Choice a' }).first().click();
  await expect.poll(outlined).toEqual(['note:a copy']);
  await page.reload();
  await ready(page);
  expect(await outlined()).toEqual(['note:a copy']);
  await page.goBack();
  await expect.poll(outlined).toEqual([]);
});

test('a comment saved as soon as it is typed leaves the page where it is', async ({ page }) => {
  const s = await serve(WITH_FOLDS);
  await page.goto(s.url);
  await ready(page);
  await item(page, 'on:x5').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const panel = await comment(page, 'on:x5');
  const y = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(50);
  await panel.locator('textarea').fill('Quick.');
  await panel.locator('.ia-submit').click();
  await expect(panel.locator('textarea')).toBeHidden();
  await page.waitForTimeout(500); // the box had focus this long ago
  expect(await page.evaluate(() => window.scrollY)).toBe(y);
});

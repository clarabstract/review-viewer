// What is typed and not saved, in a real browser: typing on while the reader's
// own text is on its way, in every box; a browser that refuses to keep
// drafts, is full, or fills up later; text whose box has gone from the page.
import { expect, openAll, test } from './page.mjs';
import { PLAN, gql, serve, serveKind, serveNotes } from './serve.mjs';

const REVIEW = '{ review { answers { target verdict answer comment missing } questions { target text } } }';
const review = async (s) => (await gql(s, REVIEW)).data.review;
const said = async (s, target) => (await review(s)).answers.find((a) => a.target === target) ?? {};
const QUESTION = { id: 'note:q', kind: 'unresolved', title: 'Who owns it?', target: { note: 'q' }, accepts: ['answer', 'comment'], level: 'high' };
const DOC = { ...PLAN, sections: [{ key: 'open', title: 'Open', blocks: [{ block: 'items', items: [QUESTION] }] }, ...PLAN.sections] };
const item = (page, target) => page.locator(`main .doc-item[data-target="${target}"]:not(.doc-occurrence)`).first();
const open = async (page, s) => {
  await page.goto(s.url);
  await expect(page.locator('.pw-pill')).toBeVisible();
};
const panelBox = (mode, target) => async (page) => {
  await item(page, target).locator('.ia-bubble').first().click();
  await page.locator(`.ia-panel .ia-p-acts [data-mode="${mode}"]`).click();
  return page.locator('.ia-panel textarea');
};
const decision = async (page) => {
  await item(page, 'on:doc').locator('.rv-att-pill').first().click();
  await page.locator('.rv-att-pop').getByLabel('Already decided').selectOption('yes');
  return page.getByLabel('The decision, in your words');
};

// Each box: how to get to it, the request that saves it, and what the server has of it.
// `key`: what sends it; or `send`, a button.
const BOXES = {
  'a question': { to: panelBox('ask', 'note:a'), sends: 'Ask', saved: async (s) => (await review(s)).questions.map((q) => q.text) },
  'a comment': { to: panelBox('comment', 'note:a'), sends: 'Answer', saved: async (s) => [(await said(s, 'note:a')).comment] },
  'an answer': { to: async (page) => item(page, 'note:q').locator('[data-rv-answer]'), sends: 'Answer', saved: async (s) => [(await said(s, 'note:q')).answer] },
  'what to do instead': {
    to: async (page) => {
      await item(page, 'note:a').locator('[data-verdict="overrule"]').click();
      return item(page, 'note:a').locator('.rv-field textarea');
    },
    sends: 'Answer',
    saved: async (s) => [(await said(s, 'note:a')).comment],
  },
  'a missing case': {
    start: () => serveKind('plan'),
    to: async (page) => {
      await openAll(page);
      return page.locator('main .doc-item:not(.doc-occurrence) .rv-add-case input').first();
    },
    key: 'Enter',
    sends: 'Answer',
    saved: async (s) => (await review(s)).answers.flatMap((a) => a.missing ?? []),
  },
  'the profile': {
    to: async (page) => {
      const gear = page.locator('.rv-rs-gear');
      if (!await gear.isVisible()) await page.locator('.menu-btn').click();
      await gear.click();
      return page.locator('.rv-rs textarea');
    },
    send: (page) => page.locator('.rv-rs').getByRole('button', { name: /^Save/ }).click(),
    sends: 'SaveProfile',
    saved: async (s) => [(await gql(s, '{ reviewerSettings { profile { text } } }')).data.reviewerSettings.profile.text.trim()],
    profile: '# Ann\n',
  },
};
for (const [name, { start, to, key = 'Control+Enter', send = null, sends, saved, profile }] of Object.entries(BOXES)) {
  test(`${name}: typed on while it is on its way, what was sent is nobody else's change, and the next send goes`, async ({ page }) => {
    const s = start ? await start() : await serve(DOC, { profile });
    await open(page, s);
    const box = await to(page);
    const go = () => (send ? send(page) : box.press(key));
    await box.fill('First');
    let letGo;
    const held = new Promise((r) => { letGo = r; });
    let arrived = 0;
    await page.route('**/graphql', async (route) => {
      if ((route.request().postData() ?? '').includes(`"${sends}"`)) { arrived++; await held; }
      return route.fallback();
    });
    await go();
    await expect.poll(() => arrived).toBe(1);
    await box.press('End');
    await box.pressSequentially(' and more');
    letGo();
    await expect.poll(() => saved(s)).toContain('First');
    await page.waitForTimeout(400);
    await expect(box).toHaveValue('First and more');
    await expect(page.locator('.rv-newer')).toHaveCount(0);
    await go();
    await expect.poll(() => saved(s)).toContain('First and more');
    await expect(page.locator('.rv-newer')).toHaveCount(0);
  });
}

// a recorded decision is never replaced, so this one is not sent twice
test('a decision: typed on while it is on its way, what was typed since is kept, beside the one recorded', async ({ page }) => {
  const s = await serve(DOC);
  await open(page, s);
  const box = await decision(page);
  await box.fill('First');
  let letGo;
  const held = new Promise((r) => { letGo = r; });
  await page.route('**/graphql', async (route) => {
    if ((route.request().postData() ?? '').includes('"SayDecision"')) await held;
    return route.fallback();
  });
  await page.getByRole('button', { name: 'Save as decided' }).click();
  await box.press('End');
  await box.pressSequentially(' and more');
  letGo();
  const pop = page.locator('.rv-att-pop');
  await expect(pop.locator('.rv-att-quote')).toHaveText('First');
  await expect(box).toHaveValue('First and more');
  await expect(pop.locator('.rv-newer')).toHaveCount(0);
  await pop.getByRole('button', { name: 'Discard it' }).click();
  await expect(box).toHaveCount(0);
});

const STORAGE = {
  'refuses to keep anything': () => { Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); },
  'is full': () => { Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; },
  'fills up later': () => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (window.storageFull && k.startsWith('review-draft')) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, k, v);
    };
  },
};
for (const [name, init] of Object.entries(STORAGE)) {
  test(`a browser that ${name}: Retry sends what the box shows, in an answer and in a comment`, async ({ page }) => {
    await page.addInitScript(init);
    const s = await serve(DOC);
    await open(page, s);
    const failing = (route) => ((route.request().postData() ?? '').includes('"Answer"') ? route.abort() : route.fallback());
    const answer = item(page, 'note:q').locator('[data-rv-answer]');
    await answer.fill('First');
    await page.evaluate(() => { window.storageFull = true; });
    await page.route('**/graphql', failing);
    await answer.press('Control+Enter');
    const retry = item(page, 'note:q').locator('.rv-fail button');
    await expect(retry).toBeVisible();
    await answer.fill('First, then the rest');
    await page.unroute('**/graphql', failing);
    await retry.click();
    await expect.poll(async () => (await said(s, 'note:q')).answer).toBe('First, then the rest');
    await expect(retry).toHaveCount(0);

    await page.evaluate(() => { window.storageFull = false; });
    const comment = await panelBox('comment', 'note:a')(page);
    await comment.fill('One');
    await page.evaluate(() => { window.storageFull = true; });
    await page.route('**/graphql', failing);
    await comment.press('Control+Enter');
    await expect(page.locator('.ia-form .ia-status')).toContainText('What you typed is kept');
    await comment.fill('One and two');
    await page.unroute('**/graphql', failing);
    await page.locator('.ia-panel .ia-submit').click();
    await expect.poll(async () => (await said(s, 'note:a')).comment).toBe('One and two');
    page.said.length = 0; // the requests that were made to fail
  });
}

test('text whose item has gone from the page is in the progress panel, to copy or discard', async ({ page }) => {
  const s = await serve(DOC);
  await open(page, s);
  await page.evaluate(() => {
    const at = `${location.pathname}|`;
    sessionStorage.setItem(`review-draft:${at}ia:note:gone|comment`, 'About what went');
    sessionStorage.setItem(`review-draft-about:${at}ia:note:gone|comment`, 'Your comment on An old note');
    sessionStorage.setItem(`review-draft:${at}note:q|answer`, 'Still here');
  });
  await page.reload();
  await expect(item(page, 'note:q').locator('[data-rv-answer]')).toHaveValue('Still here');
  await page.locator('.pw-pill').click();
  const left = page.locator('.pw-drafts');
  await expect(left.locator('summary')).toHaveText('1 unsaved text with no box on the page now');
  await left.locator('summary').click();
  await expect(left).toContainText('Your comment on An old note');
  await expect(left.locator('blockquote')).toHaveText('About what went');
  await left.getByRole('button', { name: 'Discard' }).click();
  await expect(left).toHaveCount(0);
  await page.reload();
  await page.locator('.pw-pill').click();
  await expect(page.locator('.pw-drafts')).toHaveCount(0);
});

test('Retry waits for words where the box needs them', async ({ page }) => {
  const s = await serve(DOC);
  await open(page, s);
  const box = await BOXES['what to do instead'].to(page);
  await box.fill('x');
  const failing = (route) => ((route.request().postData() ?? '').includes('"Answer"') ? route.abort() : route.fallback());
  await page.route('**/graphql', failing);
  await box.press('Control+Enter');
  const retry = item(page, 'note:a').locator('.rv-fail button');
  await expect(retry).toBeEnabled();
  await box.fill('  ');
  await expect(retry).toBeDisabled();
  await box.fill('Use the other one');
  await page.unroute('**/graphql', failing);
  await retry.click();
  await expect.poll(async () => (await said(s, 'note:a')).comment).toBe('Use the other one');
  page.said.length = 0; // the requests that were made to fail
});

test('text whose box goes while it is being typed is in the progress panel at once, also where nothing can be kept', async ({ page }) => {
  await page.addInitScript(STORAGE['is full']);
  const s = await serveNotes(['one: Goes.', 'two: Stays.']);
  await open(page, s);
  await item(page, 'note:one').locator('[data-verdict="overrule"]').click();
  await item(page, 'note:one').locator('.rv-field textarea').fill('Half a reason');
  await page.locator('.pw-pill').click();
  await expect(page.locator('.pw-drafts')).toHaveCount(0);
  await page.keyboard.press('Escape');
  s.write(['two: Stays.']);
  await expect(item(page, 'note:one').locator('.rv-field')).toHaveCount(0); // the item stays until the page is updated
  await page.locator('.pw-pill').click();
  await page.locator('.pw-drafts summary').click();
  await expect(page.locator('.pw-drafts blockquote')).toHaveText('Half a reason');
});

test('the detail view chosen in one tab leaves the others as they are, and is there for the next load', async ({ page, context }) => {
  const s = await serve(DOC);
  await open(page, s);
  const other = await context.newPage();
  await other.goto(s.url);
  await expect(other.locator('.pw-pill')).toBeVisible();
  const chosen = (p) => p.evaluate(() => document.querySelector('.view-ctl [aria-checked="true"]').dataset.view);
  expect(await chosen(page)).toBe('default');
  await other.evaluate(() => document.querySelector('.view-ctl [data-view="all"]').click());
  await expect.poll(() => chosen(other)).toBe('all');
  await page.waitForTimeout(300);
  expect(await chosen(page)).toBe('default');
  // drawn again for something else, it still is
  await page.locator('.pw-pill').click();
  await page.locator('.pw-filter').click();
  expect(await chosen(page)).toBe('default');
  await other.close();
  await page.reload();
  await expect(page.locator('.pw-pill')).toBeVisible();
  expect(await chosen(page)).toBe('all');
});

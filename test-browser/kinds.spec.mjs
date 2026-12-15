// Every kind of page (a plan; a library, service, script and skill contract)
// in a real browser, wide and narrow: React takes it over without a word in
// light and dark, every control on it saves, what is typed survives other
// saves and a lost connection, links and Back reach into closed folds, and
// previews and copies are the items drawn again, with no element id twice.
import { renderDoc } from '../src/review-doc.mjs';
import { devBundle, expect, test } from './page.mjs';
import { KINDS, gql, kind as fixture, serveKind } from './serve.mjs';

const ANSWER = 'mutation($input: AnswerInput!) { answer(input: $input) { target } }';
const REVIEW = '{ review { answers { target verdict answer comment missing cases } questions { target text } } }';
const review = async (s) => (await gql(s, REVIEW)).data.review;
const said = async (s, target) => (await review(s)).answers.find((a) => a.target === target) ?? {};
const own = (page, target) => page.locator(`main [data-target="${target}"]:not(.doc-occurrence)`).first();
const controls = (page, target) => page.locator(`main .rv[data-rv="${target}"]`).first();

// every fold and every item folded to its head open, those inside copies too as they are drawn
async function openAll(page) {
  for (let left = 1, i = 0; left && i < 10; i++) {
    left = await page.evaluate(async () => {
      const closed = [...document.querySelectorAll('main details:not([open])')];
      for (const d of closed) d.open = true;
      for (const b of document.querySelectorAll('main .doc-show')) if (b.getClientRects().length) b.click();
      await new Promise((r) => { setTimeout(r, 50); });
      return document.querySelectorAll('main details:not([open])').length;
    });
  }
}
const repeated = (page) => page.evaluate(() => {
  const ids = [...document.querySelectorAll('[id]')].map((n) => n.id);
  return ids.filter((id, i) => ids.indexOf(id) !== i);
});
// the page as React has it: the review is in and drawn
async function open(page, s, hash = '') {
  await page.goto(s.url + hash);
  await expect(page.locator('.pw-pill')).toBeVisible();
  await expect(page.locator('main .ia-bubble').first()).toBeAttached();
}
// the first target of the page whose controls have `selector`
const firstWith = (page, selector, not = []) => page.evaluate(([sel, skip]) => [...document.querySelectorAll('main .rv[data-rv]')].filter((n) => n.querySelector(sel) && !skip.includes(n.dataset.rv)).map((n) => n.dataset.rv)[0] ?? null, [selector, not]);

async function openPanel(page, target, mode) {
  const bubble = own(page, target).locator('.ia-bubble').first();
  await bubble.scrollIntoViewIfNeeded();
  await bubble.click();
  const panel = page.locator('.ia-panel');
  await expect(panel).toBeVisible();
  await panel.locator(`.ia-p-acts [data-mode="${mode}"]`).click();
  return panel;
}
const closePanel = (page) => page.locator('.ia-panel .ia-close').click();

for (const kind of KINDS) {
  test.describe(`${kind} page`, () => {
    for (const colorScheme of ['light', 'dark']) {
      test(`${colorScheme}: the server's HTML is what React draws; with every fold open and a preview up, no id twice`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        const s = await serveKind(kind);
        await open(page, s);
        expect(await repeated(page)).toEqual([]);
        await openAll(page);
        const ref = page.locator('main a.ref[href^="#"]:visible').first();
        await ref.focus();
        await expect(page.locator('[data-preview]')).toBeVisible();
        expect(await repeated(page)).toEqual([]);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(wide, 'nothing sticks out sideways').toBeLessThanOrEqual(0);
      });
    }

    test('every control saves, and a reload shows it', async ({ page }) => {
      const s = await serveKind(kind);
      await open(page, s);
      await openAll(page);
      const used = [];

      const accept = await firstWith(page, '[data-verdict="accept"]:not([disabled])', ['at:findings']);
      if (accept) {
        used.push('accept');
        await controls(page, accept).locator('[data-verdict="accept"]').click();
        await expect(controls(page, accept).locator('[data-verdict="accept"]')).toHaveAttribute('aria-pressed', 'true');
        await expect.poll(async () => (await said(s, accept)).verdict).toBe('accept');
      }
      const overrule = await page.evaluate((skip) => [...document.querySelectorAll('main .rv-note')].filter((n) => n.querySelector('[data-verdict="overrule"]')).map((n) => n.dataset.rv).find((t) => t !== skip) ?? null, accept);
      if (overrule) {
        used.push('overrule');
        const box = controls(page, overrule);
        await box.locator('[data-verdict="overrule"]').click();
        await box.locator('.rv-overrule textarea').fill('Do it the other way.');
        await box.locator('.rv-overrule .rv-field .rv-btn').click();
        await expect.poll(() => said(s, overrule)).toMatchObject({ verdict: 'overrule', comment: 'Do it the other way.' });
        await expect(box.locator('.rv-overrule')).toHaveCount(0);
      }
      const answer = await firstWith(page, '[data-rv-answer]');
      if (answer) {
        used.push('answer');
        const box = controls(page, answer);
        await box.locator('[data-rv-answer]').fill('Clara does.');
        await box.locator('.rv-btn').click();
        await expect.poll(async () => (await said(s, answer)).answer).toBe('Clara does.');
      }
      const finding = await page.evaluate(() => document.querySelector('main .rv-finding')?.dataset.rv ?? null);
      if (finding) {
        used.push('dismiss', 'approve');
        await controls(page, finding).locator('[data-verdict="overrule"]').click();
        await expect.poll(async () => (await said(s, finding)).verdict).toBe('overrule');
        await page.locator('main .rv-approve [data-verdict="accept"]').first().click();
        await expect.poll(async () => (await said(s, 'at:findings')).verdict).toBe('accept');
      }
      const cases = await firstWith(page, '[data-rv-cases]');
      if (cases) {
        used.push('cases', 'missing');
        const box = controls(page, cases);
        await box.locator('[data-rv-cases]').check();
        await expect.poll(async () => (await said(s, cases)).cases).toBe('reviewed');
        await box.locator('.rv-add-case input').fill('An empty list');
        await box.locator('.rv-add-case .rv-btn').click();
        await expect.poll(async () => (await said(s, cases)).missing).toEqual(['An empty list']);
        await expect(box.locator('[data-rv-missing] li')).toHaveCount(1);
        await box.locator('[data-rv-missing] .rv-btn').click();
        await expect.poll(async () => (await said(s, cases)).missing ?? []).toEqual([]);
      }

      const part = await page.evaluate(() => document.querySelector('main article[data-target^="on:"]:not(.doc-occurrence)').dataset.target);
      let panel = await openPanel(page, part, 'comment');
      await panel.locator('textarea').fill('Say more here.');
      await panel.getByRole('button', { name: 'Save', exact: false }).first().click();
      await expect(panel.locator('.th-comment')).toContainText('Say more here.');
      await expect.poll(async () => (await said(s, part)).comment).toBe('Say more here.');
      await panel.locator('.ia-p-acts [data-mode="ask"]').click();
      await panel.locator('textarea').fill('Why this one?');
      await panel.getByRole('button', { name: 'Send', exact: false }).first().click();
      await expect(panel.locator('.th-question')).toContainText('Why this one?');
      await expect.poll(async () => (await review(s)).questions.map((q) => [q.target, q.text])).toEqual([[part, 'Why this one?']]);
      await closePanel(page);
      await expect(own(page, part).locator('.ia-bubble').first()).toHaveClass(/ia-has/);

      await page.reload();
      await expect(page.locator('.pw-pill')).toBeVisible();
      await openAll(page);
      if (accept) await expect(controls(page, accept).locator('[data-verdict="accept"]')).toHaveAttribute('aria-pressed', 'true');
      if (overrule) await expect(controls(page, overrule).locator('[data-verdict="overrule"]')).toHaveAttribute('aria-pressed', 'true');
      if (answer) await expect(controls(page, answer).locator('[data-rv-answer]')).toHaveValue('Clara does.');
      if (finding) await expect(controls(page, finding).locator('[data-rv-state]')).toHaveText('Dismissed');
      if (cases) await expect(controls(page, cases).locator('[data-rv-cases]')).toBeChecked();
      await expect(own(page, part).locator('.ia-bubble').first()).toHaveClass(/ia-has/);
      expect(used, 'the controls this kind of page has').toEqual(kind === 'plan' ? ['accept', 'overrule', 'answer', 'cases', 'missing'] : expect.arrayContaining(['accept', 'dismiss', 'approve']));
    });

    test('what is typed stays through another save and a lost connection', async ({ page }) => {
      const s = await serveKind(kind);
      await open(page, s);
      await openAll(page);
      const note = await page.evaluate(() => [...document.querySelectorAll('main .rv-note')].find((n) => n.querySelector('[data-verdict="overrule"]')).dataset.rv);
      await controls(page, note).locator('[data-verdict="overrule"]').click();
      const typed = controls(page, note).locator('.rv-overrule textarea');
      await typed.fill('Half a thought');
      const [part, other] = await page.evaluate(() => [...document.querySelectorAll('main article[data-target^="on:"]:not(.doc-occurrence)')].slice(0, 2).map((n) => n.dataset.target));
      const panel = await openPanel(page, part, 'comment');
      await panel.locator('textarea').fill('Half a comment');
      const elsewhere = async (comment) => {
        await gql(s, ANSWER, { input: { target: other, comment } });
        await expect(own(page, other).locator('.ia-bubble').first()).toHaveClass(/ia-has/);
      };
      await elsewhere('One.');
      await expect(typed).toHaveValue('Half a thought');
      await expect(panel.locator('textarea')).toHaveValue('Half a comment');

      await s.stop();
      await expect(page.locator('.rv-conn')).toBeVisible();
      await s.start();
      await gql(s, ANSWER, { input: { target: other } }); // its comment goes, perhaps before the page hears again
      await expect(own(page, other).locator('.ia-bubble').first()).not.toHaveClass(/ia-has/, { timeout: 15000 });
      await expect(typed).toHaveValue('Half a thought');
      await expect(panel.locator('textarea')).toHaveValue('Half a comment');
      await typed.press('Control+Enter'); // on a phone the panel covers the button
      await expect.poll(async () => (await said(s, note)).comment).toBe('Half a thought');
      // the browser itself says what it couldn't load meanwhile
      page.said.splice(0, page.said.length, ...page.said.filter((t) => !/net::ERR_/.test(t)));
    });

    test('an address, a contents entry, Back and Forward reach into closed folds', async ({ page }) => {
      const s = await serveKind(kind);
      await open(page, s);
      // two items far apart, the second inside a closed fold
      await page.evaluate(() => { for (const d of document.querySelectorAll('main details')) d.open = false; });
      const folded = await page.evaluate(() => [...document.querySelectorAll('main .doc-item[id]')].filter((n) => n.parentElement.closest('details')).at(-1)?.id ?? null);
      const onShow = (id) => page.evaluate((x) => { const r = document.getElementById(x).getBoundingClientRect(); return r.height > 0 && r.top < innerHeight && r.bottom > 0; }, id);
      const target = folded ?? await page.evaluate(() => [...document.querySelectorAll('main .doc-item[id]')].at(-1).id);

      await page.goto('about:blank');
      await open(page, s, `#${encodeURIComponent(target)}`);
      await expect.poll(() => onShow(target), { message: 'the address opens the folds around what it names' }).toBe(true);

      const section = await page.evaluate(() => document.querySelector('main .doc-section').id);
      const menu = page.locator('.menu-btn');
      if (await menu.isVisible()) await menu.click();
      await page.locator(`.toc-nav a[href="#${section}"]:visible`).first().click();
      await expect(page).toHaveURL(new RegExp(`#${section}$`));
      await expect.poll(() => onShow(section)).toBe(true);
      await page.goBack();
      await expect.poll(() => onShow(target), { message: 'Back returns to where the reader was' }).toBe(true);
      await page.goForward();
      await expect(page).toHaveURL(new RegExp(`#${section}$`));
      await expect.poll(() => onShow(section)).toBe(true);
    });

    test('a preview and a copy are the item drawn again: their controls work, and say the same', async ({ page }) => {
      const s = await serveKind(kind);
      await open(page, s);
      await openAll(page);
      const href = await page.evaluate(() => [...document.querySelectorAll('main a.ref[href^="#"]')].map((a) => a.getAttribute('href')).find((h) => document.getElementById(decodeURIComponent(h.slice(1)))?.matches('article[data-target^="on:"]')) ?? null);
      expect(href).not.toBeNull();
      const target = await page.evaluate((h) => document.getElementById(decodeURIComponent(h.slice(1))).dataset.target, href);
      await page.locator(`main a.ref[href="${href}"]:visible`).first().focus();
      const pop = page.locator('[data-preview]');
      await expect(pop).toBeVisible();
      await pop.locator('.ia-bubble').first().click();
      const panel = page.locator('.ia-panel');
      await panel.locator('.ia-p-acts [data-mode="comment"]').click();
      await panel.locator('textarea').fill('From the preview.');
      await panel.getByRole('button', { name: 'Save', exact: false }).first().click();
      await expect.poll(async () => (await said(s, target)).comment).toBe('From the preview.');
      await closePanel(page);
      const bubbles = page.locator(`main [data-target="${target}"] > .doc-head .ia-bubble`);
      const n = await bubbles.count();
      for (let i = 0; i < n; i++) await expect(bubbles.nth(i)).toHaveClass(/ia-has/);
      if (kind === 'plan') expect(await page.locator('main .doc-occurrence [data-filled]').count(), 'copies drawn as they opened').toBeGreaterThan(0);
      expect(await repeated(page)).toEqual([]);
    });
  });
}

test('a static copy, with no server: the folds, previews and copies work from the data in it', async ({ page }) => {
  const html = renderDoc(fixture('plan').doc, { bundle: await devBundle() });
  await page.route('http://static.test/', (route) => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto('http://static.test/');
  await expect(page.locator('[data-preview]')).toBeAttached();
  await openAll(page);
  expect(await page.locator('main .doc-occurrence [data-filled]').count()).toBeGreaterThan(0);
  await page.locator('main a.ref[href^="#"]:visible').first().focus();
  await expect(page.locator('[data-preview]')).toBeVisible();
  await expect(page.locator('.ia-bubble, .rv, .pw')).toHaveCount(0);
  expect(await repeated(page)).toEqual([]);
});

test('saving one answer draws again only what it changed', async ({ page }) => {
  const s = await serveKind('plan');
  await open(page, s);
  await openAll(page);
  const note = await firstWith(page, '[data-verdict="accept"]');
  await page.evaluate(() => {
    window.touched = new Set();
    new MutationObserver((list) => { for (const m of list) window.touched.add(m.target); }).observe(document.querySelector('main'), { childList: true, subtree: true, attributes: true, characterData: true });
  });
  await controls(page, note).locator('[data-verdict="accept"]').click();
  await expect(controls(page, note).locator('[data-verdict="accept"]')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(500); // the save's own event comes back
  const elsewhere = await page.evaluate((t) => [...window.touched].filter((n) => !(n.nodeType === 1 ? n : n.parentElement).closest(`[data-target="${t}"]`)).length, note);
  expect(elsewhere).toBeLessThan(40); // the cards and lists that hold it
});

test('All leaves closed only the folds no view opens, in copies too', async ({ page }) => {
  const s = await serveKind('plan');
  await open(page, s);
  const menu = page.locator('.menu-btn');
  if (await menu.isVisible()) await menu.click();
  await page.locator('.view-ctl [data-view="all"]:visible').click();
  // drawn after the view was set: the folds inside copies
  await expect.poll(() => page.locator('main .doc-occurrence details:is(.doc-level-fold, .doc-marker)').count()).toBeGreaterThan(0);
  const closed = () => page.evaluate(() => [...document.querySelectorAll('main details:not([open])')].map((d) => d.className));
  await expect.poll(async () => (await closed()).filter((c) => !/doc-cases|rv-more|legend-key|doc-code/.test(c))).toEqual([]);
});

test('Retry saves what is in the box now, and "Saved" is never said of anything else', async ({ page }) => {
  const s = await serveKind('plan');
  await open(page, s);
  await openAll(page);
  const note = await firstWith(page, '[data-rv-answer]');
  const at = controls(page, note);
  const box = at.locator('[data-rv-answer]');
  const status = at.locator('.rv-status');
  const isSave = (r) => /mutation Answer/.test(r.postData() ?? '');
  let held = null;
  let mode = 'fail';
  await page.route('**/graphql', async (route) => {
    if (!isSave(route.request()) || mode === 'pass') return route.fallback();
    if (mode === 'fail') return route.abort();
    await new Promise((r) => { held = r; });
    return route.fallback();
  });
  await box.fill('First');
  await box.press('Control+Enter');
  const retry = at.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeVisible();
  await box.fill('Second');
  mode = 'pass';
  await retry.click();
  await expect(status).toHaveText('Saved');
  await expect(box).toHaveValue('Second');
  expect((await said(s, note)).answer).toBe('Second');
  await expect(retry).toHaveCount(0);
  // typed on while a save is on its way
  mode = 'hold';
  await box.fill('Third');
  await box.press('Control+Enter');
  await expect.poll(() => Boolean(held)).toBe(true);
  await box.fill('Third and more');
  held();
  await expect.poll(async () => (await said(s, note)).answer).toBe('Third');
  await page.waitForTimeout(300);
  await expect(status).toHaveText('');
  await expect(box).toHaveValue('Third and more');
  page.said.splice(0, page.said.length, ...page.said.filter((t) => !/net::ERR_/.test(t)));
});

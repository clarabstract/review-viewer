// What floats over the page, in a real browser: what closes it, where focus
// goes, what Tab reaches, and the page staying where it is.
import { expect, test } from './page.mjs';
import { PLAN, serve, serveChanged, serveKind } from './serve.mjs';

const phone = (info) => info.project.name === 'phone';
const ready = (page) => expect(page.locator('.pw-pill')).toBeVisible();
const y = (page) => page.evaluate(() => Math.round(window.scrollY));
const item = (page, target) => page.locator(`main .doc-item[data-target="${target}"]:not(.doc-occurrence)`).first();
const inside = (page, selector) => page.evaluate((s) => Boolean(document.activeElement?.closest(s)), selector);
const LONG = { ...PLAN, sections: [...PLAN.sections, { key: 'more', title: 'More', blocks: [{ block: 'prose', text: 'It ends with {note:a}.' }, { block: 'items', items: Array.from({ length: 12 }, (_, i) => ({ id: `x${i}`, kind: 'part', title: `x${i}`, dom: `x${i}`, body: 'A line of text.\n\nAnd one more.', target: { on: `x${i}` } })) }] }] };
// Tab and Shift+Tab, often enough to go around: focus is in `selector` each time
async function staysIn(page, selector, times = 12) {
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < times; i++) {
      await page.keyboard.press(key);
      await expect.poll(() => inside(page, selector), { message: `${key} ${i + 1}` }).toBe(true);
    }
  }
}

test('the diagram viewer: Tab stays in it, Escape closes it alone, and focus is back on the diagram', async ({ page }, info) => {
  test.skip(!phone(info), 'for a narrow screen');
  const s = await serveKind('plan');
  await page.goto(s.url);
  await ready(page);
  const diagram = page.locator('.diagram').first();
  const viewer = page.getByRole('dialog', { name: /./ }).and(page.locator('.rv-viewer'));
  await diagram.scrollIntoViewIfNeeded();
  const from = await y(page);
  await diagram.tap();
  await expect(viewer.getByRole('button', { name: 'Close' })).toBeFocused();
  await staysIn(page, '.rv-viewer', 30);
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(diagram).toBeFocused();
  expect(await y(page)).toBe(from);
});

test('the diagram viewer: Back closes it and leaves the reader where they were; Forward opens it again', async ({ page }, info) => {
  test.skip(!phone(info), 'for a narrow screen');
  const s = await serveKind('plan');
  await page.goto(s.url);
  await ready(page);
  const diagram = page.locator('.diagram').first();
  const viewer = page.locator('.rv-viewer');
  await diagram.scrollIntoViewIfNeeded();
  const [from, url] = [await y(page), page.url()];
  await diagram.tap();
  await expect(viewer).toBeVisible();
  await page.goBack();
  await expect(viewer).toHaveCount(0);
  expect(page.url()).toBe(url);
  await expect.poll(() => y(page)).toBe(from);
  await expect(diagram).toBeFocused();
  await page.goForward();
  await expect(viewer.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.goBack();
  await expect(viewer).toHaveCount(0);
  // closed by its button, Back is not left with the viewer's step
  await diagram.tap();
  await viewer.getByRole('button', { name: 'Close' }).tap();
  await expect(viewer).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.history.state?.usr?.viewer ?? null)).toBe(null);
  // opened again, then a reload: the page, without it
  await diagram.tap();
  await expect(viewer).toBeVisible();
  await page.reload();
  await ready(page);
  await expect(viewer).toHaveCount(0);
  await expect.poll(() => y(page)).toBe(from);
});

test('the phone menu: focus and Tab stay in it, Escape gives focus back, and an entry goes to its section', async ({ page }, info) => {
  test.skip(!phone(info), 'for a narrow screen');
  const s = await serve(LONG);
  await page.goto(s.url);
  await ready(page);
  await page.evaluate(() => window.scrollTo(0, 400));
  const from = await y(page);
  const button = page.getByRole('button', { name: 'Menu', exact: true });
  const dialog = page.locator('dialog.menu-dialog');
  await button.tap();
  await expect(dialog).toBeVisible();
  await expect(page.locator('.menu-close')).toBeFocused();
  await page.mouse.wheel(0, 2000);
  expect(await y(page), 'the page behind is still').toBe(from);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
  expect(await y(page)).toBe(from);
  await button.tap();
  await dialog.locator('a[href="#section-more"]').first().tap();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#section-more$/);
  await expect(page.locator('#section-more')).toBeInViewport();
  await page.goBack();
  await expect.poll(() => y(page)).toBe(from);
});

test('the phone menu: Back closes it', async ({ page }, info) => {
  test.skip(!phone(info), 'for a narrow screen');
  const s = await serve(LONG);
  await page.goto(`${s.url}#section-notes`);
  await ready(page);
  await page.locator('#section-more a.ref').first().evaluate((a) => a.click());
  await expect(page).toHaveURL(/#choice-note-a$/);
  await page.getByRole('button', { name: 'Menu', exact: true }).tap();
  await expect(page.locator('dialog.menu-dialog')).toBeVisible();
  await page.goBack();
  await expect(page.locator('dialog.menu-dialog')).toBeHidden();
});

test('the panel: Tab stays in it, Escape gives focus back to its bubble, the draft is kept and the page has not moved', async ({ page }) => {
  const s = await serve(LONG);
  await page.goto(s.url);
  await ready(page);
  const bubble = item(page, 'on:x5').locator('.ia-bubble').first();
  await bubble.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const from = await y(page);
  await bubble.click();
  const panel = page.locator('.ia-panel');
  await panel.locator('.ia-p-acts [data-mode="comment"]').click();
  await panel.locator('textarea').fill('Half a comment');
  await staysIn(page, '.ia-panel');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(bubble).toBeFocused();
  expect(await y(page)).toBe(from);
  await bubble.click();
  await panel.locator('.ia-p-acts [data-mode="comment"]').click();
  await expect(panel.locator('textarea')).toHaveValue('Half a comment');
});

test('the panel: a press elsewhere closes it while reading and not while writing; another bubble moves it', async ({ page }) => {
  const s = await serve(LONG);
  await page.goto(s.url);
  await ready(page);
  const panel = page.locator('.ia-panel');
  const bubble = (k) => item(page, k).locator('.ia-bubble').first();
  await item(page, 'on:x5').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await bubble('on:x5').click();
  await expect(panel).toBeVisible();
  await page.locator('.doc-title-row h1, .menu-where').first().dispatchEvent('pointerdown', { bubbles: true });
  await expect(panel).toBeHidden();
  await bubble('on:x5').click();
  await expect(panel).toContainText('x5');
  await bubble('on:x7').dispatchEvent('pointerdown', { bubbles: true });
  await bubble('on:x7').dispatchEvent('click', { bubbles: true });
  await expect(panel).toContainText('x7');
  await panel.locator('.ia-p-acts [data-mode="comment"]').click();
  await page.locator('#section-more h2').first().dispatchEvent('pointerdown', { bubbles: true });
  await page.waitForTimeout(100);
  await expect(panel).toBeVisible();
});

test('the progress panel: Escape closes the menu in it, then it, with focus back each time; a press elsewhere closes it', async ({ page }) => {
  const s = await serve(LONG, { answers: [{ note: 'a', verdict: 'accept' }] });
  await page.goto(s.url);
  await ready(page);
  await page.evaluate(() => window.scrollTo(0, 300));
  const from = await y(page);
  const pill = page.locator('.pw-pill');
  const panel = page.locator('.pw-panel');
  await pill.click();
  await expect(panel).toBeVisible();
  const more = panel.locator('.pw-more');
  if (await more.isVisible()) {
    await more.click();
    await expect(panel.locator('.pw-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel.locator('.pw-menu')).toBeHidden();
    await expect(more).toBeFocused();
    await expect(panel).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(pill).toBeFocused();
  await pill.click();
  await page.locator('main h2').first().dispatchEvent('pointerdown', { bubbles: true });
  await expect(panel).toBeHidden();
  expect(await y(page)).toBe(from);
});

test('Escape closes one thing at a time: the rating, the thread panel, the progress panel', async ({ page }, info) => {
  test.skip(phone(info), 'the progress panel covers the rest there');
  const s = await serve(LONG);
  await page.goto(s.url);
  await ready(page);
  await item(page, 'on:doc').locator('.ia-bubble').first().click();
  const panel = page.locator('.ia-panel');
  await panel.locator('.ia-p-acts [data-mode="comment"]').click();
  await page.locator('.pw-pill').click();
  const progress = page.locator('.pw-panel');
  await expect(progress).toBeVisible();
  const why = page.locator('.rv-att-pop');
  const pill = item(page, 'on:doc').locator('.rv-att-pill').first();
  await pill.evaluate((el) => el.click()); // no press, which would close the progress panel
  await expect(why).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(why).toHaveCount(0);
  await expect(progress).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(progress).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(progress).toBeHidden();
});

test('Reviewer settings: the page behind is out of reach, and Escape gives focus back and leaves the progress panel', async ({ page }) => {
  const s = await serve(LONG);
  await page.goto(s.url);
  await ready(page);
  await page.locator('.pw-pill').click();
  const gear = page.locator('.rv-rs-gear');
  await gear.evaluate((el) => { el.focus(); el.click(); });
  const dialog = page.locator('dialog.rv-rs');
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  const { width } = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  await page.mouse.click(box.x + 8, box.y + 8);
  await expect(page.locator('.pw-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(gear).toBeFocused();
  await expect(page.locator('.pw-panel')).toBeVisible();
});

test('a preview: ArrowDown goes into it, Escape gives focus back to the link', async ({ page }) => {
  const s = await serve(LONG);
  await page.goto(s.url);
  await ready(page);
  const link = page.locator('#section-more a.ref').first();
  const preview = page.locator('[data-preview]');
  await link.scrollIntoViewIfNeeded();
  await page.keyboard.press('Tab'); // focus from the keyboard previews
  await link.focus();
  await expect(preview).toBeVisible();
  await page.keyboard.press('ArrowDown');
  expect(await inside(page, '[data-preview]')).toBe(true);
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();
  await expect(link).toBeFocused();
});

test('the bars at the top push the page down, and give the room back', async ({ page }) => {
  const s = await serve(LONG);
  await page.goto(s.url);
  await ready(page);
  const h1 = page.locator('h1').first();
  const top = async () => Math.round((await h1.boundingBox()).y);
  const before = await top();
  await s.stop();
  const bar = page.locator('.rv-conn');
  await expect(bar).toBeVisible();
  const { height } = await page.locator('.rv-bars').boundingBox();
  expect(height).toBeGreaterThan(10);
  await expect.poll(async () => Math.abs(await top() - before - height)).toBeLessThan(2);
  await s.start();
  await expect(bar).toBeHidden({ timeout: 20_000 });
  await expect.poll(top).toBe(before);
  page.said.length = 0; // the lost connection's own
});

// Chrome without a phone has no on-screen keyboard: a stand-in for the visual viewport shrinks as one opens
test('on a phone, the progress pill steps aside for the keyboard while a box in the page is typed in, and not for one in a panel', async ({ page }, info) => {
  test.skip(!phone(info), 'no on-screen keyboard');
  await page.addInitScript(() => {
    const view = Object.assign(new EventTarget(), { height: 844, width: 390, offsetTop: 0, offsetLeft: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: view });
    window.keyboard = (height) => { view.height = 844 - height; view.dispatchEvent(new Event('resize')); };
  });
  const s = await serve({ ...PLAN, sections: [{ key: 'open', title: 'Open', blocks: [{ block: 'items', items: [{ id: 'note:q', kind: 'unresolved', title: 'Who owns it?', target: { note: 'q' }, accepts: ['answer', 'comment'], level: 'high' }] }] }] });
  await page.goto(s.url);
  await ready(page);
  const away = page.locator('.pw.pw-away');
  const box = page.locator('main [data-rv-answer]').first();
  await box.focus();
  await expect(away).toHaveCount(0);
  await page.evaluate(() => window.keyboard(300));
  await expect(away).toHaveCount(1);
  await page.evaluate(() => window.keyboard(0));
  await expect(away).toHaveCount(0);
  await item(page, 'note:q').locator('.ia-bubble').first().click();
  const panel = page.locator('.ia-panel');
  await panel.locator('.ia-p-acts [data-mode="comment"]').click();
  await page.evaluate(() => window.keyboard(300));
  await expect.poll(async () => { const b = await panel.boundingBox(); return b.y + b.height; }).toBeLessThanOrEqual(544);
  await expect(away).toHaveCount(0);
});

test('the panel closed with its ×, then opened again: the next press elsewhere closes it', async ({ page }) => {
  const s = await serve(LONG);
  await page.goto(s.url);
  await ready(page);
  const panel = page.locator('.ia-panel');
  const bubble = item(page, 'on:x5').locator('.ia-bubble').first();
  await bubble.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await bubble.click();
  await panel.locator('.ia-close').click();
  await expect(panel).toBeHidden();
  await bubble.click();
  await expect(panel).toBeVisible();
  await page.mouse.click(3, 120);
  await expect(panel).toBeHidden();
});

test('a bubble pressed with the progress panel open closes that, and one Escape closes the thread', async ({ page }) => {
  const s = await serve(LONG);
  await page.goto(s.url);
  await ready(page);
  const bubble = item(page, 'on:x5').locator('.ia-bubble').first();
  await bubble.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.locator('.pw-pill').click();
  await expect(page.locator('.pw-panel')).toBeVisible();
  // on a phone the progress panel may be over it
  await bubble.dispatchEvent('pointerdown', { bubbles: true });
  await bubble.dispatchEvent('click', { bubbles: true });
  await expect(page.locator('.ia-panel')).toBeVisible();
  await expect(page.locator('.pw-panel')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ia-panel')).toBeHidden();
});

test('a press on plain text leaves focus where a key outlines nothing; a jump still puts it on the item, until it goes', async ({ page }) => {
  const s = await serve(LONG);
  await page.goto(s.url);
  await ready(page);
  const focused = () => page.evaluate(() => document.activeElement?.closest('main, .top') !== null);
  const text = item(page, 'on:x5').locator('p').first();
  await text.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  for (const at of [text, page.locator('#section-more h2').first(), page.locator('.summary p').first()]) {
    await at.click({ position: { x: 3, y: 3 } });
    await page.keyboard.press('Shift');
    expect(await focused()).toBe(false);
  }
  await page.locator('.pw-pill').click();
  await page.locator('.pw-panel .pw-item', { hasText: 'Choice a' }).first().click();
  const landed = item(page, 'note:a');
  await expect(landed).toBeFocused();
  await landed.evaluate((el) => el.blur());
  await expect(landed).not.toHaveAttribute('tabindex');
});

test('the diagram viewer: after a reload with it open, the first Back goes back', async ({ page }, info) => {
  test.skip(!phone(info), 'for a narrow screen');
  const s = await serveKind('plan');
  await page.goto(s.url);
  await ready(page);
  await page.locator('main a.ref[href^="#component-"]').first().evaluate((a) => a.click());
  await expect(page).toHaveURL(/#component-/);
  const url = page.url();
  await page.locator('.diagram').first().tap();
  await expect(page.locator('.rv-viewer')).toBeVisible();
  await page.reload();
  await ready(page);
  await expect.poll(() => page.evaluate(() => Boolean(window.history.state?.usr?.viewer))).toBe(false);
  expect(page.url()).toBe(url);
  await page.goBack();
  await expect(page).not.toHaveURL(/#/);
});

test('the diagram viewer: a bar at the top leaves its buttons in view', async ({ page }, info) => {
  test.skip(!phone(info), 'for a narrow screen');
  const s = await serveKind('plan');
  await page.goto(s.url);
  await ready(page);
  await page.locator('.diagram').first().tap();
  await s.stop();
  await expect(page.locator('.rv-conn')).toBeVisible();
  await page.locator('.rv-viewer').getByRole('button', { name: 'Close' }).tap({ timeout: 3000 });
  await expect(page.locator('.rv-viewer')).toHaveCount(0);
  page.said.length = 0; // the lost connection's own
});

test('Escape with a change box open closes the panel over the page first, then the box', async ({ page }) => {
  const doc = (text) => ({ title: 'changed', summary: 'Something changed.', sections: [{ key: 'parts', title: 'Parts', blocks: [{ block: 'items', items: [{ id: 'one', kind: 'part', title: 'one', body: text, target: { on: 'one' } }] }] }] });
  const s = await serveChanged(doc('What it was.'), doc('What it is now.'));
  await page.goto(`${s.url}?changes=git:HEAD`);
  await ready(page);
  const one = item(page, 'on:one');
  await one.locator('.chg-tag').first().click();
  await expect(one.locator('.chg-box')).toBeVisible();
  await one.locator('.ia-bubble').first().click();
  await expect(page.locator('.ia-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ia-panel')).toBeHidden();
  await expect(one.locator('.chg-box')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(one.locator('.chg-box')).toBeHidden();
  await expect(one.locator('.chg-tag').first()).toBeFocused();
});

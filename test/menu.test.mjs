// The phone menu of a ReviewDoc page (src/ui/Menu.jsx, in the browser
// bundle), in jsdom: narrow, the contents move into the panel the menu
// button opens, and stay live there; wide, they stay put. A page whose own
// menu script (MENU_SCRIPT) has the bar gets no second menu.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { MENU_BAR, MENU_DIALOG, MENU_SCRIPT } from '../src/menu.mjs';
import { renderDoc } from '../src/review-doc.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';

const windows = [];
after(() => { for (const w of windows) w.close(); });

const doc = {
  title: 'Widgets',
  sections: [
    { key: 'choices', title: 'Choices', blocks: [{ block: 'items', items: [{ id: 'c:limit', kind: 'provisional', title: 'LIMIT', level: 'high', target: { note: 'LIMIT' } }] }] },
    { key: 'exports', title: 'Exports', blocks: [{ block: 'items', items: [{ id: 'make', kind: 'export', title: 'make', level: 'low', target: { on: 'make' } }] }] },
  ],
};

// jsdom has no dialogs and no media queries: `wide` says which side of 61em the window is
function browser(w, wide, reopen) {
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  w.HTMLDialogElement.prototype.close = function () {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new w.Event('close'));
  };
  Object.defineProperty(w.HTMLDialogElement.prototype, 'open', { configurable: true, get() { return this.hasAttribute('open'); } });
  w.matchMedia = () => ({ matches: wide, addEventListener() {} });
  if (reopen) w.sessionStorage.setItem('review-menu-reopen:/:Widgets', String(Date.now()));
}

async function open(html, { wide = false, reopen = false } = {}) {
  const page = loadPage(html, { before: (w) => browser(w, wide, reopen) });
  windows.push(page.w);
  await waitFor(() => page.d.readyState === 'complete', { message: 'the page never finished loading' });
  await settle(0); // what is drawn when it has
  const { d } = page;
  return { ...page, btn: () => d.querySelector('.menu-btn'), dialog: () => d.querySelector('dialog.menu-dialog'), nav: () => d.querySelector('nav.toc-nav') };
}

test('narrow: the button opens the contents as a panel and close puts it away; a contents entry closes it too', async () => {
  const p = await open(renderDoc(doc));
  assert.deepEqual(p.errors, []);
  const root = p.d.documentElement;
  assert.ok(root.classList.contains('menu-on'));
  assert.equal(p.d.querySelectorAll('.menu-btn').length, 1);
  assert.equal(p.d.querySelectorAll('dialog.menu-dialog').length, 1);
  const btn = p.btn();
  assert.equal(btn.getAttribute('aria-label'), 'Menu');
  assert.equal(btn.getAttribute('aria-haspopup'), 'dialog');
  assert.equal(btn.getAttribute('aria-expanded'), 'false');
  assert.equal(p.dialog().getAttribute('aria-label'), 'Menu');
  assert.equal(p.nav().parentElement, p.d.querySelector('.menu-body'), 'the contents are in the panel');
  assert.equal(p.nav().querySelector('details.toc').open, true);

  btn.click();
  await waitFor(() => p.dialog().open, { message: 'the panel never opened' });
  assert.equal(p.dialog().open, true);
  assert.ok(root.classList.contains('menu-open'));
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  assert.equal(p.d.activeElement, p.d.querySelector('.menu-close'));
  assert.match(p.dialog().textContent, /ContentsChoicesLIMITExports/);

  p.d.querySelector('.menu-close').click();
  await waitFor(() => !p.dialog().open, { message: 'the panel never closed' });
  assert.equal(p.dialog().open, false);
  assert.ok(!root.classList.contains('menu-open'));
  assert.equal(btn.getAttribute('aria-expanded'), 'false');

  btn.click();
  await waitFor(() => p.dialog().open, { message: 'the panel never opened' });
  p.dialog().querySelector('a[href^="#"]').click();
  await waitFor(() => !p.dialog().open, { message: 'the panel never closed' });
  assert.equal(p.dialog().open, false, 'an entry closes the panel, so the page can scroll to it');
  p.w.reviewPage.openMenu();
  p.dialog().dispatchEvent(new p.w.Event('close')); // Escape
  await waitFor(() => !root.classList.contains('menu-open'), { message: 'the menu never went' });
  assert.ok(!root.classList.contains('menu-open'));
});

test('in the panel the contents stay live: the detail control answers and What changed has its slot', async () => {
  const p = await open(renderDoc(doc));
  p.btn().click();
  await waitFor(() => p.dialog().open, { message: 'the panel never opened' });
  const ctl = p.dialog().querySelector('.view-ctl');
  ctl.querySelector('[data-view="high"]').click();
  await waitFor(() => ctl.querySelector('[aria-checked="true"]').getAttribute('data-view') === 'high', { message: 'the detail never changed' });
  assert.equal(ctl.querySelector('[aria-checked="true"]').getAttribute('data-view'), 'high');
  assert.ok(p.dialog().querySelector('.chg-slot'));
});

test('kept open across a reload, the panel comes back open; wide, the contents stay where they are', async () => {
  const p = await open(renderDoc(doc));
  p.btn().click();
  await waitFor(() => p.dialog().open, { message: 'the panel never opened' });
  p.w.reviewPage.keepMenu();
  assert.ok(Number(p.w.sessionStorage.getItem('review-menu-reopen:/:Widgets')) > 0);
  const again = await open(renderDoc(doc), { reopen: true });
  assert.equal(again.dialog().open, true);

  const wide = await open(renderDoc(doc), { wide: true });
  assert.equal(wide.nav().parentElement, wide.d.querySelector('.layout'));
  wide.btn().click();
  await settle(30); // it should stay shut: nothing to wait for
  assert.equal(wide.dialog().open, false);
});

test('a page whose own menu script has the bar gets no second menu', async () => {
  const bundle = renderDoc({ title: 'x', sections: [] }).match(/<script data-review-client>[\s\S]*?<\/script>/)[0];
  const p = await open(`<!doctype html><body>${MENU_BAR}<div class="layout"><nav class="toc-nav"><details class="toc"><summary>Contents</summary><ul><li><a href="#a">A</a></li></ul></details></nav></div>${MENU_DIALOG}<script>${MENU_SCRIPT}</script>${bundle}</body>`);
  assert.deepEqual(p.errors, []);
  assert.equal(p.d.querySelectorAll('.menu-btn').length, 1);
  assert.equal(p.d.querySelectorAll('dialog.menu-dialog').length, 1);
  p.btn().click();
  assert.equal(p.dialog().open, true, 'the page\'s own menu opens');
});

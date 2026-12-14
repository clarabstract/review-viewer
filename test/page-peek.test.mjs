// Peek on a ReviewDoc page (src/client/Peek.jsx): a link to an item (a.ref)
// or anything with data-peek shows a copy of what it names in one popover,
// on hover after a delay, on focus, or on a first tap; the copy of an item
// is its head and its body unfolded, with no ids; Escape closes it. On a
// served page the item in the popover gets its review actions.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { docTargets, renderDoc } from '../src/review-doc.mjs';
import { closeDocPages, docPage } from './doc-browser.mjs';
import { settle, waitFor } from './jsdom-page.mjs';
import { pageDoc } from './page-fixture.mjs';
import { closeReviewPages, reviewPage } from './review-page.mjs';

after(() => { closeDocPages(); closeReviewPages(); });

const pop = (p) => p.q('[data-preview]');
const pointer = (p, type, el, pointerType = 'mouse') => el.dispatchEvent(new p.w.PointerEvent(type, { bubbles: true, cancelable: true, pointerType }));
const click = (p, el) => el.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));

test('hover on a reference, after a delay: the item\'s head and body, unfolded, with no ids; leaving hides it', async () => {
  const p = await docPage(renderDoc(pageDoc));
  assert.deepEqual(p.errors, []);
  assert.equal(pop(p).hidden, true);
  assert.equal(pop(p).getAttribute('role'), 'region');
  const ref = p.q('.summary a.ref[href="#component-db"]');
  pointer(p, 'pointerover', ref);
  await settle(100);
  assert.equal(pop(p).hidden, true, 'not at once');
  await waitFor(() => !pop(p).hidden, { message: 'hover never showed it' });
  const copy = pop(p).firstElementChild;
  assert.ok(copy.classList.contains('doc-item') && copy.classList.contains('rv-open'), 'a copy of the item, not folded by the detail view');
  assert.equal(copy.getAttribute('data-target'), 'on:components.db', 'it keeps its target, for the review controls');
  assert.match(copy.querySelector('.doc-head').textContent, /db/);
  assert.match(copy.textContent, /db in full/);
  assert.match(copy.textContent, /the db records/);
  assert.equal(copy.querySelector('details.doc-body'), null, 'the body unfolded');
  assert.equal(copy.querySelector('.doc-show'), null);
  assert.equal(pop(p).querySelectorAll('[id]').length, 0);
  assert.equal(p.d.querySelectorAll('#component-db').length, 1);
  pointer(p, 'pointerout', ref);
  await waitFor(() => pop(p).hidden, { message: 'it stayed after the pointer left' });
});

test('focus shows it, Escape hides it and leaves focus on the link; a map box previews by its data-peek', async () => {
  const p = await docPage(renderDoc(pageDoc));
  const box = p.q('#s1-map a.box[data-peek="component-api"]');
  box.focus();
  await waitFor(() => !pop(p).hidden, { message: 'focus never showed it' });
  assert.match(pop(p).textContent, /api in full/);
  p.d.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await waitFor(() => pop(p).hidden, { message: 'Escape did nothing' });
  assert.equal(p.d.activeElement, box);
});

test('touch: the first tap on a link previews, the second follows it; a badge previews where its link goes', async () => {
  const p = await docPage(renderDoc(pageDoc));
  const ref = p.q('.summary a.ref[href="#component-web"]');
  pointer(p, 'pointerdown', ref, 'touch');
  click(p, ref);
  await waitFor(() => !pop(p).hidden, { message: 'the first tap never previewed' });
  assert.equal(p.w.location.hash, '', 'and did not follow the link');
  pointer(p, 'pointerdown', ref, 'touch');
  click(p, ref);
  assert.equal(p.w.location.hash, '#component-web', 'the second tap follows it');

  const badge = p.q('#s1-map a.badge');
  pointer(p, 'pointerdown', badge, 'touch');
  click(p, badge);
  await waitFor(() => !pop(p).hidden && /Who retries/.test(pop(p).textContent), { message: 'the badge never previewed its note' });
  assert.equal(p.w.location.hash, '#component-web', 'a badge only previews');
});

test('touch: a link to an item inside a closed fold opens the fold and goes there on the first tap', async () => {
  const doc = { title: 'Fold', sections: [{ key: 's', title: 'S', blocks: [
    { block: 'items', items: [{ id: 'a', kind: 'part', title: 'a', dom: 'part-a', body: 'Uses {b}.' }] },
    { block: 'items', fold: { after: 0, label: '1 helper' }, items: [{ id: 'b', kind: 'part', title: 'b', dom: 'part-b', body: 'A helper.' }] },
  ] }] };
  const p = await docPage(renderDoc(doc));
  const ref = p.q('#part-a a.ref[href="#part-b"]');
  assert.ok(ref, 'the fixture links a to b');
  assert.equal(p.q('#part-b').closest('details').open, false);
  pointer(p, 'pointerdown', ref, 'touch');
  click(p, ref);
  await settle(50);
  assert.equal(p.w.location.hash, '#part-b', 'the first tap goes there');
  assert.equal(p.q('#part-b').closest('details').open, true, 'and opens the fold');
  assert.equal(pop(p).hidden, true);
});

test('nothing to preview: a link inside what it names, or to nothing on the page', async () => {
  const doc = { title: 'Self', sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', items: [{ id: 'x', kind: 'part', title: 'x', dom: 'part-x', body: 'Itself: {x}.' }] }] }] };
  const p = await docPage(renderDoc(doc));
  p.q('#part-x a.ref').focus();
  await settle(20);
  assert.equal(pop(p).hidden, true);
});

// The stand-in server's page waits for restoreScroll, and gives the page a
// window.reviewPage of its own unless there is one: this one is the bundle's
// to fill, and restoreScroll still tells the test the page is ready.
function ownPlace(w) {
  const rp = {};
  let ready = null;
  let real = null;
  Object.defineProperty(rp, 'restoreScroll', {
    configurable: true,
    enumerable: true,
    get: () => (...a) => { if (ready) ready(); return real ? real(...a) : undefined; },
    set: (f) => { if (!ready) ready = f; else real = f; },
  });
  w.reviewPage = rp;
}

test('served: the item in the popover gets its ask and comment actions', async () => {
  const t = docTargets(pageDoc);
  const state = { version: 'v1', solution: 'sol', reviewer: 'clara', seen: {}, notes: [], findings: [], walkthrough: [], answers: [], questions: [], stale: {}, items: t.items.map(({ on, type, dom, accepts }) => ({ on, type, dom, accepts })) };
  const html = renderDoc(pageDoc);
  const p = await reviewPage({ state, body: html.slice(html.indexOf('<div class="page">'), html.indexOf('<script type="application/json" id="review-doc-nav">')), before: ownPlace });
  const ref = p.q('.summary a.ref[href="#component-db"]');
  ref.focus();
  await p.waitFor(() => pop(p) && !pop(p).hidden, 'focus never showed it');
  await p.waitFor(() => pop(p).querySelector('.ia-acts'), 'the preview never got its actions');
});

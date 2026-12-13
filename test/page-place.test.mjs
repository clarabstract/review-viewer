// The reader's place on a ReviewDoc page (src/client/ReaderPlace.jsx): the
// folds that are open and the scroll position, kept as the nearest element
// with an id above the top of the window, go back after a reload or
// back/forward, and not on a fresh visit. A page with its own
// window.reviewPage keeps its own.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { renderDoc } from '../src/review-doc.mjs';
import { closeDocPages, docPage, storage } from './doc-browser.mjs';
import { settle } from './jsdom-page.mjs';

after(closeDocPages);

const item = (id, level = 'normal') => ({ id, kind: 'part', title: id, dom: `part-${id}`, level, brief: { text: `What ${id} does.` }, body: `${id} in full.`, target: { on: `parts.${id}` } });
export const placeDoc = {
  title: 'Place',
  sections: [
    { key: 'one', title: 'One', blocks: [{ block: 'items', items: [item('a'), item('b'), item('c', 'high')] }] },
    { key: 'two', title: 'Two', blocks: [{ block: 'items', group: 'level', items: [item('d', 'high'), item('e', 'low'), item('f', 'low')] }] },
  ],
};

const KEY = 'review-place:/doc.html:Place';

test('kept on leaving: the open folds by name, the scroll position by the nearest id above the top', async () => {
  const p = await docPage(renderDoc(placeDoc));
  assert.deepEqual(p.errors, []);
  p.q('#part-b details.doc-body').open = true;
  p.w.scrollTo(0, p.byId('part-b').getBoundingClientRect().top + 30);
  p.w.dispatchEvent(new p.w.Event('pagehide'));
  const kept = JSON.parse(storage(p.w.sessionStorage)[KEY]);
  assert.deepEqual(kept.anchor, { id: 'part-b', offset: 30 });
  const open = Object.entries(kept.open).filter(([, v]) => v).map(([k]) => k);
  assert.ok(open.some((k) => k.startsWith('part-b|doc-body|')), 'the opened body is named by its item');
  assert.ok(open.some((k) => k.startsWith('part-c|doc-body|')), 'a high one, open by default, too');
  assert.ok(!open.some((k) => k.startsWith('part-a|')), 'a closed one is kept closed');
});

test('a reload puts the folds and the place back, by the anchor, even when content above it moved', async () => {
  const first = await docPage(renderDoc(placeDoc));
  first.q('#part-b details.doc-body').open = true;
  first.q('#part-c details.doc-body').open = false;
  first.q('details[data-fold="low"]').open = true;
  first.w.scrollTo(0, first.byId('part-e').getBoundingClientRect().top + 12);
  first.w.dispatchEvent(new first.w.Event('pagehide'));
  const session = storage(first.w.sessionStorage);

  // one more paragraph above: the y is off, the anchor is not
  const moved = renderDoc({ ...placeDoc, summary: 'A new line above everything.' });
  const p = await docPage(moved, { navigation: 'reload', session });
  assert.deepEqual(p.errors, []);
  assert.equal(p.q('#part-b details.doc-body').open, true);
  assert.equal(p.q('#part-c details.doc-body').open, false);
  assert.equal(p.q('details[data-fold="low"]').open, true);
  await settle(10); // and again on load
  assert.equal(p.byId('part-e').getBoundingClientRect().top, -12, 'back to 12px past the anchor');
  assert.equal(typeof p.w.reviewPage.restoreScroll, 'function');
});

test('a fresh visit starts from the defaults', async () => {
  const first = await docPage(renderDoc(placeDoc));
  first.q('#part-b details.doc-body').open = true;
  first.w.scrollTo(0, 400);
  first.w.dispatchEvent(new first.w.Event('pagehide'));
  const p = await docPage(renderDoc(placeDoc), { navigation: 'navigate', session: storage(first.w.sessionStorage) });
  assert.equal(p.q('#part-b details.doc-body').open, false);
  assert.equal(p.w.scrollY, 0);
});

test('an address with a hash opens the folds around what it names', async () => {
  const p = await docPage(renderDoc(placeDoc), { url: 'http://127.0.0.1:1/doc.html#part-e' });
  assert.equal(p.q('details[data-fold="low"]').open, true);
  assert.ok(p.byId('part-e').classList.contains('rv-open'));
});

test('a page with its own window.reviewPage keeps its own place', async () => {
  const html = renderDoc(placeDoc).replace('<body>', '<body><script>window.reviewPage = { savePlace() { window.mine = true; } };</script>');
  const p = await docPage(html);
  p.w.dispatchEvent(new p.w.Event('pagehide'));
  assert.equal(storage(p.w.sessionStorage)[KEY], undefined);
  assert.equal(p.w.reviewPage.restoreScroll, undefined);
});

// Jumps on a ReviewDoc page are history entries (src/client/ReaderPlace.jsx):
// a link to something in a closed fold opens the fold, Back closes it again
// and returns to where the reader was, Forward opens it again; a fold the
// reader works themselves stays as they left it; a script's jump
// (window.reviewPage.jumpTo) is an entry too.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { renderDoc } from '../src/review-doc.mjs';
import { closeDocPages, docPage } from './doc-browser.mjs';
import { settle, waitFor } from './jsdom-page.mjs';

after(closeDocPages);

const item = (id, level = 'normal', body = `${id} in full.`) => ({ id, kind: 'part', title: id, dom: `part-${id}`, level, brief: { text: `What ${id} does.` }, body, target: { on: `parts.${id}` } });
const doc = {
  title: 'History',
  sections: [
    { key: 'one', title: 'One', blocks: [{ block: 'items', items: [item('a', 'high', 'See {e} and {d}.'), item('b')] }] },
    { key: 'two', title: 'Two', blocks: [{ block: 'items', group: 'level', items: [item('d', 'high'), item('e', 'low'), item('f', 'low')] }] },
  ],
};

const back = async (p) => {
  const was = p.w.location.hash;
  p.w.history.back();
  await waitFor(() => p.w.location.hash !== was, { message: 'Back never happened' });
};
const forward = async (p) => {
  const was = p.w.location.hash;
  p.w.history.forward();
  await waitFor(() => p.w.location.hash !== was, { message: 'Forward never happened' });
};

test('a link into a closed fold opens it; Back closes it and returns, Forward opens it again', async () => {
  const p = await docPage(renderDoc(doc));
  assert.deepEqual(p.errors, []);
  const low = p.q('details[data-fold="low"]');
  assert.equal(low.open, false);
  p.w.scrollTo(0, 120);
  p.q('#part-a a.ref[href="#part-e"]').click();
  assert.equal(p.w.location.hash, '#part-e');
  assert.equal(low.open, true, 'the jump opened the fold');
  assert.ok(p.w.history.state && p.w.history.state.review, 'the entry is stamped');

  await back(p);
  await waitFor(() => !low.open, { message: 'Back never closed the fold' });
  assert.equal(p.w.location.hash, '');
  assert.equal(p.w.scrollY, 120, 'back where the reader was');

  await forward(p);
  await waitFor(() => low.open, { message: 'Forward never opened the fold again' });
});

test('a fold the reader closed and opened themselves is theirs: Back leaves it open', async () => {
  const p = await docPage(renderDoc(doc));
  const low = p.q('details[data-fold="low"]');
  p.q('#part-a a.ref[href="#part-e"]').click();
  assert.equal(low.open, true);
  low.querySelector(':scope > summary').click(); // closes
  low.querySelector(':scope > summary').click(); // and opens again
  assert.equal(low.open, true);
  await back(p);
  await new Promise((r) => { setTimeout(r, 30); });
  assert.equal(low.open, true);
});

test('a script jump to something without an id: an entry under its nearest id, folds opened, focus moved', async () => {
  const p = await docPage(renderDoc(doc));
  const body = p.q('#part-b details.doc-body');
  const inner = body.querySelector('.doc-body-inner p');
  p.w.reviewPage.jumpTo(inner);
  assert.equal(body.open, true);
  assert.equal(p.w.location.hash, '#part-b');
  assert.equal(p.d.activeElement, inner);
  await back(p);
  await waitFor(() => !body.open, { message: 'Back never closed what the jump opened' });
});

test('the detail view sets the folds afresh: Back after a view change leaves them as the view put them', async () => {
  const p = await docPage(renderDoc(doc));
  const low = p.q('details[data-fold="low"]');
  p.q('#part-a a.ref[href="#part-e"]').click();
  assert.equal(low.open, true);
  p.q('.view-ctl [data-view="all"]').click();
  await waitFor(() => p.d.documentElement.getAttribute('data-view') === 'all', { message: 'the view never changed' });
  await back(p);
  await new Promise((r) => { setTimeout(r, 30); });
  assert.equal(low.open, true);
});

test('a link whose address is not valid percent-encoding is left to the browser, with no error', async () => {
  const p = await docPage(renderDoc(doc));
  const a = p.d.createElement('a');
  a.href = '#%E0%A4%A';
  a.textContent = 'broken';
  p.q('#part-a').append(a);
  a.click();
  await settle();
  assert.deepEqual(p.errors.map(String), []);
});

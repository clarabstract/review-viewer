// Back to where you were, on a ReviewDoc page (src/client/ReturnOffer.jsx):
// the place is remembered per document in localStorage once the reader has
// scrolled, and a later plain visit near the top offers a link to it under
// the title, which never scrolls by itself.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { renderDoc } from '../src/review-doc.mjs';
import { closeDocPages, docPage, storage } from './doc-browser.mjs';
import { settle, waitFor } from './jsdom-page.mjs';

after(closeDocPages);

const item = (id, level = 'normal') => ({ id, kind: 'part', title: id, dom: `part-${id}`, level, brief: { text: `What ${id} does.` }, body: `${id} in full.`, target: { on: `parts.${id}` } });
const doc = {
  title: 'Ret',
  sections: [
    { key: 'one', title: 'One', blocks: [{ block: 'items', items: [item('a'), item('b')] }] },
    { key: 'two', title: 'Two', blocks: [{ block: 'items', group: 'level', items: [item('d', 'high'), item('e', 'low')] }] },
  ],
};
const KEY = 'review-return:Ret';
const saved = (over = {}) => ({ [KEY]: JSON.stringify({ id: 'part-e', title: 'Two', y: 2000, at: Date.now() - 60000, ...over }) });

test('a plain visit near the top offers the saved place under the title; following it jumps there and the offer goes', async () => {
  const p = await docPage(renderDoc(doc), { local: saved() });
  assert.deepEqual(p.errors, []);
  const offer = await waitFor(() => p.q('.rv-return'), { message: 'no offer' });
  assert.equal(offer.parentElement.previousElementSibling.tagName, 'H1', 'right under the title');
  const a = offer.querySelector('a.rv-go');
  assert.equal(a.textContent, 'Back to where you were: Two');
  assert.equal(a.getAttribute('href'), '#part-e');
  assert.equal(p.w.scrollY, 0, 'nothing scrolled by itself');
  a.click();
  assert.equal(p.w.location.hash, '#part-e');
  assert.equal(p.q('details[data-fold="low"]').open, true, 'an ordinary jump: the fold around it opens');
  await waitFor(() => offer.hidden, { message: 'the offer stayed' });
});

test('no offer: too soon after the place was saved, a place near the top, a visit with a hash, or a place no longer on the page', async () => {
  for (const [opts, why] of [
    [{ local: saved({ at: Date.now() - 5000 }) }, 'too soon'],
    [{ local: saved({ y: 100 }) }, 'near the top'],
    [{ local: saved(), url: 'http://127.0.0.1:1/doc.html#part-a' }, 'a hash'],
    [{ local: saved({ id: 'part-gone' }) }, 'gone'],
  ]) {
    const p = await docPage(renderDoc(doc), opts);
    await settle(100);
    assert.equal(p.q('.rv-return'), null, why);
  }
});

test('dismissed, it goes and closes up; scrolled a screen away, it goes and keeps its space', async () => {
  const p = await docPage(renderDoc(doc), { local: saved() });
  const offer = await waitFor(() => p.q('.rv-return'), { message: 'no offer' });
  offer.querySelector('.rv-x').click();
  await waitFor(() => offer.hidden, { message: 'dismiss did nothing' });

  const q = await docPage(renderDoc(doc), { local: saved() });
  const o2 = await waitFor(() => q.q('.rv-return'), { message: 'no offer' });
  await settle(10); // the offer's own effects have run
  q.w.scrollTo(0, 900);
  q.w.dispatchEvent(new q.w.Event('scroll'));
  await waitFor(() => o2.style.visibility === 'hidden', { message: 'it stayed after scrolling away' });
  assert.equal(o2.hidden, false);
});

test('remembered once the reader has scrolled, by the nearest id above the top and its section; opening and leaving keeps the old place', async () => {
  const old = saved();
  const p = await docPage(renderDoc(doc), { local: old });
  p.w.dispatchEvent(new p.w.Event('pagehide'));
  assert.equal(storage(p.w.localStorage)[KEY], old[KEY], 'not overwritten without a scroll');
  p.w.scrollTo(0, p.byId('part-d').getBoundingClientRect().top + 5);
  p.w.dispatchEvent(new p.w.Event('scroll'));
  p.w.dispatchEvent(new p.w.Event('pagehide'));
  const r = JSON.parse(storage(p.w.localStorage)[KEY]);
  assert.equal(r.id, 'part-d');
  assert.equal(r.title, 'Two', 'the section title');
  assert.ok(Date.now() - r.at < 5000);
});

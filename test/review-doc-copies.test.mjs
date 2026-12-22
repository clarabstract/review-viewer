// Compact copies of an item: the server draws the brief fold and the cases
// fold with only a link to the item, and the same components draw the rest
// the first time the fold opens, with ids of its own and, on a served page,
// the same controls as the item.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { docTargets, renderDoc } from '../src/review-doc.mjs';
import { drawn } from './drawn.mjs';
import { loadPage, waitFor } from './jsdom-page.mjs';
import { closeReviewPages, reviewPage } from './review-page.mjs';

after(closeReviewPages);

const need = (id, level = 'normal') => ({ id, kind: 'need', title: id, dom: `need-${id}`, level, body: `${id} must.`, target: { on: `needs.${id}` }, cases: { count: 2, text: `The cases of ${id}.` } });
const part = (id, level, needs) => ({
  id, kind: 'part', title: id, dom: `part-${id}`, level, target: { on: `parts.${id}` },
  brief: { text: `What ${id} does.`, counts: `${needs.length} needs` },
  fields: [{ label: 'Owns', value: ['records', { text: 'the log', mark: 'check' }] }],
  blocks: [{ block: 'items', label: 'Needs', group: 'level', dom: `${id}-needs`, items: needs.map((n) => ({ ref: n, compact: true })) }],
});
const doc = {
  title: 'Fill',
  sections: [
    { key: 'story', title: 'Story', blocks: [{ block: 'items', items: [{ ref: 'p1', compact: true }, { ref: 'p2', compact: true }, { ref: 'r2', compact: true }] }] },
    { key: 'ref', title: 'Reference', blocks: [
      { block: 'items', items: [part('p1', 'normal', ['r1', 'r2']), part('p2', 'high', ['r2'])] },
      { block: 'items', items: [need('r1', 'high'), need('r2')] },
    ] },
  ],
};
// a closed copy holds only a link to the item
const filled = (fold) => !fold.querySelector(':scope > div').matches(':has(> p:only-child > a[href^="#"]:only-child)');
const main = (html) => html.slice(html.indexOf('<main>'), html.indexOf('</main>'));

test('a compact copy: the brief fold and the cases fold link to the item, and draw nothing else yet', () => {
  const story = main(drawn(doc)).split('id="section-ref"')[0];
  assert.match(story, /<article class="doc-item doc-part doc-occurrence" data-target="on:parts\.p1" data-accepts="comment" data-attention="normal"><div class="doc-head" data-target-head="flex"><h4><a class="ref" href="#part-p1">p1<\/a><\/h4><\/div><p class="doc-also-in">Full card in <a class="ref" href="#part-p1" aria-description="part">Reference<\/a><\/p><details class="doc-body"><summary class="doc-brief"><span class="doc-brief-text">What p1 does\.<\/span> <span class="doc-brief-counts">2 needs<\/span><\/summary><div class="doc-body-inner"><p><a class="ref" href="#part-p1">p1<\/a><\/p><\/div><\/details><ul class="doc-flags">/);
  assert.match(story, /data-target="on:parts\.p2"[^]*?<details class="doc-body" open="">/, 'a high copy is open');
  assert.match(story, /<details class="doc-cases" data-cases-fold=""><summary>2 test cases<\/summary><div class="doc-cases-body"><p><a class="ref" href="#need-r2">r2<\/a><\/p><\/div><\/details>/);
  assert.doesNotMatch(story.slice(story.indexOf('</h2>')), / id="/, 'copies have no ids');
});

test('in the browser: opening a copy fills it from the item, ids renamed; open copies fill at once, copies inside in turn', async () => {
  const { d } = loadPage(renderDoc(doc));
  const [c1, c2] = d.querySelectorAll('#section-story details.doc-body');
  // the high one was open: filled when the bundle started, and the copies of needs inside it with it
  await waitFor(() => filled(c2), { message: 'the open copy was never filled' });
  assert.ok(!c2.querySelector('#p2-needs'), 'the needs in the copy are not the needs themselves');
  assert.equal(d.querySelectorAll('#p2-needs').length, 1);
  const inner = c2.querySelector('.doc-occurrence[data-target="on:needs.r2"] details.doc-cases');
  assert.ok(inner && !filled(inner), 'a closed copy inside stays as it is');
  assert.equal(filled(c1), false);
  c1.open = true;
  await waitFor(() => filled(c1), { message: 'opening never filled it' });
  assert.match(c1.querySelector('.doc-body-inner').innerHTML, /<dt>Owns<\/dt>[\s\S]*the log[\s\S]*class="doc-level-groups"/);
  // a copy of a need's cases, opened, holds the need's cases
  const cases = d.querySelector('#section-story > .doc-items > .doc-occurrence[data-target="on:needs.r2"] details.doc-cases');
  cases.open = true;
  await waitFor(() => filled(cases), { message: 'the cases copy never filled' });
  assert.match(cases.textContent, /The cases of r2\./);
  assert.equal(new Set([...d.querySelectorAll('[id]')].map((n) => n.id)).size, d.querySelectorAll('[id]').length, 'no id twice');
});

test('served: what an opened copy draws has the review controls', async () => {
  const t = docTargets(doc);
  const state = { version: 'v1', solution: 'sol', reviewer: 'clara', seen: {}, notes: [], findings: [], walkthrough: [], answers: [], questions: [], stale: {}, items: t.items.map(({ on, type, dom, accepts }) => ({ on, type, dom, accepts })) };
  const p = await reviewPage({ state, doc });
  const bubbles = (target) => p.d.querySelectorAll(`[data-target="${target}"] > .doc-head .ia-bubble`).length;
  const before = bubbles('on:needs.r1');
  const c1 = p.d.querySelector('#section-story details.doc-body');
  c1.open = true;
  await p.waitFor(() => filled(c1) && bubbles('on:needs.r1') > before, 'the opened copy never got its actions');
});

test('All opens the folds in a copy too, though they are drawn after it was chosen; Normal and Must look set them back', async () => {
  const holder = { ...part('p1', 'normal', []), blocks: [
    { block: 'items', group: 'level', items: [{ ref: 'n1', compact: true }, { ref: 'low', compact: true }] },
    { block: 'prose', folded: '1 note', text: 'A note.' },
  ] };
  const { d, errors } = loadPage(renderDoc({ title: 'All', sections: [
    { key: 'story', title: 'Story', blocks: [{ block: 'items', items: [{ ref: 'p1', compact: true }] }] },
    { key: 'ref', title: 'Reference', blocks: [{ block: 'items', items: [holder, need('n1'), need('low', 'low')] }] },
  ] }));
  await waitFor(() => d.querySelector('.view-ctl:not([hidden])'), { message: 'the contents never went live' });
  const copy = d.querySelector('#section-story details.doc-body');
  const choose = (v) => d.querySelector(`.view-ctl [data-view="${v}"]`).click();
  const folds = () => Object.fromEntries([['normal', '[data-fold="normal"]'], ['low', '[data-fold="low"]'], ['note', '.doc-marker'], ['cases', '.doc-cases']].map(([k, sel]) => [k, copy.querySelector(sel).open]));
  assert.equal(copy.querySelector('.doc-marker'), null, 'not drawn yet');
  choose('all');
  await waitFor(() => copy.querySelector('.doc-marker'), { message: 'the copy was never drawn' });
  assert.deepEqual(folds(), { normal: true, low: true, note: true, cases: false });
  choose('default');
  await waitFor(() => !copy.open, { message: 'the view never changed' });
  assert.deepEqual(folds(), { normal: true, low: false, note: false, cases: false });
  choose('high');
  await waitFor(() => !copy.querySelector('[data-fold="normal"]').open, { message: 'the view never changed' });
  assert.deepEqual(folds(), { normal: false, low: false, note: false, cases: false });
  assert.deepEqual(errors, []);
});

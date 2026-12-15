// Occurrences filled on open: a compact copy of an item draws its brief
// fold and its cases fold with only a link to the item (data-fill-from);
// the browser bundle fills them from the item the first time they open,
// renaming ids, and copies inside filled in turn. On a served page the
// review controls are drawn into what was filled.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { docTargets, renderDoc } from '../src/review-doc.mjs';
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
const main = (html) => html.slice(html.indexOf('<main>'), html.indexOf('</main>'));

test('a compact copy: the brief fold and the cases fold link to the item, and say where to fill from', () => {
  const story = main(renderDoc(doc)).split('id="section-ref"')[0];
  assert.match(story, /<article class="doc-item doc-part doc-occurrence" data-target="on:parts\.p1" data-accepts="comment" data-attention="normal"><div class="doc-head" data-target-head="flex"><h4><a class="ref" href="#part-p1">p1<\/a><\/h4><button type="button" class="doc-show">show<\/button><\/div><details class="doc-body" data-body="normal" data-fill-from="part-p1"><summary class="doc-brief"><span class="doc-brief-text">What p1 does\.<\/span> <span class="doc-brief-counts">2 needs<\/span><\/summary><div class="doc-body-inner"><p><a href="#part-p1">p1<\/a><\/p><\/div><\/details><ul class="doc-flags">/);
  assert.match(story, /data-fill-from="part-p2" open="">/, 'a high copy is open');
  assert.match(story, /<details class="doc-cases" data-fill-from="need-r2" data-cases-fold=""><summary>2 test cases<\/summary><div class="doc-cases-body"><p><a href="#need-r2">r2<\/a><\/p><\/div><\/details>/);
  assert.doesNotMatch(story.slice(story.indexOf('</h2>')), / id="/, 'copies have no ids');
});

test('in the browser: opening a copy fills it from the item, ids renamed; open copies fill at once, copies inside in turn', async () => {
  const { d } = loadPage(renderDoc(doc));
  const [c1, c2] = d.querySelectorAll('#section-story details.doc-body');
  // the high one was open: filled when the bundle started, and the copies of needs inside it with it
  await waitFor(() => c2.hasAttribute('data-filled'), { message: 'the open copy was never filled' });
  assert.ok(c2.querySelector('#p2-needs-copy1, [id$="-copy1"]'), 'ids in the copy get a suffix');
  assert.equal(d.querySelectorAll('#p2-needs').length, 1);
  const inner = c2.querySelector('.doc-occurrence[data-target="on:needs.r2"] details.doc-cases');
  assert.ok(inner && !inner.hasAttribute('data-filled'), 'a closed copy inside stays as it is');
  assert.equal(c1.hasAttribute('data-filled'), false);
  c1.open = true;
  await waitFor(() => c1.hasAttribute('data-filled'), { message: 'opening never filled it' });
  assert.match(c1.querySelector('.doc-body-inner').innerHTML, /<dt>Owns<\/dt>[\s\S]*the log[\s\S]*class="doc-level-groups"/);
  // a copy of a need's cases, opened, holds the need's cases
  const cases = d.querySelector('#section-story > .doc-items > .doc-occurrence[data-target="on:needs.r2"] details.doc-cases');
  cases.open = true;
  await waitFor(() => cases.hasAttribute('data-filled'), { message: 'the cases copy never filled' });
  assert.match(cases.textContent, /The cases of r2\./);
  assert.equal(new Set([...d.querySelectorAll('[id]')].map((n) => n.id)).size, d.querySelectorAll('[id]').length, 'no id twice');
});

test('served: what a copy is filled with gets the review controls', async () => {
  const t = docTargets(doc);
  const state = { version: 'v1', solution: 'sol', reviewer: 'clara', seen: {}, notes: [], findings: [], walkthrough: [], answers: [], questions: [], stale: {}, items: t.items.map(({ on, type, dom, accepts }) => ({ on, type, dom, accepts })) };
  const p = await reviewPage({ state, body: main(renderDoc(doc)) });
  const acts = (target) => [...p.d.querySelectorAll('.ia-acts')].filter((a) => a.getAttribute('data-target') === target && !a.closest('[data-rv-root]')).length;
  const before = acts('on:needs.r1');
  const c1 = p.d.querySelector('#section-story details.doc-body');
  c1.open = true;
  await p.waitFor(() => c1.hasAttribute('data-filled') && acts('on:needs.r1') > before, 'the filled copy never got its actions');
});

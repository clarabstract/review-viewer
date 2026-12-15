// ReviewDoc's overrides: element ids and addresses a document chooses itself,
// the markers a page with its own levels and cases needs, and occurrences
// (an item shown again where it isn't written out).
import assert from 'node:assert/strict';
import test from 'node:test';
import { docTargets, documentOf, itemsOf } from '../src/review-doc.mjs';
import { navOf } from '../src/document-data.mjs';
import { drawn } from './drawn.mjs';

const req = {
  id: 'r1', kind: 'requirement', title: 'r1', dom: 'requirement-r1', level: 'high', levelMark: 'Look',
  cases: { count: 3, unreviewed: true, text: 'Owners: {c1}.' }, accepts: ['cases', 'comment'], target: { on: 'requirements.r1' },
};
const doc = {
  title: 'Overrides',
  summary: 'The summary.',
  summaryTarget: 'summary',
  sections: [
    { key: 'whole', title: 'Whole', dom: 'section-1', target: 'story.whole', blocks: [
      { block: 'prose', text: 'Intro.' },
      { block: 'diagram', dom: 's1-b2', target: 'story.whole.map-1', title: 'The map', diagram: { kind: 'map', layers: [[{ id: 'x', name: 'X' }]], conns: [] } },
      { block: 'items', dom: 's1-b3', items: [{ ref: 'r1' }, { ref: 'c1', compact: true }, { ref: 'nowhere' }] },
    ] },
    { key: 'reference', title: 'Reference', target: null, blocks: [
      { block: 'items', items: [
        { id: 'c1', kind: 'component', title: 'c1', dom: 'component-c1', body: 'Long body.', fields: [{ label: 'Owns', value: 'x' }], target: { on: 'components.c1' } },
        req,
        { id: 'n1', kind: 'note', title: 'A note', about: 'components.c1', levelMark: 'Look', target: { note: 'n1' } },
      ] },
    ] },
  ],
};

test('ids: item.dom, section.dom and block.dom are used as given', () => {
  assert.deepEqual(itemsOf(doc).map((e) => e.dom), ['component-c1', 'requirement-r1', 'note-n1']);
  const html = drawn(doc);
  assert.match(html, /<section class="doc-section" id="section-1" data-target="at:story\.whole" data-accepts="comment"><h2 data-target-head="">/);
  assert.match(html, /<div class="doc-block doc-block-diagram" id="s1-b2" data-target="at:story\.whole\.map-1" data-accepts="comment" data-target-head="row">/);
  assert.match(html, /<div class="doc-block doc-block-items" id="s1-b3">/);
  assert.match(html, /<section class="doc-section" id="section-reference"><h2>Reference<\/h2>/, 'target null: no address');
});

test('targets: the summary, sections and blocks by their addresses; occurrences are not items', () => {
  const t = docTargets(doc);
  assert.deepEqual(t.walkthrough.map((w) => [w.at, w.dom, w.sel ?? null]), [
    ['summary', null, '.top > .summary'],
    ['story.whole', 'section-1', null],
    ['story.whole.map-1', 's1-b2', null],
  ]);
  assert.equal(t.walkthrough[2].name, 'The map');
  assert.deepEqual(t.items.map((i) => [i.on, i.dom]), [['components.c1', 'component-c1'], ['requirements.r1', 'requirement-r1']]);
  assert.deepEqual(t.notes.map((n) => [n.note, n.dom]), [['n1', 'note-n1']]);
  const html = drawn(doc);
  assert.match(html, /<div class="summary" data-target="at:summary" data-accepts="comment" data-target-head="">/);
});

test('markers: data-about, data-level-mark and the cases fold', () => {
  const html = drawn(doc);
  assert.match(html, /<aside class="doc-item doc-note" id="note-n1" data-target="note:n1" data-accepts="verdict comment" data-about="on:components\.c1">/);
  assert.match(html, /<span class="doc-level-mark" data-level-mark="">Look<\/span>/);
  const entry = html.match(/<article [^>]*id="requirement-r1"[\s\S]*?<\/article>/)[0];
  assert.match(entry, /data-target="on:requirements\.r1" data-accepts="cases comment" data-attention="high" data-cases="3"/);
  assert.match(entry, /<details class="doc-cases" data-cases-fold=""><summary>3 test cases<span class="doc-case-state" data-case-state=""> · unchecked<\/span><\/summary><div class="doc-cases-body"><p>Owners: <a class="ref" href="#component-c1"><code>c1<\/code><\/a>\.<\/p><\/div><\/details>/);
});

test('occurrences: a copy with the same markers and no id; compact shows the head only', () => {
  const html = drawn(doc);
  const copies = html.match(/<article class="doc-item [^"]*doc-occurrence"[\s\S]*?<\/article>/g);
  assert.equal(copies.length, 2, 'a ref to nothing is left out');
  const [r, c] = copies;
  assert.doesNotMatch(r, / id=/);
  assert.match(r, /data-target="on:requirements\.r1" data-accepts="cases comment" data-attention="high" data-cases="3"/);
  assert.match(r, /<h4><a class="ref" href="#requirement-r1">r1<\/a><\/h4>/);
  assert.match(r, /data-cases-fold=""><summary>3 test cases<span class="doc-case-state" data-case-state="">[^<]*<\/span><\/summary><div class="doc-cases-body"><p><a class="ref" href="#requirement-r1">r1<\/a><\/p>/);
  assert.match(c, /data-target="on:components\.c1"/);
  assert.doesNotMatch(c, /Long body|doc-fields/);
  // the sidebar lists each item once, at its own entry
  const nav = navOf(documentOf(doc));
  assert.deepEqual(nav.sections.map((s) => s.items.map((i) => i.dom)), [[], ['component-c1', 'requirement-r1', 'note-n1']]);
});

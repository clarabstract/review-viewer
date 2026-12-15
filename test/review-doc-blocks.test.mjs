// ReviewDoc's fields, list and steps blocks, block captions, and the page's
// chrome: status, a title in code, lines under it, the counts line's link,
// blocks in the header, numbered sections and sidebar groups.
import assert from 'node:assert/strict';
import test from 'node:test';
import { documentOf } from '../src/review-doc.mjs';
import { navOf } from '../src/document-data.mjs';
import { drawn } from './drawn.mjs';

const doc = {
  title: 'thing-maker',
  titleCode: true,
  status: { text: 'Draft', draft: true },
  lines: [{ label: 'Second look', text: 'from `other.yaml`' }],
  summary: 'Makes things.',
  topBlocks: [{ block: 'list', callout: true, title: 'First', count: 2, rows: [
    { tag: 'part', text: '{p1}', why: 'Because.', lines: [{ tag: 'owns', text: 'a line', why: 'Unclear.' }] },
    { tag: 'note', tone: 'accent', text: 'Something said' },
  ] }],
  counts: '1 part',
  countsLink: { text: '2 items folded', dom: 'folded' },
  numbered: true,
  sections: [
    { key: 'a', title: 'Shape', blocks: [
      { block: 'fields', fields: [{ label: 'Problem', value: 'It is hard.\n\nVery.' }, { label: 'Budget', value: ['one', { time: 'a week', money: 'none' }] }, { label: 'Skipped', value: undefined }] },
      { block: 'steps', steps: [{ title: 'Build it', text: 'First {p1}.', line: '{p1}' }, { title: 'Ship it' }], caption: 'In this order.' },
    ] },
    { key: 'b', title: 'Flow', blocks: [{ block: 'prose', text: 'x' }] },
    { key: 'parts', title: 'Parts', group: 'Reference', blocks: [{ block: 'items', items: [{ id: 'p1', kind: 'part', title: 'p1', target: { on: 'p1' } }] }] },
    { key: 'checks', title: 'Check results', dom: 'checks', group: 'Checks', target: null, blocks: [
      { block: 'list', title: 'Never shown', rows: [{ text: '{p1}' }] },
      { block: 'prose', dom: 'folded', text: 'Folded: 2 items.' },
    ] },
  ],
};

test('chrome: status, code title, lines, counts link, blocks under the summary', () => {
  const html = drawn(doc);
  assert.match(html, /<h1><code>thing-maker<\/code><\/h1><span class="doc-status doc-status-draft"><svg[^]*?<\/svg>Draft<\/span><span class="doc-left" data-left-count=""><\/span><span class="doc-tools" data-head-tools=""><\/span><\/div><p class="doc-line"><strong>Second look<\/strong> from <code>other\.yaml<\/code><\/p><div class="summary">/);
  assert.match(html, /<\/div><section class="doc-callout" aria-label="First"><p class="doc-callout-title">First <span class="doc-list-count">2<\/span><\/p><ul><li><span class="doc-tag">part<\/span> <a class="ref" href="#part-p1"><code>p1<\/code><\/a> <span class="doc-why">Because\.<\/span><ul class="doc-sublines"><li><span class="doc-tag">owns<\/span> a line <span class="doc-why">Unclear\.<\/span><\/li><\/ul><\/li><li><span class="doc-tag doc-tag-accent">note<\/span> Something said<\/li><\/ul><\/section><p class="counts" data-progress-after="">1 part · <a class="ref" href="#folded">2 items folded<\/a><\/p>/);
  assert.match(drawn({ title: 'x', status: { text: 'Approved' }, sections: [] }), /<h1>x<\/h1><span class="doc-status"><svg[^]*?<\/svg>Approved<\/span>/);
});

test('blocks: fields, steps with a caption, a list, a prose block with an id', () => {
  const html = drawn(doc);
  assert.match(html, /<dl class="doc-facts"><dt>Problem<\/dt><dd><p>It is hard\.<\/p><p>Very\.<\/p><\/dd><dt>Budget<\/dt><dd><ul><li><p>one<\/p><\/li><li><ul><li><strong>time:<\/strong> <p>a week<\/p><\/li><li><strong>money:<\/strong> <p>none<\/p><\/li><\/ul><\/li><\/ul><\/dd><\/dl>/);
  assert.doesNotMatch(html, /Skipped/);
  assert.match(html, /<ol class="doc-steps"><li><h4>Build it<\/h4><p>First <a class="ref" href="#part-p1"><code>p1<\/code><\/a>\.<\/p><p class="doc-step-line"><a class="ref" href="#part-p1"><code>p1<\/code><\/a><\/p><\/li><li><h4>Ship it<\/h4><\/li><\/ol><p class="doc-caption">In this order\.<\/p>/);
  assert.match(html, /<div class="doc-list"><h3>Never shown<\/h3><ul><li><a class="ref" href="#part-p1"><code>p1<\/code><\/a><\/li><\/ul><\/div><div class="doc-block doc-block-prose" id="folded"><p>Folded: 2 items\.<\/p><\/div>/);
});

test('numbered sections and sidebar groups', () => {
  const html = drawn(doc);
  assert.match(html, /id="section-a" data-target="at:a" data-accepts="comment"><h2 data-target-head=""><span class="num">1\.<\/span> Shape<\/h2>/);
  assert.match(html, /id="section-b"[^>]*><h2 data-target-head=""><span class="num">2\.<\/span> Flow<\/h2>/);
  assert.match(html, /id="section-parts"[^>]*><h2 data-target-head="">Parts<\/h2>/, 'a grouped section has no number');
  const nav = navOf(documentOf(doc));
  assert.deepEqual(nav.sections.map((s) => [s.title, s.num, s.group]), [['Shape', 1, null], ['Flow', 2, null], ['Parts', null, 'Reference'], ['Check results', null, 'Checks']]);
  const toc = html.match(/<details class="toc" open="">[\s\S]*?<\/details><\/nav>/)[0];
  assert.match(toc, /^<details class="toc" open=""><summary>Contents<\/summary><ul><li><a class="ref" href="#section-a" aria-description="section"><span class="num">1\.<\/span> Shape<\/a><\/li><li><a class="ref" href="#section-b" aria-description="section"><span class="num">2\.<\/span> Flow<\/a><\/li><\/ul><p class="toc-group">Reference<\/p><ul><li><details class="toc-sec">/);
  assert.match(toc, /<p class="toc-group">Checks<\/p><ul><li><a class="ref" href="#checks" aria-description="section">Check results<\/a><\/li><\/ul><\/details>/);
});

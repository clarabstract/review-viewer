// An item's cases drawn from their parsed Gherkin (item.cases.body): rules,
// backgrounds, steps with tables and doc strings, example tables, numbered
// through the whole body.
import assert from 'node:assert/strict';
import test from 'node:test';
import { renderDoc } from '../src/review-doc.mjs';

const body = {
  tags: ['@slice'],
  background: [{ keyword: 'Given', text: 'a room' }],
  items: [
    { kind: 'case', keyword: 'Example', name: '', tags: [], description: '', steps: [
      { keyword: 'When', text: 'booked with', table: [['from', 'to'], ['9', '10']] },
      { keyword: 'Then', text: 'it says', docString: 'held\n  for 10 minutes' },
    ], examples: [] },
    { kind: 'rule', name: 'No overlaps', tags: ['@core'], description: 'Two bookings\nnever overlap.\n\nEver.', background: [{ keyword: 'Given', text: 'a booking' }], items: [
      { kind: 'case', keyword: 'Scenario Outline', name: 'clash', tags: ['@a', '@b'], description: 'About it.', steps: [{ keyword: 'When', text: 'booking <slot>' }], examples: [
        { name: 'slots', tags: ['@x'], description: 'Some slots.', header: ['slot'], rows: [['9'], ['10']] },
        { name: '', tags: [], description: '', header: ['slot'], rows: [] },
      ] },
      { kind: 'case', keyword: 'Example', name: '', tags: [], description: '', steps: [], examples: [] },
    ] },
  ],
};
const docOf = (cases) => ({ title: 'G', sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', items: [{ id: 'r', kind: 'requirement', title: 'r', cases, target: { on: 'r' } }] }] }] });

test('cases body: counted, drawn in the cases fold', () => {
  const html = renderDoc(docOf({ body, text: 'Owners: x.' }));
  assert.match(html, /data-cases="3"><div class="doc-head"/);
  assert.match(html, /<details class="doc-cases" data-cases-fold=""><summary>3 test cases<\/summary><div class="doc-cases-body"><p>Owners: x\.<\/p><div class="gk"><p class="gk-tags"><code>@slice<\/code><\/p><div class="gk-background"><h6>Background<\/h6><ol class="gk-steps"><li><span class="gk-kw">Given<\/span> a room<\/li><\/ol><\/div>/);
  assert.match(html, /<section class="gk-case"><h5>Example 1<\/h5><ol class="gk-steps"><li><span class="gk-kw">When<\/span> booked with<table class="gk-table"><tbody><tr><td>from<\/td><td>to<\/td><\/tr><tr><td>9<\/td><td>10<\/td><\/tr><\/tbody><\/table><\/li><li><span class="gk-kw">Then<\/span> it says<pre>held\n  for 10 minutes<\/pre><\/li><\/ol><\/section>/);
  assert.match(html, /<section class="gk-rule"><h5>Rule: No overlaps<\/h5><p class="gk-tags"><code>@core<\/code><\/p><p>Two bookings never overlap\.<\/p><p>Ever\.<\/p><div class="gk-background"><h6>Background<\/h6><ol class="gk-steps"><li><span class="gk-kw">Given<\/span> a booking<\/li><\/ol><\/div><section class="gk-case"><h5>Scenario Outline: clash<\/h5><p class="gk-tags"><code>@a<\/code> <code>@b<\/code><\/p><p>About it\.<\/p>/);
  assert.match(html, /<div class="gk-examples-about"><p class="gk-tags"><code>@x<\/code><\/p><p>Some slots\.<\/p><\/div><table class="gk-table gk-examples"><caption>Examples: slots<\/caption><thead><tr><th>slot<\/th><\/tr><\/thead><tbody><tr><td>9<\/td><\/tr><tr><td>10<\/td><\/tr><\/tbody><\/table><table class="gk-table gk-examples"><caption>Examples<\/caption>/);
  assert.match(html, /<section class="gk-case"><h5>Example 3<\/h5><ol class="gk-steps"><\/ol><\/section><\/section><\/div><\/div><\/details>/, 'numbered on through the rule');
});

test('a count given wins; a body that could not be parsed says so', () => {
  assert.match(renderDoc(docOf({ body, count: 7 })), /data-cases="7"[\s\S]*<summary>7 test cases<\/summary>/);
  const html = renderDoc(docOf({ body: { error: 'line 3: bad' } }));
  assert.match(html, /data-cases="0"[\s\S]*<summary>cases unavailable<\/summary><div class="doc-cases-body"><p class="gk-error">This file could not be parsed: line 3: bad<\/p><\/div>/);
});

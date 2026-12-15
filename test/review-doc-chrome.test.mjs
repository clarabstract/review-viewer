// ReviewDoc options for a page that keeps its own look: a page title,
// headed groups of sections (parts under one heading, with counts), items
// that never fold away to their heads (collapse: false), fields side by
// side (col, cols), an item's edge, and what its preview shows (item.peek).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { closeDocPages, docPage } from './doc-browser.mjs';
import { waitFor } from './jsdom-page.mjs';
import { renderDoc } from '../src/review-doc.mjs';
import { drawn } from './drawn.mjs';

after(() => closeDocPages());

const low = (id) => ({ id, kind: 'link', title: id, level: 'low', body: `${id} runs.`, target: { on: `links.${id}` } });
const doc = (extra = {}) => ({
  title: 'plan',
  pageTitle: 'Review: plan',
  groupHeads: { Reference: 'reference' },
  sections: [
    { key: 'story', title: 'Story', blocks: [{ block: 'prose', text: 'See {c1}.' }] },
    { key: 'r-components', group: 'Reference', title: 'Components', count: 1, blocks: [{ block: 'items', items: [{
      id: 'c1', kind: 'component', title: 'c1', edge: 'build', target: { on: 'components.c1' },
      fields: [{ label: 'Owns', value: ['a'], col: true }, { label: 'Does not', value: ['b'], col: true }, { label: 'Why separate', value: 'Because.' }],
      blocks: [{ block: 'prose', text: 'Grouped.', heading: 'auth' }, { block: 'fields', cols: true, fields: [{ label: 'Calls', value: ['x'] }, { label: 'Called by', value: 'nothing' }] }, { block: 'items', items: [low('inner')] }],
      peek: { tags: [{ text: 'service' }], text: 'Serves things.', body: 'It *serves*.', fields: [{ label: 'Owns', value: ['a'], col: true }], lines: ['3 cases'] },
    }] }] },
    { key: 'r-links', group: 'Reference', title: 'Links', count: 2, blocks: [{ block: 'items', items: [low('l1'), low('l2')] }] },
    { key: 'checks', group: 'Checks', title: 'Check results', blocks: [{ block: 'prose', text: 'No problems.' }] },
  ],
  ...extra,
});

test('the page title, and a headed group: one heading with its id, its sections as parts with counts', () => {
  const html = drawn(doc());
  assert.match(html, /<title>Review: plan<\/title>/);
  assert.match(html, /<h2 class="doc-group-head" id="reference">Reference<\/h2><section class="doc-section" id="section-r-components"/);
  assert.equal((html.match(/doc-group-head/g) || []).length, 2, 'once, in the markup and the style');
  assert.match(html, /<h3[^>]*>Components <small class="doc-count">1<\/small><\/h3>/);
  assert.match(html, /<h2[^>]*>Check results<\/h2>/, 'a group without a heading keeps its h2');
});

test('fields with col and a fields block with cols are drawn side by side; an item has its edge', () => {
  const html = drawn(doc());
  assert.match(html, /<div class="doc-cols"><div class="doc-col"><h5>Owns<\/h5><ul><li>a<\/li><\/ul><\/div><div class="doc-col"><h5>Does not<\/h5>/);
  assert.match(html, /<dl class="doc-fields"><dt>Why separate<\/dt>/);
  assert.match(html, /<div class="doc-cols"><div class="doc-col"><h5>Calls<\/h5>/);
  assert.match(html, /class="doc-item doc-component doc-edge-build"/);
  assert.match(html, /<h4 class="doc-block-heading">auth<\/h4><p>Grouped\.<\/p>/);
});

test('levels without collapse: no "show", and a low item keeps its body in every view', async () => {
  const shows = async (d) => {
    const p = await docPage(renderDoc(d));
    await waitFor(() => p.q('.view-ctl:not([hidden])'), { message: 'the contents never went live' });
    return p.d.querySelectorAll('.doc-show').length;
  };
  assert.ok(await shows(doc()) > 0, 'by default a low item outside the groups folds to its head');
  assert.equal(await shows(doc({ collapse: false })), 0);
  const html = drawn(doc({ collapse: false }));
  assert.match(html, /class="doc-item doc-link doc-lv"/);
});

test('an item with a peek previews as its head, the peek\'s tags in it, and the peek alone: one item, no folds', async () => {
  const p = await docPage(renderDoc(doc({ collapse: false })));
  const ref = p.q('a.ref[href="#component-c1"]');
  ref.focus();
  await waitFor(() => !p.q('[data-preview]').hidden, { message: 'focus never showed it' });
  const copy = p.q('[data-preview] .doc-peek-kind + *');
  assert.equal(copy.getAttribute('data-target'), 'on:components.c1');
  assert.deepEqual([...copy.querySelectorAll('.doc-head .doc-tag')].map((t) => t.textContent), ['service']);
  assert.equal(copy.querySelector('.doc-peek-text').textContent, 'Serves things.');
  assert.equal(copy.querySelector('.doc-col h5').textContent, 'Owns');
  assert.equal(copy.querySelector('.doc-peek-line').textContent, '3 cases');
  assert.match(copy.querySelector('.doc-peek-text + p').textContent, /It \*serves\*\./);
  assert.equal(copy.querySelectorAll('.doc-item').length, 0, 'no items inside');
  assert.equal(copy.querySelectorAll('details').length, 0, 'no folds');
  assert.doesNotMatch(copy.textContent, /Why separate|Calls/);
  assert.equal(p.q('[data-preview]').querySelectorAll('[id]').length, 0);
});

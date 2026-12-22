// An item shown in more than one place says where else: its own entry names
// the sections its copies are in, a copy the section of the full card, and an
// item inside a copy says nothing.
import assert from 'node:assert/strict';
import test from 'node:test';
import { copiesOf } from '../src/document-data.mjs';
import { documentOf, renderDoc } from '../src/review-doc.mjs';

const doc = {
  title: 'T',
  numbered: true,
  sections: [
    { key: 'story', title: 'Story', blocks: [{ block: 'items', items: [{ ref: 'a', compact: true }, { ref: 'a', compact: true }] }] },
    { key: 'more', title: 'More', blocks: [{ block: 'items', items: [{ ref: 'a' }] }] },
    { key: 'ref', title: 'Components', group: 'Reference', blocks: [{ block: 'items', items: [{ id: 'a', kind: 'component', title: 'alpha', body: 'Alpha.', blocks: [{ block: 'items', items: [{ ref: 'b' }] }] }, { id: 'b', kind: 'component', title: 'beta', body: 'Beta.' }] }] },
  ],
};

test('copiesOf: the sections each item is shown again in, once each, without its own', () => {
  const d = documentOf(doc);
  const copies = copiesOf(d);
  assert.deepEqual(copies.get('component-a'), ['section-story', 'section-more'].map((k) => d.sections.find((s) => s.dom.includes(k.split('-')[1])).dom));
  assert.equal(copies.has('component-b'), false, 'a copy in its own section is not elsewhere');
});

test('the page says it: "Also in section 1, section 2" on the full card, "Full card in Reference: Components" on each copy', () => {
  const html = renderDoc(doc, { bundle: '' });
  assert.match(html, /<p class="doc-also-in">Also in <a[^>]*>section 1<\/a>, <a[^>]*>section 2<\/a><\/p>/);
  assert.equal((html.match(/Full card in <a[^>]*>Reference: Components<\/a>/g) ?? []).length, 3);
});

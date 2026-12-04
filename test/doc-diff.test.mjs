import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareDocs } from '../src/doc-diff.mjs';
import { changesTags, renderDoc } from '../src/review-doc.mjs';

const doc = (items, text = 'Intro.') => ({
  title: 'T',
  sections: [{ key: 'api', title: 'API', text, blocks: [{ block: 'items', items }] }],
});

test('compareDocs: added, changed and removed items, and changed section text', () => {
  const old = doc([
    { kind: 'export', id: 'a', title: 'a', body: 'Runs one command.' },
    { kind: 'export', id: 'b', title: 'b', body: 'Same.' },
    { kind: 'export', id: 'gone', title: 'gone', code: true },
  ]);
  const now = doc([
    { kind: 'export', id: 'a', title: 'a', body: 'Runs many commands.' },
    { kind: 'export', id: 'b', title: 'b', body: 'Same.' },
    { kind: 'export', id: 'c', title: 'c' },
  ], 'New intro.');
  const cmp = compareDocs(old, now);
  assert.deepEqual(cmp.counts, { added: 1, changed: 1, removed: 1 });
  const a = cmp.items.find((i) => i.key === 'export:a');
  assert.equal(a.change, 'changed');
  assert.equal(a.dom, 'export-a');
  assert.deepEqual(a.fields[0].words.filter((w) => w[0] !== '='), [['-', 'one command.'], ['+', 'many commands.']]);
  assert.equal(cmp.items.find((i) => i.key === 'export:c').change, 'added');
  assert.deepEqual(cmp.gone.map((g) => g.key), ['export:gone']);
  assert.equal(cmp.sections[0].change, 'changed');
});

test('changesTags puts the comparison and the client in the page', () => {
  const html = renderDoc(doc([]), { bodyEnd: changesTags({ mode: 'server', source: 'last-commit', comparison: { items: [], gone: [], sections: [], counts: {} } }) });
  assert.match(html, /id="changes-data"/);
  assert.match(html, /What changed/);
  assert.equal(changesTags({ mode: 'static' }), '');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachVerdicts, compareDocs } from '../src/doc-diff.mjs';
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

test('changesTags puts the comparison in the page, marked as a ReviewDoc\'s, for the browser bundle to draw', () => {
  const html = renderDoc(doc([]), { bodyEnd: changesTags({ mode: 'server', source: 'last-commit', comparison: { items: [], gone: [], sections: [], counts: {} } }) });
  assert.match(html, /id="changes-data">\{"kind":"doc","mode":"server"/);
  assert.equal((html.match(/<script data-review-client>/g) || []).length, 1, 'the bundle is the one client');
  assert.equal(changesTags({ mode: 'static' }), '');
});

test('attachVerdicts: each verdict on its item or gone row, the rest elsewhere, the worst as the effect', () => {
  const old = doc([
    { kind: 'export', id: 'a', title: 'a', body: 'One.' },
    { kind: 'export', id: 'gone', title: 'gone' },
  ]);
  const now = doc([
    { kind: 'export', id: 'a', title: 'a', body: 'Two.' },
    { kind: 'export', id: 'c', title: 'c' },
  ]);
  const cmp = attachVerdicts(compareDocs(old, now), () => [
    { ref: 'a', verdict: 'check', why: 'its documented behaviour changed' },
    { ref: 'a', verdict: 'major', why: 'parameter x was removed' },
    { ref: 'gone', verdict: 'major', why: 'the export was removed' },
    { ref: 'c', verdict: 'minor', why: 'a new export' },
    { ref: 'schema.Role', verdict: 'check', why: 'Role changed' },
  ]);
  const a = cmp.items.find((i) => i.id === 'a');
  assert.deepEqual(a.breaking, { verdict: 'major', why: 'its documented behaviour changed; parameter x was removed' });
  assert.equal(cmp.items.find((i) => i.id === 'c').breaking.verdict, 'minor');
  assert.equal(cmp.gone[0].breaking.verdict, 'major');
  assert.deepEqual(cmp.verdictsElsewhere, [{ ref: 'schema.Role', verdict: 'check', why: 'Role changed' }]);
  assert.equal(cmp.effect, 'major');
  assert.equal(attachVerdicts(compareDocs(old, old), () => []).effect, 'none');
  const failed = attachVerdicts(compareDocs(old, now), () => { throw new Error('no schema'); });
  assert.equal(failed.verdictsError, 'no schema');
  assert.equal(failed.effect, undefined);
});

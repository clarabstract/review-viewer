import assert from 'node:assert/strict';
import test from 'node:test';
import { docAdapter, docTargets, renderDoc } from '../src/review-doc.mjs';

const doc = {
  title: 'Widgets',
  summary: 'Uses {make}.',
  sections: [
    { key: 'choices', title: 'Choices', blocks: [{ block: 'items', items: [{ id: 'c:limit', kind: 'provisional', title: 'LIMIT', target: { note: 'LIMIT' } }] }] },
    { key: 'exports', title: 'Exports', blocks: [
      { block: 'items', items: [{ id: 'make', kind: 'export', title: 'make', code: true, target: { on: 'make' } }] },
      { block: 'diagram', diagram: { kind: 'states', layers: [[{ id: 's:a', name: 'a' }], [{ id: 's:b', name: 'b' }]], conns: [{ key: 't1', from: 's:a', to: 's:b', label: 'go' }], caption: 'by {make}' } },
    ] },
  ],
};

test('targets: notes, items and sections', () => {
  const t = docTargets(doc);
  assert.deepEqual(t.notes.map((n) => [n.note, n.accepts]), [['LIMIT', ['verdict', 'comment']]]);
  assert.deepEqual(t.items.map((i) => [i.on, i.dom, i.accepts]), [['make', 'export-make', ['comment']]]);
  assert.deepEqual(t.walkthrough.map((w) => w.at), ['choices', 'exports']);
  assert.deepEqual(t.resolve('make'), { on: 'make' });
  assert.ok(t.resolve('nope').error);
});

test('page: markers, links and a state diagram', () => {
  const html = renderDoc(doc, { bodyEnd: '<!--end-->' });
  assert.match(html, /<aside [^>]*id="provisional-c-limit" data-target="note:LIMIT" data-accepts="verdict comment"/);
  assert.match(html, /<article [^>]*id="export-make" data-target="on:make" data-accepts="comment"/);
  assert.match(html, /data-target="at:exports" data-accepts="comment"><h2 data-target-head>/);
  assert.match(html, /<a class="ref" href="#export-make"><code>make<\/code><\/a>/);
  assert.match(html, /<svg class="map"[^>]*aria-label="State diagram"/);
  assert.match(html, /shape-state/);
  assert.match(html, /data-progress-after/);
  assert.match(html, /<!--end--><\/body>/);
});

test('docAdapter fills render, title and targets', () => {
  const a = docAdapter({ name: 'x', doc: (m) => ({ ...doc, title: m.title }) });
  const model = { title: 'T' };
  assert.equal(a.title(model), 'T');
  assert.equal(a.targets(model).items.length, 1);
  assert.throws(() => a.compare(), (e) => a.isLoadError(e));
});

test('detail control renders only when items carry levels', () => {
  assert.doesNotMatch(renderDoc(doc), /view-ctl" role="radiogroup"/);
  const leveled = { ...doc, sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', items: [{ id: 'a', kind: 'export', title: 'a', level: 'low', target: { on: 'a' } }] }] }] };
  const html = renderDoc(leveled);
  assert.match(html, /<nav class="toc-nav" aria-label="Contents"><div class="view-ctl" role="radiogroup" aria-label="Detail"/);
  assert.match(html, /data-attention="low"/);
});

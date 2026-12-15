// ReviewDoc diagrams: a map whose boxes stand for items (shape, level,
// note badge, preview, dimming), its key built from the encodings it uses
// with the document's labels, and a flow. The figures stay byte for byte
// what test/snapshots/diagrams.html holds (UPDATE_SNAPSHOTS=1 writes it
// afresh), and the page carries the map mapDiagram gives for the same boxes
// given as a planner gives them.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import test from 'node:test';
import { layoutGrid, mapDiagram } from '../src/diagrams.mjs';
import { documentOf, renderDoc } from '../src/review-doc.mjs';
import { loadPage, waitFor } from './jsdom-page.mjs';

const comp = (id, level, over = {}) => ({ id, kind: 'component', title: id, code: true, dom: `component-${id}`, level, target: { on: `components.${id}` }, ...over });
const LABELS = {
  arrows: 'calls: from the caller to what it calls', both: 'can change either way', frames: 'group', build: 'build', modify: 'modify', reuse: 'reuse',
  external: 'external', outside: 'outside the plan', high: 'rated Look', low: 'rated Skip', notes: 'has notes', dim: 'not in focus', key: 'Key',
};
const layers = [
  [{ id: 'web', shape: 'build', kind: 'ui', title: 'The page' }, { id: 'api', shape: 'modify', kind: 'service', title: 'The API', notes: { count: 2, href: '#note-a' } }],
  [{ id: 'db', shape: 'reuse', kind: 'store' }, { id: 'mail', shape: 'external', kind: 'service', peek: 'peek-mail' }, { id: 'outside:people', name: 'people' }],
];
const conns = [
  { key: 'c1', from: 'web', to: 'api', label: 'asks', both: true },
  { key: 'c2', from: 'api', to: 'db', label: '' },
  { key: 'c3', from: 'api', to: 'mail', label: 'sends' },
  { key: 'c4', from: 'outside:people', to: 'web', label: '' },
];
const groups = [{ title: 'Back end', items: ['db', 'mail'] }];
const doc = {
  title: 'Diagrams',
  sections: [
    { key: 'story', title: 'Story', dom: 'section-1', blocks: [
      { block: 'diagram', dom: 's1-b1', target: 'story.map-1', diagram: { kind: 'map', layers, conns, groups, highlight: ['web', 'api'], peek: true, legend: LABELS, label: 'The parts' } },
      { block: 'diagram', dom: 's1-b2', target: 'story.flow-1', diagram: { kind: 'flow', peek: true, label: 'Signing up', steps: [
        { from: { name: 'person' }, to: { ref: 'web' }, label: 'fills in the form' },
        { from: { ref: 'web' }, to: { ref: 'api' }, label: 'posts it' },
        { from: { ref: 'api' }, to: { ref: 'api' }, label: 'checks it twice over' },
        { from: { ref: 'api' }, to: { ref: 'mail', peek: 'peek-mail' }, label: 'sends a welcome' },
      ] } },
    ] },
    { key: 'ref', title: 'Reference', blocks: [{ block: 'items', items: [comp('web', 'high'), comp('api'), comp('db', 'low'), comp('mail')] }] },
  ],
};
const figures = (html) => html.match(/<figure class="doc-diagram">[\s\S]*?<\/figure>/g);

test('snapshot: the map and the flow', () => {
  const got = figures(renderDoc(doc)).join('\n') + '\n';
  const at = new URL('./snapshots/diagrams.html', import.meta.url);
  if (process.env.UPDATE_SNAPSHOTS || !existsSync(at)) {
    mkdirSync(new URL('./snapshots/', import.meta.url), { recursive: true });
    writeFileSync(at, got);
  }
  assert.equal(got, readFileSync(at, 'utf8').replace(/\r\n/g, '\n'));
});

const drawnIn = (d) => documentOf(d).sections[0].blocks.map((b) => b.drawn);

test('the page carries the map mapDiagram gives for the same boxes given the planner way, and the flow\'s steps', () => {
  const [map, flow] = drawnIn(doc);
  const cells = layers.map((row) => row.map((c) => (c.shape ? { id: c.id, key: c.id } : { ...c, outside: true })));
  const byKey = new Map(layers.flat().filter((c) => c.shape).map((c) => [c.id, { action: c.shape, kind: c.kind, purpose: c.title }]));
  const given = mapDiagram(layoutGrid(cells, conns, { groups }), {
    id: 's1-b1', label: 'The parts', componentsByKey: byKey, highlight: ['web', 'api'],
    noteCount: (k) => (k === 'api' ? 2 : 0), noteHref: () => '#note-a',
    peek: (k) => (k === 'mail' ? 'peek-mail' : `component-${k}`), level: (k) => ({ web: 'high', db: 'low' })[k],
  });
  const { legend, key, keyOpen, caption, ...same } = map;
  assert.deepEqual(same, given);
  assert.deepEqual(given, JSON.parse(JSON.stringify(given)), 'plain data');
  assert.deepEqual(flow, { kind: 'flow', label: 'Signing up', caption: null, steps: [
    { from: { name: 'person' }, to: { component: 'web', href: '#component-web', peek: 'component-web' }, label: 'fills in the form' },
    { from: { component: 'web', href: '#component-web', peek: 'component-web' }, to: { component: 'api', href: '#component-api', peek: 'component-api' }, label: 'posts it' },
    { from: { component: 'api', href: '#component-api', peek: 'component-api' }, to: { component: 'api', href: '#component-api', peek: 'component-api' }, label: 'checks it twice over' },
    { from: { component: 'api', href: '#component-api', peek: 'component-api' }, to: { component: 'mail', href: '#component-mail', peek: 'peek-mail' }, label: 'sends a welcome' },
  ] });
});

test('the key lists the encodings used, with the labels given, in a fold', () => {
  const [map] = figures(renderDoc(doc));
  const labels = [...map.matchAll(/<li><svg[\s\S]*?<\/svg>([^<]*)<\/li>/g)].map((m) => m[1]);
  assert.deepEqual(labels, ['calls: from the caller to what it calls', 'can change either way', 'group', 'build', 'modify', 'reuse', 'external', 'outside the plan', 'rated Look', 'rated Skip', 'has notes', 'not in focus']);
  assert.match(map, /^<figure class="doc-diagram"><details class="legend-key" open=""><summary>Key<\/summary><ul class="legend" aria-label="Legend">/);
  const plain = { ...doc, sections: [{ key: 's', title: 'S', blocks: [{ block: 'diagram', diagram: { kind: 'map', layers: [[{ id: 'a', shape: 'build' }]], conns: [], legend: { build: 'new', reuse: 'old' } } }] }] };
  assert.deepEqual([...figures(renderDoc(plain))[0].matchAll(/<\/svg>([^<]*)<\/li>/g)].map((m) => m[1]), ['new'], 'only what is used and labelled');
});

test('a box links to its item and has its level; without peek, no previews', () => {
  const [map] = figures(renderDoc(doc));
  assert.match(map, /<a href="#component-web" class="box lvl-high">/);
  assert.match(map, /<a href="#component-db" class="box lvl-low dim">/);
  assert.match(map, /<a href="#note-a" class="badge" aria-label="2 notes on api">/);
  const { web, api } = drawnIn(doc)[0].cells;
  assert.equal(web.peek, 'component-web');
  assert.deepEqual(api.notes, { count: 2, href: '#note-a', peek: 's1-b1-notes-api' });
  const quiet = { ...doc, sections: [{ ...doc.sections[0], blocks: [{ block: 'diagram', diagram: { kind: 'map', layers: [[{ id: 'web', shape: 'build' }]], conns: [] } }] }, doc.sections[1]] };
  assert.match(renderDoc(quiet), /<a href="#component-web" class="box lvl-high"><title>/);
  assert.equal(drawnIn(quiet)[0].cells.web.peek, undefined);
});

test('a flow with no steps says so', () => {
  const none = { title: 'x', sections: [{ key: 's', title: 'S', blocks: [{ block: 'diagram', diagram: { kind: 'flow', steps: [] } }] }] };
  assert.match(renderDoc(none), /<div class="diagram"><p class="empty">This flow has no steps\.<\/p><\/div>/);
});

test('live: the key folds below 700px and opens wider', async () => {
  for (const wide of [false, true]) {
    const { d } = loadPage(renderDoc(doc), { before: (w) => { w.matchMedia = (q) => ({ matches: /max-width: 700px/.test(q) ? !wide : wide, addEventListener() {}, removeEventListener() {} }); } });
    await waitFor(() => d.querySelector('[data-preview]'), { message: 'the page never went live' });
    await waitFor(() => d.querySelector('details.legend-key').open === wide, { message: `the key never ${wide ? 'opened' : 'folded'}` });
  }
});

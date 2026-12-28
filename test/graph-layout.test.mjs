// A map nobody has laid out: every box and arrow is there, arrows start and
// end on their boxes, and none goes through another box.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutGraph } from '../src/graph-layout.mjs';
import { TARGET_W, segmentCrossesBox } from '../src/map-layout.mjs';
import { diagramData } from '../src/review-doc.mjs';

// tiers of boxes, each calling some of the next ones, or of the one after
function tiered(sizes, seed) {
  let s = seed;
  const rnd = (n) => { s = (s * 16807) % 2147483647; return s % n; };
  const tiers = sizes.map((n, t) => Array.from({ length: n }, (_, i) => `tier-${t}-component-${i}`));
  const conns = [];
  tiers.slice(0, -1).forEach((tier, t) => tier.forEach((from) => {
    for (let k = 0; k < 3; k++) {
      const next = tiers[t + 1 + (rnd(4) === 0 && t + 2 < tiers.length ? 1 : 0)];
      conns.push({ key: `c${conns.length}`, from, to: next[rnd(next.length)] });
    }
  }));
  return { cells: tiers.flat().map((id) => ({ id })), conns };
}
const onEdge = (p, b) => {
  const inX = p.x >= b.x - 0.5 && p.x <= b.x + b.w + 0.5;
  const inY = p.y >= b.y - 0.5 && p.y <= b.y + b.h + 0.5;
  return inX && inY && [p.x - b.x, b.x + b.w - p.x, p.y - b.y, b.y + b.h - p.y].some((d) => Math.abs(d) < 0.5);
};
function check({ cells, conns }) {
  const l = layoutGraph(cells, conns);
  assert.equal(l.boxes.size, cells.length);
  assert.equal(l.routes.length, conns.length);
  const boxes = [...l.boxes.values()];
  for (const b of boxes) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= l.width + 0.5 && b.y + b.h <= l.height + 0.5, `${b.id} is on the map`);
  for (const r of l.routes) for (const p of r.points) assert.ok(p.x >= 5 && p.y >= 5 && p.x <= l.width - 5 && p.y <= l.height - 5, `${r.key} is on the map, with room for its line`);
  const starts = new Set();
  for (const r of l.routes) {
    assert.ok(onEdge(r.points[0], l.boxes.get(r.from)), `${r.key} starts on ${r.from}`);
    assert.ok(onEdge(r.points.at(-1), l.boxes.get(r.to)), `${r.key} ends on ${r.to}`);
    const end = `${Math.round(r.points.at(-1).x)},${Math.round(r.points.at(-1).y)}`;
    assert.ok(!starts.has(end), `${r.key} ends where another arrow does`);
    starts.add(end);
    for (const b of boxes) {
      if (b.id === r.from || b.id === r.to) continue;
      r.points.slice(1).forEach((q, i) => assert.ok(!segmentCrossesBox(r.points[i], q, b), `${r.key} goes through ${b.id}`));
    }
  }
  return l;
}

test('few or many boxes, with arrows that skip a rank: none goes through a box, and no two end in one place', () => {
  assert.ok(check(tiered([1, 3, 2], 5)).width <= TARGET_W);
  for (const seed of [1, 7, 42, 99]) for (const sizes of [[5, 8, 8, 5], [1, 12, 3], [3, 3, 3, 3, 3, 3]]) check(tiered(sizes, seed));
});

test('a ring, a pair that call each other, and boxes in parts that nothing joins', () => {
  const cells = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
  check({ cells, conns: [{ key: 'ab', from: 'a', to: 'b' }, { key: 'bc', from: 'b', to: 'c' }, { key: 'ca', from: 'c', to: 'a' }, { key: 'de', from: 'd', to: 'e' }, { key: 'ed', from: 'e', to: 'd' }] });
});

test('an arrow that goes round the outside of the boxes is on the map too', () => {
  const cells = ['hub', 'a', 'b', 'c', 'd'].map((id) => ({ id }));
  const pairs = [...['a', 'b', 'c', 'd'].flatMap((x) => [['hub', x], [x, 'hub']]), ['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a']];
  check({ cells, conns: pairs.map(([from, to]) => ({ key: `${from}-${to}`, from, to })) });
});

test('an arrow to itself or to nothing is left out, and no arrows at all is fine', () => {
  const l = layoutGraph([{ id: 'a' }, { id: 'b' }], [{ key: 'aa', from: 'a', to: 'a' }, { key: 'ax', from: 'a', to: 'x' }]);
  assert.deepEqual([l.routes.length, l.boxes.size], [0, 2]);
});

test('a graph as the page carries it: an arrow with a `ref` on the page links to it, another does not', () => {
  const links = new Map([['connection:ab', { dom: 'connection-ab' }], ['component:a', { dom: 'component-a' }]]);
  const boxes = [{ id: 'a', shape: 'build', ref: 'component:a' }, { id: 'b', name: 'Outside' }];
  const { kind, layout, cells } = diagramData({ kind: 'graph', boxes, conns: [{ key: 'ab', ref: 'connection:ab', from: 'a', to: 'b' }, { key: 'ba', ref: 'connection:gone', from: 'b', to: 'a' }] }, 'g', { links });
  assert.equal(kind, 'map');
  assert.deepEqual(layout.routes.map((r) => r.href), ['#connection-ab', undefined]);
  assert.equal(cells.a.href, '#component-a');
  assert.deepEqual(layout.boxes.map((b) => [b.name, b.outside]), [['a', undefined], ['Outside', true]]);
});

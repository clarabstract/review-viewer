// Lays out boxes and the arrows between them when nobody has said which row
// each box goes in (map-layout.mjs is for when somebody has). dagre puts the
// boxes in ranks, so arrows mostly run one way, and finds each arrow a way
// between them; the arrows are drawn here. The result has layoutGrid's shape,
// so a map draws it the same way.

import dagre from '@dagrejs/dagre';
import { NAME_LINE, TARGET_W, fmt, nameLines, nameWidth } from './map-layout.mjs';

const NAME_MAX = 190; // a name wider than this goes on two lines
const MARGIN = 20; // room for the marks on a box's corners
const END_GAP = 14; // the most between two arrows on one side of a box
const END_MIN = 9; // the least, where the box can grow to give it
const END_PAD = 12; // how far an arrow's end keeps from a corner
const CURVE_STEPS = 12;

// `along`: the axis the ranks follow each other on; `size`: a box's extent on it; `across`, `span`: the other.
const DIRECTIONS = {
  TB: { along: 'y', size: 'h', across: 'x', span: 'w', spacing: { nodesep: 36, edgesep: 16, ranksep: 90 } },
  LR: { along: 'x', size: 'w', across: 'y', span: 'h', spacing: { nodesep: 26, edgesep: 14, ranksep: 120 } },
};

function sized(c, conns, { span }) {
  const names = nameLines(c.name ?? c.id, NAME_MAX);
  const box = { names, w: Math.max(130, Math.ceil(nameWidth(names))), h: (c.outside ? 40 : 56) + NAME_LINE * (names.length - 1) };
  // room for the arrows on its busier side
  const ends = Math.max(conns.filter((x) => x.from === c.id).length, conns.filter((x) => x.to === c.id).length);
  return { ...box, [span]: Math.max(box[span], (ends - 1) * END_MIN + 2 * END_PAD) };
}

// An arrow's ends sit on the sides that face the other rank, spread along
// them in the order of where the arrows go, so each can be told apart and
// pointed at. Sets `start` and `end` of each route: how far across it leaves and arrives.
function spreadEnds(routes, boxes, { along, across, span }) {
  const sides = new Map();
  for (const r of routes) {
    const [a, b] = [boxes.get(r.from), boxes.get(r.to)];
    const forward = a[along] < b[along];
    const next = r.via[0]?.at ?? b[across] + b[span] / 2;
    const last = r.via.at(-1)?.at ?? a[across] + a[span] / 2;
    for (const [box, side, end, towards] of [[a, forward, 'start', next], [b, !forward, 'end', last]]) {
      const key = `${box.id}|${side}`;
      if (!sides.has(key)) sides.set(key, { box, ends: [] });
      sides.get(key).ends.push({ r, end, towards });
    }
  }
  for (const { box, ends } of sides.values()) {
    const gap = Math.min(END_GAP, (box[span] - 2 * END_PAD) / Math.max(1, ends.length - 1));
    ends.sort((p, q) => p.towards - q.towards);
    ends.forEach(({ r, end }, i) => { r[end] = box[across] + box[span] / 2 + (i - (ends.length - 1) / 2) * gap; });
  }
}

// The path through `places`: a curve across each gap between ranks, and
// straight past the boxes of a rank it goes through. A curve stays between the places it joins.
function pathOf(places, { along, across }) {
  const stops = places.map((p) => [p[along], p[across]]);
  const at = ([m, c]) => ({ [along]: m, [across]: c });
  const xy = (p) => `${fmt(p.x)} ${fmt(p.y)}`;
  const points = [at(stops[0])];
  let d = `M${xy(points[0])}`;
  for (let i = 0; i + 1 < stops.length; i++) {
    const [[m0, c0], [m1, c1]] = [stops[i], stops[i + 1]];
    if (Math.abs(c0 - c1) < 0.5) {
      d += ` L${xy(at(stops[i + 1]))}`;
      points.push(at(stops[i + 1]));
      continue;
    }
    const mid = (m0 + m1) / 2;
    d += ` C${xy(at([mid, c0]))} ${xy(at([mid, c1]))} ${xy(at(stops[i + 1]))}`;
    for (let k = 1; k <= CURVE_STEPS; k++) {
      const t = k / CURVE_STEPS;
      const u = 1 - t;
      points.push(at([u ** 3 * m0 + 3 * u * t * mid + t ** 3 * m1, (u ** 3 + 3 * u * u * t) * c0 + (3 * u * t * t + t ** 3) * c1]));
    }
  }
  return { d, points };
}

// dagre sizes the map for its boxes; an arrow's way round them can go past
// that. Moves everything so that boxes and arrows have the margin on every side.
function fitted(boxes, routes) {
  const all = [...[...boxes.values()].flatMap((b) => [b, { x: b.x + b.w, y: b.y + b.h }]), ...routes.flatMap((r) => r.stops)];
  const range = (axis) => all.reduce(([lo, hi], p) => [Math.min(lo, p[axis]), Math.max(hi, p[axis])], [Infinity, -Infinity]);
  const [[left, right], [top, bottom]] = all.length ? [range('x'), range('y')] : [[0, 0], [0, 0]];
  const move = (p) => { p.x += MARGIN - left; p.y += MARGIN - top; };
  for (const b of boxes.values()) move(b);
  for (const r of routes) r.stops.forEach(move);
  return { width: right - left + 2 * MARGIN, height: bottom - top + 2 * MARGIN };
}

function layoutIn(rankdir, cells, conns) {
  const dir = DIRECTIONS[rankdir];
  const { along, size, across } = dir;
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir, marginx: MARGIN, marginy: MARGIN, ...dir.spacing });
  const boxes = new Map(cells.map((c) => [c.id, { id: c.id, key: c.id, name: c.name ?? c.id, outside: Boolean(c.outside), lines: [], ...sized(c, conns, dir) }]));
  for (const b of boxes.values()) g.setNode(b.id, { width: b.w, height: b.h });
  for (const c of conns) g.setEdge(c.from, c.to, {}, c.key);
  dagre.layout(g);
  // where each rank starts and ends
  const ranks = new Map();
  for (const b of boxes.values()) {
    const { x, y, rank } = g.node(b.id);
    Object.assign(b, { x: x - b.w / 2, y: y - b.h / 2, nameLines: b.names });
    const r = ranks.get(rank) ?? { from: Infinity, to: -Infinity };
    ranks.set(rank, { from: Math.min(r.from, b[along]), to: Math.max(r.to, b[along] + b[size]) });
  }
  const routes = conns.map((c) => {
    // dagre's points between the ends: those within a rank are where the arrow goes past its boxes
    const between = g.edge({ v: c.from, w: c.to, name: c.key }).points.slice(1, -1);
    const via = between.flatMap((p) => {
      const rank = [...ranks.values()].find((r) => p[along] > r.from && p[along] < r.to);
      return rank ? [{ rank, at: p[across] }] : [];
    });
    return { key: c.key, keys: [c.key], from: c.from, to: c.to, label: '', both: Boolean(c.both), via };
  });
  spreadEnds(routes, boxes, dir);
  const stopped = routes.map(({ via, start, end, ...r }) => {
    const [a, b] = [boxes.get(r.from), boxes.get(r.to)];
    const forward = a[along] < b[along];
    const stops = [
      [forward ? a[along] + a[size] : a[along], start],
      ...via.flatMap(({ rank, at }) => (forward ? [[rank.from, at], [rank.to, at]] : [[rank.to, at], [rank.from, at]])),
      [forward ? b[along] : b[along] + b[size], end],
    ].map(([m, c]) => ({ [along]: m, [across]: c }));
    return { ...r, stops };
  });
  return {
    ...fitted(boxes, stopped),
    frames: new Map(),
    boxes,
    routes: stopped.map(({ stops, ...r }) => ({ ...r, ...pathOf(stops, dir) })),
  };
}

// cells: [{ id, name?, outside? }]; conns: [{ key, from, to, both? }] between
// their ids. An arrow from a box to itself, or to one that isn't there, is
// left out. Ranks go down the page where they fit its width; else across it,
// where a rank of many boxes makes the map longer and not wider.
export function layoutGraph(cells, conns) {
  const ids = new Set(cells.map((c) => c.id));
  const live = conns.filter((c) => c.from !== c.to && ids.has(c.from) && ids.has(c.to));
  const down = layoutIn('TB', cells, live);
  if (down.width <= TARGET_W) return down;
  const across = layoutIn('LR', cells, live);
  return across.width < down.width ? across : down;
}

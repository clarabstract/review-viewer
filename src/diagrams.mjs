// What a component map, a decision chart and a sequence flow are drawn from,
// as plain data: the page carries it, and ComponentMap, DecisionChart and
// SequenceFlow (src/doc/Diagrams.jsx) draw it. Where things go on a map or a
// chart is decided in map-layout.mjs and decision-layout.mjs, on the server; a
// flow is laid out from its steps where it is drawn.

import { layoutDecision } from './decision-layout.mjs';
import { layoutGrid, segmentCrossesBox, spreadVerticals } from './map-layout.mjs';

export { layoutGrid, segmentCrossesBox, spreadVerticals };

// ---- Map -----------------------------------------------------------------

const round = (n) => Math.round(n * 1000) / 1000;
// the properties named that have a value
const some = (from, keys) => Object.fromEntries(keys.filter((k) => from[k] || from[k] === 0).map((k) => [k, typeof from[k] === 'number' ? round(from[k]) : from[k]]));
const AREA = ['x', 'y', 'w', 'h'];

// layoutGrid's result as plain data, with only what is drawn.
// `edgeHref(key)`: where the arrow of one connection links to, if anywhere; one drawn for several links nowhere.
const plainLayout = ({ width, height, frames, boxes, routes }, edgeHref = () => null) => {
  const hrefOf = (r) => (r.keys.length === 1 ? edgeHref(r.keys[0]) : null);
  return {
    width: round(width),
    height: round(height),
    frames: [...frames.values()].map((f) => some(f, ['id', 'title', 'members', ...AREA])),
    boxes: [...boxes.values()].map((b) => ({ ...some(b, ['id', 'name', 'outside', ...AREA]), ...(b.nameLines?.length > 1 ? { names: b.nameLines } : {}), lines: b.lines })),
    routes: routes.map((r) => ({
      ...some(r, ['keys', 'from', 'to', 'both', 'd', 'label']),
      points: r.points.map((p) => some(p, ['x', 'y'])),
      ...(hrefOf(r) ? { href: hrefOf(r) } : {}),
      ...(r.label ? { labelAt: { ...some(r.labelAt, ['x', 'y']), box: some(r.labelAt.box, AREA) } } : {}),
    })),
  };
};

// A map as data, from layoutGrid's result:
//
//   { kind: 'map', label, states?, highlight: [box id],
//     layout: { width, height, frames, boxes, routes },
//     cells: { [box id]: { shape, kind?, about?, level?, href, peek?, notes?: { count, href, peek } } } }
//
// `cells` has the boxes for items, not the plain ones. ctx: { id,
// componentsByKey: Map of { action, kind, purpose }, highlight?: [key],
// noteCount(key), noteHref?(key) (else #<id>-notes), peek?(key) (the element
// id the box previews), level?(key), href?(key) (else #component-<key>), edgeHref?(connection key), label?, states? }
export function mapDiagram(layout, ctx) {
  const cells = {};
  for (const { key, outside } of layout.boxes.values()) {
    if (outside) continue;
    const c = ctx.componentsByKey.get(key) ?? {};
    const count = ctx.noteCount(key);
    cells[key] = {
      ...some({ shape: c.action && String(c.action), kind: c.kind, about: c.purpose, level: ctx.level?.(key), peek: ctx.peek?.(key) }, ['shape', 'kind', 'about', 'level', 'peek']),
      href: ctx.href?.(key) ?? `#component-${key}`,
      ...(count ? { notes: { count, href: ctx.noteHref?.(key) ?? `#${ctx.id}-notes`, peek: `${ctx.id}-notes-${key}` } } : {}),
    };
  }
  return { kind: 'map', label: ctx.label ?? 'Component map', ...(ctx.states ? { states: true } : {}), highlight: [...(ctx.highlight ?? [])], layout: plainLayout(layout, ctx.edgeHref), cells };
}

// ---- Decision chart ------------------------------------------------------

// A decision chart as data, laid out (layoutDecision says what `questions` and
// `outcomes` are): { kind: 'decision', label, layout, questions: [box id] },
// the other boxes being outcomes.
export function decisionDiagram({ questions = [], outcomes = [], label }) {
  const layout = plainLayout(layoutDecision({ questions, outcomes }));
  const drawn = new Set(layout.boxes.map((b) => b.id));
  return { kind: 'decision', label: label ?? 'Decision chart', layout, questions: questions.map((q) => q.id).filter((id) => drawn.has(id)) };
}

// ---- Flow ----------------------------------------------------------------

const LABEL_W = 6.1;

// Where a flow's parts go. `steps`: [{ from, to, label }], each end { component } (an item) or { name }.
export function layoutFlow(steps) {
  const key = (p) => (p.component ? `c:${p.component}` : `n:${p.name}`);
  const order = [];
  const index = new Map();
  for (const s of steps) {
    for (const p of [s.from, s.to]) {
      if (!index.has(key(p))) {
        index.set(key(p), order.length);
        order.push(p);
      }
    }
  }
  const title = (p) => p.component ?? p.name;
  // a long head or label goes on two lines, so the flow stays narrow enough to read
  const iconW = (p) => (p.component ? HEAD_ICON : 0);
  const heads = order.map((p) => (title(p).length * HEAD_W + iconW(p) + 24 > HEAD_MAX ? splitInTwo(title(p), true) : [title(p)]));
  const hw = heads.map((ls, i) => Math.max(110, Math.max(...ls.map((l) => l.length)) * HEAD_W + iconW(order[i]) + 24));
  const headH = heads.some((ls) => ls.length > 1) ? 32 + HEAD_LINE : 32;
  const labels = steps.map((s) => wrapLabel(s.label));
  const gaps = order.slice(1).map((_, i) => Math.max(120, hw[i] / 2 + hw[i + 1] / 2 + 20));
  let tail = 40;
  steps.forEach((s, n) => {
    const i = index.get(key(s.from));
    const j = index.get(key(s.to));
    const need = Math.max(...labels[n].map((l) => l.length)) * LABEL_W + 28;
    if (i === j) {
      if (i < gaps.length) gaps[i] = Math.max(gaps[i], need + 40);
      else tail = Math.max(tail, need + 40);
    } else {
      const lo = Math.min(i, j);
      const hi = Math.max(i, j);
      const have = gaps.slice(lo, hi).reduce((a, b) => a + b, 0);
      if (have < need) gaps[lo] += need - have;
    }
  });
  const left = hw[0] / 2 + 16;
  const xs = [left];
  gaps.forEach((g) => xs.push(xs[xs.length - 1] + g));
  const width = xs[xs.length - 1] + Math.max(hw[hw.length - 1] / 2 + 16, tail);
  // each step is 46 high, plus a line for a label on two
  const top = 50 + headH;
  const ys = [];
  let y = top;
  for (const ls of labels) {
    y += LABEL_LINE * (ls.length - 1);
    ys.push(y);
    y += 46;
  }
  const height = y - 46 + 60;
  return { order, xs, hw, heads, headH, labels, ys, width, height, top, index, key, title };
}

export const HEAD_W = 7.8;
export const HEAD_ICON = 19; // a component head's icon and the space after it
const HEAD_MAX = 150; // a head wider than this goes on two lines
export const HEAD_LINE = 15;
const LABEL_MAX = 20; // characters; a longer step label goes on two lines
export const LABEL_LINE = 14;

// A step label on one line up to LABEL_MAX characters, else on two or three
// lines of about even length, broken at spaces.
function wrapLabel(s) {
  if (s.length <= LABEL_MAX) return [s];
  const n = Math.min(3, Math.ceil(s.length / LABEL_MAX));
  const target = Math.ceil(s.length / n);
  const lines = [];
  let line = '';
  for (const w of s.split(/\s+/)) {
    if (line && (line + ' ' + w).length > target + 3 && lines.length < n - 1) {
      lines.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  lines.push(line);
  return lines;
}

// Splits at the space (or, for a name, the hyphen) nearest the middle.
function splitInTwo(s, isName) {
  let best = null;
  for (let i = 1; i < s.length - 1; i++) {
    if (s[i] !== ' ' && !(isName && s[i] === '-')) continue;
    const a = s[i] === '-' ? s.slice(0, i + 1) : s.slice(0, i);
    const b = s.slice(i + 1);
    const longest = Math.max(a.length, b.length);
    if (!best || longest < best.longest) best = { lines: [a, b], longest };
  }
  return best ? best.lines : [s];
}

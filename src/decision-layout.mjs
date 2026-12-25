// Where a decision chart's questions and outcomes go: rows and columns worked
// out from the answers, then laid out and routed as a map is (map-layout.mjs).
//
// The first question is at the top left. Of a question's two answers one goes
// on down, under it, and the other goes to its right: an outcome goes to the
// right and more questions go down, so a run of checks reads straight down
// with what each one can end in beside it. What several answers lead to is
// drawn once, beside or under the last of them.

import { layoutGrid } from './map-layout.mjs';

const BOX_W = 230;
const ROW_GAP = 60;
const CHAR_W = 6.9; // the page's sans at 13px, on average
const PAD = 28;

// The answers a question can have, in order.
export const ANSWERS = ['yes', 'no'];

// A text on as many lines as it takes: nothing of a question is cut short.
function linesOf(text, width) {
  const max = Math.floor((width - PAD) / CHAR_W);
  const lines = [];
  for (const word of String(text ?? '').split(/\s+/).filter(Boolean)) {
    const last = lines.length - 1;
    if (last >= 0 && `${lines[last]} ${word}`.length <= max) lines[last] += ` ${word}`;
    else lines.push(word);
  }
  return lines.length ? lines : [''];
}

// What is wrong with a chart, as { at, text }, `at` the id it is about
// (null for the whole chart):
// answers that lead nowhere, what no answer leads to, and loops.
// `questions`: [{ id, ask, yes, no }], the first the start; `outcomes`: [{ id, text }].
export function decisionProblems({ questions = [], outcomes = [] }) {
  if (!questions.length) return [{ at: null, text: 'it has no questions' }];
  const out = [];
  const byId = new Map();
  for (const x of [...questions, ...outcomes]) {
    if (byId.has(x.id)) out.push({ at: x.id, text: `"${x.id}" is used twice` });
    else byId.set(x.id, x);
  }
  for (const q of questions) {
    for (const a of ANSWERS) {
      if (!q[a]) out.push({ at: q.id, text: `"${q.id}" has no ${a}` });
      else if (!byId.has(q[a])) out.push({ at: q.id, text: `the ${a} of "${q.id}" goes to "${q[a]}", which is not a question or an outcome here` });
    }
    if (q.yes && q.yes === q.no) out.push({ at: q.id, text: `both answers of "${q.id}" go to "${q.yes}", so it decides nothing` });
  }
  const { reached, back } = walk(questions, byId);
  for (const { from, answer, to } of back) out.push({ at: from, text: `the ${answer} of "${from}" goes back to "${to}": a decision chart can't loop` });
  for (const id of byId.keys()) if (!reached.has(id)) out.push({ at: id, text: `no answer leads to "${id}", so it is not drawn` });
  return out;
}

// From the first question: what its answers reach, the answers that go back
// to a question on the way to them, and the rest, each { from, answer, to }.
function walk(questions, byId) {
  const reached = new Set();
  const open = new Set();
  const back = [];
  const answers = [];
  const visit = (id) => {
    reached.add(id);
    open.add(id);
    for (const answer of ANSWERS) {
      const to = byId.get(id)[answer];
      if (!to || !byId.has(to)) continue;
      const step = { from: id, answer, to };
      if (open.has(to)) back.push(step);
      else {
        answers.push(step);
        if (!reached.has(to)) visit(to);
      }
    }
    open.delete(id);
  };
  if (questions.length) visit(questions[0].id);
  return { reached, back, answers };
}

// The chart laid out: layoutGrid's result, its boxes named by the ids. What
// decisionProblems reports is left out, and the rest drawn.
export function layoutDecision({ questions = [], outcomes = [] }) {
  const asked = new Map(questions.map((q) => [q.id, q]));
  const byId = new Map([...outcomes.map((o) => [o.id, o]), ...asked]);
  const { answers } = walk(questions, byId);
  const outOf = (id) => answers.filter((a) => a.from === id);

  // how many answers it takes at most to get to each, and the last question on the way
  const depth = new Map(questions.length ? [[questions[0].id, 0]] : []);
  const under = new Map();
  for (let more = true; more; ) {
    more = false;
    for (const a of answers) {
      const d = (depth.get(a.from) ?? 0) + 1;
      if (d <= (depth.get(a.to) ?? -1)) continue;
      depth.set(a.to, d);
      under.set(a.to, a.from);
      more = true;
    }
  }

  // a question and what is placed with it, as [{ id, row, col }] from its own cell
  const place = (id) => {
    const parts = outOf(id).filter((a) => under.get(a.to) === id).filter((a, i, all) => all.findIndex((b) => b.to === a.to) === i).map((a) => ({ asks: asked.has(a.to), cells: place(a.to) }));
    // down: more questions before an outcome, the longer way before the shorter, yes before no
    parts.sort((a, b) => b.asks - a.asks || b.cells.length - a.cells.length);
    // one outcome alone goes to the right, unless both answers end here
    const [down, side] = parts.length === 1 && !parts[0].asks && outOf(id).length > 1 ? [null, parts[0]] : parts;
    const cells = [{ id, row: 0, col: 0 }];
    if (down) cells.push(...down.cells.map((c) => ({ ...c, row: c.row + 1 })));
    if (side) {
      const taken = new Set(cells.map((c) => `${c.row},${c.col}`));
      let right = 1;
      while (side.cells.some((c) => taken.has(`${c.row},${c.col + right}`))) right += 1;
      cells.push(...side.cells.map((c) => ({ ...c, col: c.col + right })));
    }
    return cells;
  };

  const cells = questions.length ? place(questions[0].id) : [];
  const rows = [];
  for (const { id, row, col } of cells) {
    const { ask, text } = byId.get(id);
    (rows[row] ??= [])[col] = { id, outside: true, name: asked.has(id) ? ask : text, nameLines: linesOf(asked.has(id) ? ask : text, BOX_W) };
  }
  const conns = answers.map((a) => ({ key: `${a.from}.${a.answer}`, from: a.from, to: a.to, label: a.answer }));
  return layoutGrid(rows.map((r) => Array.from(r, (c) => c ?? null)), conns, { boxW: BOX_W, rowGap: ROW_GAP });
}

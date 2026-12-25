// Decision charts: where questions and outcomes go, what is wrong with one,
// and how one is drawn (src/decision-layout.mjs, DecisionChart in src/doc/Diagrams.jsx).
import assert from 'node:assert/strict';
import test from 'node:test';
import { decisionProblems, layoutDecision } from '../src/decision-layout.mjs';
import { segmentCrossesBox } from '../src/map-layout.mjs';
import { documentOf, renderDoc } from '../src/review-doc.mjs';

const q = (id, yes, no, ask = `Is it ${id}?`) => ({ id, ask, yes, no });
const o = (...ids) => ids.map((id) => ({ id, text: `ends in ${id}` }));
const at = (lay) => Object.fromEntries([...lay.boxes.values()].map((b) => [b.id, [b.row, b.col]]));

test('a run of checks goes straight down, each outcome beside its question, and a shared one beside the last', () => {
  const lay = layoutDecision({ questions: [q('a', 'b', 'again'), q('b', 'c', 'again'), q('c', 'in', 'refused')], outcomes: o('again', 'refused', 'in') });
  assert.deepEqual(at(lay), { a: [0, 0], b: [1, 0], again: [1, 1], c: [2, 0], refused: [2, 1], in: [3, 0] });
  assert.deepEqual(lay.routes.map((r) => [r.from, r.label, r.to]).sort(), [['a', 'no', 'again'], ['a', 'yes', 'b'], ['b', 'no', 'again'], ['b', 'yes', 'c'], ['c', 'no', 'refused'], ['c', 'yes', 'in']]);
});

test('the answer that asks more goes down, whichever it is, and a branch to the right keeps clear of what is under it', () => {
  assert.deepEqual(at(layoutDecision({ questions: [q('a', 'x', 'b'), q('b', 'x2', 'y')], outcomes: o('x', 'x2', 'y') })), { a: [0, 0], x: [0, 1], b: [1, 0], x2: [2, 0], y: [1, 1] });
  const both = at(layoutDecision({ questions: [q('a', 'b', 'c'), q('b', 'd', 'x'), q('d', 'y', 'z'), q('c', 'v', 'w')], outcomes: o('x', 'y', 'z', 'v', 'w') }));
  assert.equal(new Set(Object.values(both).map(String)).size, 9, 'no two in one place');
  assert.deepEqual([both.b, both.c], [[1, 0], [0, 2]]);
});

test('the whole of a long question is shown', () => {
  const ask = 'Does it name a workspace this person still belongs to, one that has not been closed, archived or handed to somebody else since they last signed in?';
  const box = layoutDecision({ questions: [q('a', 'x', 'y', ask)], outcomes: o('x', 'y') }).boxes.get('a');
  assert.equal(box.nameLines.join(' '), ask);
  assert.ok(box.h >= 40 + 16 * (box.nameLines.length - 1));
});

test('any chart: every answer is drawn, clear of every other box', () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let t = 0; t < 300; t++) {
    const count = 1 + rnd(8);
    const ends = o('x', 'y', 'z');
    const to = (i) => (i + 1 < count && rnd(2) ? `q${i + 1 + rnd(count - i - 1)}` : ends[rnd(3)].id);
    const chart = { questions: Array.from({ length: count }, (_, i) => q(`q${i}`, to(i), to(i))), outcomes: ends };
    const lay = layoutDecision(chart);
    for (const id of lay.boxes.keys()) for (const a of ['yes', 'no']) {
      const asked = chart.questions.find((x) => x.id === id);
      if (asked) assert.ok(lay.routes.some((r) => r.from === id && r.label === a && r.to === asked[a]), JSON.stringify(chart));
    }
    for (const r of lay.routes) for (const b of lay.boxes.values()) {
      if (b.id !== r.from && b.id !== r.to) assert.ok(!r.points.some((p, i) => i && segmentCrossesBox(r.points[i - 1], p, b)), JSON.stringify(chart));
    }
  }
});

test('what is wrong is said, and the rest still drawn', () => {
  const said = (questions, outcomes) => decisionProblems({ questions, outcomes }).map((p) => p.text);
  assert.deepEqual(said([q('a', 'x', 'y')], o('x', 'y')), []);
  const bad = { questions: [q('a', 'b', 'nowhere'), q('b', 'a', ''), q('c', 'x', 'x')], outcomes: o('x', 'c') };
  assert.deepEqual(said(bad.questions, bad.outcomes), [
    '"c" is used twice',
    'the no of "a" goes to "nowhere", which is not a question or an outcome here',
    '"b" has no no',
    'both answers of "c" go to "x", so it decides nothing',
    'the yes of "b" goes back to "a": a decision chart can\'t loop',
    'no answer leads to "c", so it is not drawn',
    'no answer leads to "x", so it is not drawn',
  ]);
  assert.deepEqual(at(layoutDecision(bad)), { a: [0, 0], b: [1, 0] });
  assert.equal(layoutDecision({}).boxes.size, 0);
});

test('on the page: questions and outcomes told apart, each arrow with its answer, and an empty chart says so', () => {
  const doc = (diagram) => ({ title: 'x', sections: [{ key: 's', title: 'S', blocks: [{ block: 'diagram', diagram }] }] });
  const chart = { kind: 'decision', questions: [q('a', 'x', 'y')], outcomes: o('x', 'y'), label: 'Who gets in', caption: 'The check.' };
  const { drawn } = documentOf(doc(chart)).sections[0].blocks[0];
  assert.deepEqual([drawn.kind, drawn.label, drawn.caption, drawn.questions], ['decision', 'Who gets in', 'The check.', ['a']]);
  const html = renderDoc(doc(chart));
  assert.match(html, /<svg class="decision" role="group" aria-label="Who gets in"/);
  assert.equal(html.match(/class="shape shape-question"/g).length, 1);
  assert.match(html, /<title>Is it a\? yes: ends in x<\/title>/);
  assert.match(renderDoc(doc({ kind: 'decision' })), /This chart has no questions\./);
});

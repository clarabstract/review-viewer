// "Cases checked" ticks live in review/ticks.yaml, a record of their own: the
// server joins them into the answers it serves and splits a save back into the
// two files. Ticks an older version saved in answers.yaml move there once.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { dropGoneTicks, joinTicks, moveTicks, readReview, splitTicks, updateReview } from '../src/review-files.mjs';
import { docAdapter } from '../src/review-doc.mjs';
import { startServer } from '../src/review-server.mjs';
import { query } from './gql.mjs';
import stub from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const tempDir = () => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-ticks-'));
  temps.push(d);
  mkdirSync(path.join(d, 'review'), { recursive: true });
  return d;
};
const yamlIn = (dir, name) => {
  const f = path.join(dir, 'review', name);
  return existsSync(f) ? parse(readFileSync(f, 'utf8')) : null;
};
const write = (dir, name, text) => writeFileSync(path.join(dir, 'review', name), text);

test('joinTicks and splitTicks: a tick rides on its answer, and goes back to its own file', () => {
  const answers = [{ on: 'a', comment: 'Hm.' }, { note: 'n', verdict: 'accept' }];
  const ticks = [{ on: 'b', cases: 'reviewed', 'reviewed-hash': 'h2' }, { on: 'a', cases: 'reviewed', 'reviewed-hash': 'h1' }];
  const joined = joinTicks(answers, ticks);
  assert.deepEqual(joined, [
    { on: 'a', comment: 'Hm.', cases: 'reviewed', 'reviewed-hash': 'h1' },
    { note: 'n', verdict: 'accept' },
    { on: 'b', cases: 'reviewed', 'reviewed-hash': 'h2' },
  ]);
  const split = splitTicks(joined);
  assert.deepEqual(split.answers, answers, 'an entry that was only a tick leaves nothing in answers.yaml');
  assert.deepEqual(split.ticks, [ticks[1], ticks[0]]);
  // a tick left in answers.yaml doesn't count once ticks.yaml is read
  assert.deepEqual(joinTicks([{ on: 'c', cases: 'reviewed', missing: ['x'] }], []), [{ on: 'c', missing: ['x'] }]);
});

test('moveTicks: ticks in answers.yaml move to ticks.yaml once, and the rest of each entry stays', () => {
  const dir = tempDir();
  const reviewDir = path.join(dir, 'review');
  write(dir, 'answers.yaml', 'answers:\n  - { on: a, cases: reviewed, reviewed-hash: h1, comment: Keep this. }\n  - { on: b, cases: reviewed }\n  - { note: n, verdict: accept }\n');
  write(dir, 'ticks.yaml', 'ticks:\n  - { on: b, cases: reviewed, reviewed-hash: newer }\n');
  assert.equal(moveTicks(reviewDir), 1, 'b already had a tick in ticks.yaml: that one stays');
  assert.deepEqual(yamlIn(dir, 'answers.yaml').answers, [{ on: 'a', comment: 'Keep this.' }, { note: 'n', verdict: 'accept' }]);
  assert.deepEqual(yamlIn(dir, 'ticks.yaml').ticks, [{ on: 'b', cases: 'reviewed', 'reviewed-hash': 'newer' }, { on: 'a', cases: 'reviewed', 'reviewed-hash': 'h1' }]);
  assert.match(readFileSync(path.join(reviewDir, 'ticks.yaml'), 'utf8'), /^# The reviewer's "cases checked" ticks/);
  assert.equal(moveTicks(reviewDir), 0, 'and only once');
  assert.deepEqual(readReview(reviewDir).find((e) => e.on === 'a'), { on: 'a', comment: 'Keep this.', cases: 'reviewed', 'reviewed-hash': 'h1' });
});

test('updateReview writes only the file whose part changed', () => {
  const dir = tempDir();
  const reviewDir = path.join(dir, 'review');
  write(dir, 'answers.yaml', 'answers:\n  - { note: n, verdict: accept }\n');
  updateReview(reviewDir, (list) => [...list, { on: 'a', cases: 'reviewed', 'reviewed-hash': 'h' }]);
  assert.equal(readFileSync(path.join(reviewDir, 'answers.yaml'), 'utf8'), 'answers:\n  - { note: n, verdict: accept }\n', 'answers.yaml untouched');
  assert.deepEqual(yamlIn(dir, 'ticks.yaml').ticks, [{ on: 'a', cases: 'reviewed', 'reviewed-hash': 'h' }]);
  updateReview(reviewDir, (list) => list.filter((e) => e.on !== 'a'));
  assert.deepEqual(yamlIn(dir, 'ticks.yaml').ticks, []);
});

const DOC = {
  title: 'ticks',
  sections: [{ key: 'reqs', title: 'Requirements', blocks: [{ block: 'items', items: [
    { id: 'requirement:r', kind: 'requirement', title: 'r', body: 'What r asks for.', level: 'high', target: { on: 'r' }, accepts: ['cases', 'comment'], cases: { count: 2, text: '2 cases.' } },
  ] }] }],
};
const drawn = docAdapter({ ...stub, attention: undefined, doc: () => DOC, load: () => ({ model: {}, lines: [] }), targets: undefined, render: undefined });
// what a tick covers, as the planner's adapter gives it
const adapter = { ...drawn, targets: (m) => { const t = drawn.targets(m); return { ...t, items: t.items.map((i) => ({ ...i, reviewed: DOC.sections[0].blocks[0].items[0].body })) }; } };
const answer = (s, input, v) => query(s, 'mutation($input: AnswerInput!, $v: String) { answer(input: $input, seenVersion: $v) { target } }', { input, v });
const review = async (s) => (await query(s, '{ review { version answers { target cases comment casesChanged } } }')).data.review;

test('the server: a tick saved from the page goes to ticks.yaml, its comment to answers.yaml, and an old tick is moved at start', async () => {
  const dir = tempDir();
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  write(dir, 'answers.yaml', 'answers:\n  - { on: r, cases: reviewed }\n');
  const log = [];
  const s = await startServer(dir, { adapter, port: 0, out: () => {}, log: (l) => log.push(l), watchFiles: false });
  try {
    assert.ok(log.some((l) => /Moved 1 "cases checked" tick from answers\.yaml to ticks\.yaml/.test(l)), log.join('\n'));
    assert.equal(yamlIn(dir, 'answers.yaml').answers.length, 0);
    let r = await review(s);
    assert.deepEqual(r.answers, [{ target: 'on:r', cases: 'reviewed', comment: null, casesChanged: 'unrecorded' }], 'the moved tick is the same tick: not recorded, as before');
    // ticked again on the page, with a comment
    assert.equal((await answer(s, { target: 'on:r', cases: 'reviewed', comment: 'Looks right.' }, r.version)).errors, null);
    assert.deepEqual(yamlIn(dir, 'answers.yaml').answers, [{ on: 'r', comment: 'Looks right.' }]);
    const [tick] = yamlIn(dir, 'ticks.yaml').ticks;
    assert.equal(tick.on, 'r');
    assert.equal(tick.cases, 'reviewed');
    assert.match(tick['reviewed-hash'], /^\S{8,}$/);
    r = await review(s);
    assert.deepEqual(r.answers, [{ target: 'on:r', cases: 'reviewed', comment: 'Looks right.', casesChanged: null }]);
    // the agent applies and deletes answers.yaml: the tick stays
    rmSync(path.join(dir, 'review', 'answers.yaml'));
    assert.equal((await answer(s, { target: 'on:r', cases: 'reviewed' }, r.version)).errors, null);
    assert.equal(yamlIn(dir, 'ticks.yaml').ticks[0]['reviewed-hash'], tick['reviewed-hash'], 'the tick is the one it was');
    // taken back
    assert.equal((await answer(s, { target: 'on:r' }, r.version)).errors, null);
    assert.deepEqual(yamlIn(dir, 'ticks.yaml').ticks, []);
    assert.deepEqual((await review(s)).answers, []);
  } finally {
    await s.close();
  }
});

test('a tick on something no longer in the plan goes from ticks.yaml when the server reads the plan, and isn\u2019t reported as an answer', async () => {
  const dir = tempDir();
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  write(dir, 'ticks.yaml', 'ticks:\n  - { on: r, cases: reviewed, reviewed-hash: h }\n  - { on: gone, cases: reviewed, reviewed-hash: h }\n');
  const log = [];
  const s = await startServer(dir, { adapter, port: 0, out: () => {}, log: (l) => log.push(l), watchFiles: false });
  try {
    assert.deepEqual(yamlIn(dir, 'ticks.yaml').ticks.map((t) => t.on), ['r']);
    assert.ok(log.some((l) => /removed the tick on "on:gone"/.test(l)), log.join('\n'));
    const stale = (await query(s, '{ review { stale { answers { reason } } } }')).data.review.stale.answers;
    assert.deepEqual(stale, []);
    assert.equal(dropGoneTicks(path.join(dir, 'review'), adapter.targets({})).length, 0, 'nothing more to drop');
  } finally {
    await s.close();
  }
});

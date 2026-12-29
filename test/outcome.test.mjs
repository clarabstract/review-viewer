// The skill's outcome on an answer: the outcome command, and a running server
// that shows it and never lets a save from the page drop it. Ported from the
// solution planner's tests, against the stub adapter.
import assert from 'node:assert/strict';
import { treeHtml } from './tree-html.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { parse } from 'yaml';
import { outcome as viewerOutcome, startServer as viewerStart } from '../src/review-server.mjs';
import { query, subscribe } from './gql.mjs';
import adapter from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'fixture');
const SERVER = path.join(HERE, 'stub-cli.mjs');
const outcome = (dir, address, text) => viewerOutcome(dir, address, text, { adapter });
const startServer = (dir, opts) => viewerStart(dir, { adapter, watchFiles: false, ...opts });
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

function copyFixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-outcome-'));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  return dir;
}
const answersOf = (dir) => {
  const f = path.join(dir, 'review', 'answers.yaml');
  return existsSync(f) ? parse(readFileSync(f, 'utf8')).answers : [];
};
const writeAnswersFile = (dir, list) => writeFileSync(path.join(dir, 'review', 'answers.yaml'), `answers:\n${list}`);
const cli = (...args) => spawnSync(process.execPath, [SERVER, 'outcome', ...args], { encoding: 'utf8' });

test('outcome: each address form, on an entry that exists and on one that does not yet', () => {
  const dir = copyFixture();
  writeAnswersFile(dir, '  - note: first\n    verdict: overrule\n    comment: Say it plainly.\n');
  const a = outcome(dir, { note: 'first' }, 'Reworded the first note.');
  assert.equal(a.verdict, 'overrule');
  assert.equal(a.comment, 'Say it plainly.');
  assert.match(a.outcome, /Reworded/);
  assert.ok(!Number.isNaN(Date.parse(a.resolved)));
  // no entry yet means one holding only the outcome
  const b = outcome(dir, { on: 'doc' }, 'Kept as is.');
  assert.deepEqual(Object.keys(b), ['on', 'outcome', 'resolved']);
  outcome(dir, { at: 'summary' }, 'Rewrote the summary.');
  const list = answersOf(dir);
  assert.equal(list.length, 3);
  assert.deepEqual(list.map((e) => e.note ?? e.on ?? e.at), ['first', 'doc', 'summary']);
  // a later outcome replaces the earlier one
  outcome(dir, { at: 'summary' }, 'Rewrote it again.');
  assert.equal(answersOf(dir).find((e) => e.at === 'summary').outcome, 'Rewrote it again.');
});

test('outcome: an entry whose item is gone from the plan still takes one, by its stored address', () => {
  const dir = copyFixture();
  writeAnswersFile(dir, '  - note: a-note-since-removed\n    verdict: overrule\n');
  outcome(dir, { note: 'a-note-since-removed' }, 'Removed the choice.');
  assert.equal(answersOf(dir)[0].outcome, 'Removed the choice.');
});

test('outcome command: refuses a bad target, a missing address and empty text; reads --file', () => {
  const dir = copyFixture();
  let r = cli(dir, '--note', 'no-such-note', '--text', 'x');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no entry for note:no-such-note.*there is no note/);
  r = cli(dir, '--on', 'nope', '--text', 'x');
  assert.equal(r.status, 1);
  r = cli(dir, '--text', 'x');
  assert.equal(r.status, 2, 'no address');
  r = cli(dir, '--note', 'first', '--at', 'summary', '--text', 'x');
  assert.equal(r.status, 2, 'two addresses');
  r = cli(dir, '--note', 'first', '--text', '   ');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /empty/);
  r = cli(dir, '--at', 'summary', '--text', 'x', '--status', 'fixed');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--status is only for an outcome on a finding/);
  assert.equal(answersOf(dir).length, 0, 'nothing written by a refused command');
  const file = path.join(dir, 'outcome.txt');
  writeFileSync(file, 'From a file,\nwith `code`.\n');
  r = cli(dir, '--at', 'summary', '--file', file);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(answersOf(dir)[0].outcome, 'From a file,\nwith `code`.');
});

test('round trip: the command writes, a running server pushes it, and a save from the page keeps it', async () => {
  const dir = copyFixture();
  const s = await startServer(dir, { out: () => {}, log: () => {}, watchFiles: true });
  const ANSWER = 'mutation($i: AnswerInput!) { answer(input: $i) { target verdict comment outcome outcomeTree resolved } }';
  const save = (i) => query(s, ANSWER, { i });
  const sub = subscribe(s, 'subscription { events { __typename ... on StateChanged { review { answers { target verdict comment outcome outcomeTree resolved } } } } }');
  try {
    const first = await save({ target: 'note:first', verdict: 'overrule', comment: 'Say it plainly.' });
    assert.equal(first.errors, null);
    // the page listens for state on the event stream
    const pushed = sub.next((v) => v.data?.events?.review?.answers?.some((x) => x.target === 'note:first' && x.outcome));
    execFileSync(process.execPath, [SERVER, 'outcome', dir, '--note', 'first', '--text', 'Reworded it; see `notes.txt`.'], { stdio: 'pipe' });
    const st = (await pushed).data.events.review;
    const e = st.answers.find((x) => x.target === 'note:first');
    assert.match(treeHtml(e.outcomeTree), /<p>Reworded it; see <code>notes\.txt<\/code>/);
    // a save from the page keeps the outcome; the input has no way to set one (the schema refuses the field)
    const forged = await save({ target: 'note:first', comment: 'x', outcome: 'forged', resolved: '2000-01-01T00:00:00.000Z' });
    assert.ok(forged.errors);
    assert.equal(answersOf(dir).find((x) => x.note === 'first').comment, 'Say it plainly.');
    const r = await save({ target: 'note:first', verdict: 'overrule', comment: 'Say it plainly, really.' });
    assert.equal(r.errors, null);
    assert.equal(r.data.answer.outcome, e.outcome);
    const saved = answersOf(dir).find((x) => x.note === 'first');
    assert.equal(saved.comment, 'Say it plainly, really.');
    assert.equal(saved.outcome, e.outcome);
    assert.equal(saved.resolved, e.resolved);
    assert.equal(saved.outcomeTree, undefined);
    // emptying the comment and verdict keeps the entry while it has an outcome
    assert.equal((await save({ target: 'note:first' })).errors, null);
    assert.deepEqual(Object.keys(answersOf(dir).find((x) => x.note === 'first')), ['note', 'outcome', 'resolved', 'words-of']);
  } finally {
    sub.close();
    await s.close();
  }
});

test('a save from the page keeps every field on file it does not set itself', async () => {
  const { carryOutcome } = await import('../src/review-files.mjs');
  const onFile = [{ on: 'x', verdict: 'accept', outcome: 'done', resolved: 't', factors: { impact: 'low' }, decision: { quote: 'q' }, 'applied-by': 'planner', extra: { a: 1 } }];
  const saved = carryOutcome(onFile, { on: 'x', comment: 'new words' });
  assert.deepEqual(saved, { on: 'x', comment: 'new words', outcome: 'done', resolved: 't', factors: { impact: 'low' }, decision: { quote: 'q' }, 'applied-by': 'planner', extra: { a: 1 } });
  // what the page sets is the page's: a verdict it leaves out is gone
  assert.equal('verdict' in saved, false);
});

test('an outcome keeps the sum of the words it answers, and an edit since shows against it', async () => {
  const { carryOutcome, contentHash, setOutcome, wordsSum } = await import('../src/review-files.mjs');
  const given = (entry, opts) => setOutcome([entry], { on: entry.on }, 'Done.', opts).entry;
  const typed = { quote: 'only the owner', date: '2026-12-29', how: 'typed' };
  assert.equal(given({ on: 'x', comment: 'c', missing: ['m'], decision: typed })['words-of'], contentHash(['c', null, ['m'], 'only the owner']));
  for (const words of [{ comment: 'c' }, { answer: 'a' }, { missing: ['m'] }, { decision: typed }]) {
    const e = given({ on: 'x', ...words });
    assert.match(e['words-of'], /^[\w-]{16}$/);
    assert.equal(e['words-of'], wordsSum(e));
  }
  // nothing of theirs to answer: a verdict, or a quote found elsewhere
  for (const e of [{ on: 'x', verdict: 'accept' }, { on: 'x', decision: { ...typed, how: 'found' } }, { on: 'x', cases: 'reviewed', 'words-of': 'old' }]) assert.equal('words-of' in given(e), false);
  // a save from the page changes the words, not what the outcome answered
  const old = given({ on: 'x', comment: 'c' });
  const saved = carryOutcome([old], { on: 'x', comment: 'c, and more' });
  assert.equal(saved['words-of'], old['words-of']);
  assert.notEqual(saved['words-of'], wordsSum(saved));
  assert.equal(given(saved)['words-of'], wordsSum(saved), 'the next outcome answers them');
  // one that doesn't answer them leaves what the last one answered
  assert.equal(given(saved, { answers: () => false })['words-of'], old['words-of']);
  // an entry from before has none, and a save doesn't make one up
  assert.equal('words-of' in carryOutcome([{ on: 'x', comment: 'c', outcome: 'o' }], { on: 'x', comment: 'd' }), false);
});

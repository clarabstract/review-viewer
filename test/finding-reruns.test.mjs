// What is on record about a finding counts only for the finding it was made
// of (src/finding-records.mjs). Each case writes a package's review files, as
// a run, a reviewer and a thread leave them, and is asked of both: the
// `findings` command and the page served from the same folder must agree on
// every finding and on how many wait.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { textSum } from '../src/attention.mjs';
import { REVIEW } from '../src/client/documents.mjs';
import { commentSum, findingSum, stamp } from '../src/finding-records.mjs';
import { folderReader } from '../src/readers.mjs';
import { docAdapter, docTargets } from '../src/review-doc.mjs';
import { findingsNow, markRevising, outcome, runCli, startServer } from '../src/review-server.mjs';
import { decidesAlone } from '../src/reviewer.mjs';
import { selectReview } from '../src/select-review.mjs';
import { indexReview } from '../src/ui/review-index.mjs';
import { query } from './gql.mjs';
import stub from './stub-adapter.mjs';

const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-reruns-')); temps.push(d); return d; };
process.env.REVIEW_VIEWER_SETTINGS = path.join(temp(), 'no-settings.json');
delete process.env.REVIEWERS_ROOT;
delete process.env.REVIEWER;

const FINDINGS = 'review/findings.yaml';
// a page drawn from the folder's findings, as spec-component draws one
const docOf = (text) => {
  let broken = [];
  let found = [];
  try { found = parse(text).findings; } catch { broken = ['findings.yaml can’t be read']; }
  if (!Array.isArray(found)) { found = []; broken = ['findings.yaml has no list of findings']; }
  return { title: 'T', sections: [
    { key: 'findings', title: 'Findings', accepts: ['verdict', 'comment'], broken, blocks: [{ block: 'items', group: 'level', items: found.map((f) => ({ id: `finding:${f.id}`, kind: 'finding', what: `a ${f.kind ?? 'code'} finding`, title: f.id, body: f.text, run: textSum(text), target: { finding: f.id } })) }] },
    { key: 'doc', title: 'Doc', blocks: [{ block: 'items', items: [{ id: 'doc', kind: 'file', title: 'doc', target: { on: 'doc' } }] }] },
  ] };
};
const adapter = docAdapter({
  ...stub, doc: (m) => m.doc, targets: undefined, render: undefined, check: undefined,
  load: (dir, reader = folderReader(dir)) => ({ model: { doc: docOf(reader.exists(FINDINGS) ? reader.read(FINDINGS) : 'findings: []') }, lines: [] }),
  files: { ...stub.files, snapshot: () => [FINDINGS], state: () => true },
  attention: { ...stub.attention, file: ['review/attention.json', { file: 'review/findings-attention.json', of: FINDINGS }], targetOf: (ref) => (ref.startsWith('finding:') ? ref : `on:${ref}`) },
});
const textOf = (found, run = 1) => JSON.stringify({ run, findings: Object.entries(found).map(([id, text]) => ({ id, text })) });
const targetsOf = (text) => docTargets(docOf(text));
const sum = (text, id) => findingSum(targetsOf(text).findings.find((f) => f.finding === id));
const V = { look: ['no', 'high'], maybe: ['no', 'low'], skip: ['yes', 'low'] }; // by the stand-in rule
const item = (l, over = {}) => ({ factors: { decided: { value: V[l][0], origin: 'own', why: 'w' }, uncertainty: { value: 'low', why: 'w' }, impact: { value: V[l][1], why: 'w' }, leverage: { value: 'high', why: 'w' } }, specialist: null, level: { look: 'review' }[l] ?? l, ...over });

// `now`: the findings file as it is. `was`: as it was when `answers` were given (the same unless said).
function folder({ now, was = now, rated = {}, answers = [], provenance = null, open = null, questions = null, reviewer = 'ann', files = {} }) {
  const dir = temp();
  cpSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture'), dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  const write = (name, value) => writeFileSync(path.join(dir, 'review', name), typeof value === 'string' ? value : JSON.stringify(value));
  if (now != null) write('findings.yaml', now);
  write('findings-attention.json', { version: 1, reviewer, skill: 's', scope: 'p', of: textSum(now ?? ''), items: Object.fromEntries(Object.entries(rated).map(([id, l]) => [`finding:${id}`, typeof l === 'string' ? item(l) : l])) });
  if (answers.length) write('answers.yaml', { answers: stamp(targetsOf(was), [], answers) });
  if (provenance) write('provenance.yaml', provenance);
  if (open) write('findings-provenance.yaml', open);
  if (questions) write('questions.yaml', { questions });
  for (const [name, text] of Object.entries(files)) write(name, text);
  mkdirSync(path.join(dir, 'people/ann'), { recursive: true });
  writeFileSync(path.join(dir, 'people/ann/profile.md'), '## Specialists\n\n| Area | Specialist | Decides alone |\n| --- | --- | --- |\n| Auth | Specialist agent: security | Yes |\n| Tests | Specialist agent: test adequacy, then me | No |\n');
  return dir;
}
const who = (dir) => ({ reviewersRoot: path.join(dir, 'people'), reviewer: 'ann' });
const serve = (dir) => startServer(dir, { adapter, ...who(dir), out: () => {}, log: () => {}, watchFiles: false });

// What both say, after checking that they say the same.
async function both(dir, name) {
  const cmd = await findingsNow(dir, { adapter, ...who(dir) });
  const s = await serve(dir);
  try {
    const { review } = (await query(s, REVIEW)).data;
    const page = selectReview(review, review);
    const states = Object.fromEntries(review.findings.map((f) => [f.finding, page.get(`finding:${f.finding}`)]));
    const says = { go: ['skip', 'decided'], wait: ['open'], specialist: ['specialist'], answer: ['answer', 'fixed', 'moot'], done: ['fixed', 'moot'], undo: ['decided'], dismissed: ['decided'] };
    for (const f of cmd.findings) {
      assert.ok(says[f.does].includes(states[f.id].state), `${name}: ${f.id}: the command says ${f.does}, the page ${states[f.id].state}`);
      assert.equal(['undo', 'dismissed'].includes(f.does), states[f.id].because === 'dismissed', `${name}: ${f.id}`);
    }
    const open = Object.values(states).filter((t) => t.state === 'open').length;
    assert.deepEqual([cmd.waiting, cmd.specialists], [open, Object.values(states).filter((t) => t.state === 'specialist').length], name);
    assert.equal(cmd.answers, Object.values(states).filter((t) => t.unanswered).length, `${name}: need an answer`);
    assert.deepEqual(cmd.findings.map((f) => f.ignored), cmd.findings.map((f) => (f.finished || f.does === 'dismissed' || f.does === 'undo' ? null : review.findings.find((x) => x.finding === f.id).ignored)), name);
    assert.equal(page.left > 0, open > 0 || cmd.broken.length > 0, `${name}: the header`);
    for (const p of [...cmd.broken, ...cmd.problems]) assert.ok(review.problems.some((x) => x.includes(p)), `${name}: the page doesn't say: ${p}`);
    return { does: Object.fromEntries(cmd.findings.map((f) => [f.id, f.does])), cmd, page, review, states };
  } finally {
    await s.close();
  }
}

const ONE = textOf({ a: 'first', b: 'second' });
const RERUN = textOf({ a: 'first', b: 'second' }, 2); // the same words, found again
const CHANGED = textOf({ a: 'something else', b: 'second' }, 2);
const APPROVED = [{ at: 'findings', verdict: 'accept' }];
const look = { a: 'look', b: 'look' };
const skip = { a: 'skip', b: 'skip' };
const security = { specialist: 'security' };
const decided = (of, over = {}) => ({ 'finding:a': { origin: 'specialist', specialist: 'security', decision: 'd', of, ...over } });

const CASES = [
  // an approved list covers the findings it was approved with, as they read then
  ['approved', { now: ONE, rated: look, answers: APPROVED }, { a: 'go', b: 'go' }],
  ['approved, then run again with the same words', { now: RERUN, was: ONE, rated: look, answers: APPROVED }, { a: 'go', b: 'go' }],
  ['approved, then one changed', { now: CHANGED, was: ONE, rated: look, answers: APPROVED }, { a: 'wait', b: 'go' }],
  ['approved, then one more came', { now: textOf({ a: 'first', b: 'second', c: 'third' }), was: ONE, rated: { ...look, c: 'look' }, answers: APPROVED }, { a: 'go', b: 'go', c: 'wait' }],
  ['approved before sums were kept', { now: ONE, rated: look, files: { 'answers.yaml': { answers: APPROVED } } }, { a: 'wait', b: 'wait' }],
  // an outcome is of one run
  ['fixed', { now: ONE, rated: look, answers: [{ finding: 'a', outcome: 'x', status: 'fixed' }] }, { a: 'done', b: 'wait' }],
  ['fixed, then found again', { now: RERUN, was: ONE, rated: look, answers: [{ finding: 'a', outcome: 'x', status: 'fixed' }, { finding: 'b', outcome: 'x', status: 'moot' }] }, { a: 'wait', b: 'wait' }],
  ['fixed, then the id found with other words', { now: CHANGED, was: ONE, rated: look, answers: [{ finding: 'a', outcome: 'x', status: 'fixed' }] }, { a: 'wait', b: 'wait' }],
  // so is a dismissal of what was dismissed
  ['dismissed, then found again', { now: RERUN, was: ONE, rated: look, answers: [{ finding: 'a', verdict: 'overrule' }] }, { a: 'dismissed', b: 'wait' }],
  ['dismissed, then other words, rated Skip', { now: CHANGED, was: ONE, rated: skip, answers: [{ finding: 'a', verdict: 'overrule' }] }, { a: 'wait', b: 'go' }],
  ['dismissed after it was fixed', { now: ONE, rated: skip, answers: [{ finding: 'a', verdict: 'overrule', outcome: 'x', status: 'fixed' }] }, { a: 'undo', b: 'go' }],
  ['dismissed while the list is approved', { now: ONE, rated: look, answers: [...APPROVED, { finding: 'a', verdict: 'overrule' }] }, { a: 'dismissed', b: 'go' }],
  // a correction of the rating, too
  ['corrected to Skip, then other words', { now: CHANGED, was: ONE, rated: skip, answers: [{ finding: 'a', factors: { decided: 'yes' } }] }, { a: 'wait', b: 'go' }],
  ['corrected to Skip', { now: ONE, rated: look, answers: [{ finding: 'a', factors: { decided: 'yes' } }] }, { a: 'go', b: 'wait' }],
  // a specialist's decision: on record, on these words, by one that decides alone
  ['decided by a specialist', { now: ONE, rated: { a: item('look', security), b: 'look' }, provenance: decided(sum(ONE, 'a')) }, { a: 'go', b: 'wait' }],
  ['decided by a specialist, rated again after', { now: ONE, rated: { a: { ...item('look'), factors: { ...item('look').factors, decided: { value: 'partly', origin: 'specialist', why: 'w' } } }, b: 'look' }, provenance: decided(sum(ONE, 'a')) }, { a: 'go', b: 'wait' }],
  // v0.28.0: a rating that neither routes it nor rates it as the specialist's leaves it the reviewer's
  ['decided by a specialist the rating never sent it to', { now: ONE, rated: look, provenance: decided(sum(ONE, 'a')) }, { a: 'wait', b: 'wait' }],
  ['decided on other words', { now: CHANGED, rated: look, provenance: decided(sum(ONE, 'a')) }, { a: 'wait', b: 'wait' }],
  ['decided, without saying on what', { now: ONE, rated: look, provenance: decided(undefined) }, { a: 'wait', b: 'wait' }],
  ['decided on other words, and routed', { now: CHANGED, rated: { a: item('skip', security), b: 'look' }, provenance: decided(sum(ONE, 'a')) }, { a: 'specialist', b: 'wait' }],
  ['decided by one that doesn’t decide alone', { now: ONE, rated: look, provenance: decided(sum(ONE, 'a'), { specialist: 'test adequacy' }) }, { a: 'wait', b: 'wait' }],
  ['decided by one nobody has heard of, or not named', { now: ONE, rated: look, provenance: { ...decided(sum(ONE, 'a'), { specialist: 'nobody' }), 'finding:b': { origin: 'specialist', of: sum(ONE, 'b') } } }, { a: 'wait', b: 'wait' }],
  ['a rating that claims a specialist decided', { now: ONE, rated: { a: { ...item('skip'), factors: { ...item('skip').factors, decided: { value: 'yes', origin: 'specialist', why: 'w' } } }, b: { ...item('look'), specialistReview: { outcome: 'decided', specialist: 'security' } } } }, { a: 'wait', b: 'wait' }],
  ['routed to a specialist, the list approved', { now: ONE, rated: { a: item('look', security), b: item('skip', security) }, answers: APPROVED }, { a: 'specialist', b: 'specialist' }],
  ['a specialist couldn’t decide, or needs approval', { now: ONE, rated: { a: item('skip', security), b: item('skip', security) }, provenance: { 'finding:a': { origin: 'own', of: sum(ONE, 'a'), 'specialist-review': { outcome: 'cant-decide', specialist: 'security' } }, 'finding:b': { origin: 'own', of: sum(ONE, 'b'), 'specialist-review': { outcome: 'needs-approval', specialist: 'security' } } } }, { a: 'wait', b: 'wait' }],
  ['routed, the list approved, then decided', { now: ONE, rated: { a: item('look', security), b: 'look' }, answers: APPROVED, files: { 'findings-provenance.yaml': decided(sum(ONE, 'a')) } }, { a: 'go', b: 'go' }],
  ['a specialist named in full, as the profile has it', { now: ONE, rated: { a: item('look', { specialist: 'Specialist agent: security' }), b: 'look' }, open: decided(sum(ONE, 'a'), { specialist: 'Specialist Agent: Security' }) }, { a: 'go', b: 'wait' }],
  ['routed in full, decided by the short name', { now: ONE, rated: { a: item('look', { specialist: 'Specialist agent: security' }), b: 'look' }, open: decided(sum(ONE, 'a')) }, { a: 'go', b: 'wait' }],
  ['decided in an open file, with an old entry in the record', { now: ONE, rated: { a: item('look', security), b: 'look' }, provenance: decided('old'), open: decided(sum(ONE, 'a')) }, { a: 'go', b: 'wait' }],
  // what comes back to the reviewer waits, approved or not, until they agree again
  ['not fixed, and no status, with the list approved before', { now: ONE, rated: look, files: { 'answers.yaml': { answers: stamp(targetsOf(ONE), [], APPROVED).concat([{ finding: 'a', outcome: 'I disagree', status: 'not-fixed' }, { finding: 'b', outcome: 'Hm' }]) } } }, { a: 'wait', b: 'wait' }],
  ['not fixed, and then the list approved', { now: ONE, rated: look, answers: [...APPROVED, { finding: 'a', outcome: 'I disagree', status: 'not-fixed' }] }, { a: 'go', b: 'go' }],
  ['rated Skip, and handed back', { now: ONE, rated: skip, answers: [{ finding: 'a', outcome: 'I disagree', status: 'not-fixed' }, { finding: 'b', outcome: 'Hm' }] }, { a: 'wait', b: 'wait' }],
  // what the reviewer wrote
  ['Skip, with a comment, and with a question', { now: ONE, rated: skip, answers: [{ finding: 'a', comment: 'not yet' }], questions: [{ id: 'q1', finding: 'b', text: 'why?', status: 'open' }] }, { a: 'answer', b: 'answer' }],
  ['a comment nobody answered, whatever the level', { now: ONE, rated: { a: 'skip', b: 'look' }, files: { 'answers.yaml': { answers: [{ finding: 'a', comment: 'not yet' }, { finding: 'b', comment: 'hm' }] } } }, { a: 'answer', b: 'answer' }],
  ['Skip, with a question that has its answer', { now: ONE, rated: skip, questions: [{ id: 'q1', finding: 'b', text: 'why?', status: 'answered', reply: 'so' }] }, { a: 'go', b: 'go' }],
  // ratings
  ['a level that isn’t what its factors give', { now: ONE, rated: { a: { ...item('look'), level: 'skip' }, b: { ...item('look'), level: 'skp' } } }, { a: 'wait', b: 'wait' }],
  ['a level without factors', { now: textOf({ a: 'first' }), rated: { a: { level: 'skip' } } }, { a: 'wait' }],
  ['rated for someone else', { now: ONE, rated: skip, reviewer: 'bob' }, { a: 'wait', b: 'wait' }],
  // a list that can't be read
  ['not YAML', { now: '{oops' }, {}],
  ['an empty file', { now: 'findings:\n' }, {}],
  ['a mapping for a list', { now: 'findings:\n  a: 1\n', answers: [] }, {}],
  ['nothing found', { now: 'findings: []\n' }, {}],
];
for (const [name, given, expected] of CASES) {
  test(`the command and the page: ${name}`, async () => {
    const r = await both(folder(given), name);
    assert.deepEqual(r.does, expected);
  });
}

test('a list that can\'t be read whole is never "nothing waits", and only what the reviewer settled stands', async () => {
  for (const now of ['{oops', 'findings:\n', 'findings:\n  a: 1\n']) {
    const r = await both(folder({ now }), now);
    assert.equal(r.page.left, 1);
    assert.equal(r.cmd.broken.length, 1);
  }
  assert.deepEqual((await both(folder({ now: 'findings: []\n' }), 'none')).page.left, 0);
  await assert.rejects(findingsNow(folder({ now: null }), { adapter }), /There is no review\/findings\.yaml/);
});

test('the end of a finding the reviewer never agreed to is news, also after a rerun; of one they agreed to it isn\'t', async () => {
  const fixed = { finding: 'a', outcome: 'x', status: 'fixed' };
  const news = async (given) => {
    const { review, page } = await both(folder({ now: ONE, ...given }), 'news');
    return indexReview(review, { agent: 'a', work: 'w' }, page).outcomeNew('finding:a');
  };
  assert.equal(await news({ rated: look, answers: [fixed] }), true);
  assert.equal(await news({ rated: skip, answers: [fixed] }), false);
  assert.equal(await news({ rated: look, answers: [fixed, ...APPROVED] }), false);
  assert.equal(await news({ now: CHANGED, was: ONE, rated: look, answers: [...APPROVED, fixed] }), true);
});

test('approving again covers what came since; a verdict on a page that is out of date is refused', async () => {
  const dir = folder({ now: ONE, rated: look });
  const s = await serve(dir);
  const ANSWER = 'mutation($i: AnswerInput!, $v: String) { answer(input: $i, seenVersion: $v) { verdict outdated } }';
  const version = async () => (await query(s, '{ review { version } }')).data.review.version;
  const approve = (v) => query(s, ANSWER, { i: { target: 'at:findings', verdict: 'accept' }, v });
  const does = async () => Object.fromEntries((await findingsNow(dir, { adapter, ...who(dir) })).findings.map((f) => [f.id, f.does]));
  try {
    assert.ok((await approve('an earlier page')).errors);
    // what the page gets back says that it holds, or the page would show it as not counting until the next push
    assert.deepEqual((await approve(await version())).data.answer, { verdict: 'accept', outdated: [] });
    assert.deepEqual(await does(), { a: 'go', b: 'go' });
    // the thread disagrees: it waits again, until the list is approved with that in it
    outcome(dir, { finding: 'a' }, 'I disagree.', { adapter, status: 'not-fixed' });
    assert.deepEqual(await does(), { a: 'wait', b: 'go' });
    // a comment saved meanwhile doesn't approve anything again
    await query(s, ANSWER, { i: { target: 'at:findings', comment: 'hm' } });
    assert.deepEqual(await does(), { a: 'wait', b: 'go' });
    await approve(await version());
    assert.deepEqual(await does(), { a: 'go', b: 'go' });
    outcome(dir, { finding: 'a' }, 'Done.', { adapter, status: 'fixed' });
    assert.deepEqual(await does(), { a: 'done', b: 'go' });
  } finally {
    await s.close();
  }
});

const ANSWERS = 'mutation($i: AnswerInput!, $v: String) { answer(input: $i, seenVersion: $v) { verdict comment outdated } }';
const versionOf = async (s) => (await query(s, '{ review { version } }')).data.review.version;
const doesOf = async (dir) => Object.fromEntries((await findingsNow(dir, { adapter, ...who(dir) })).findings.map((f) => [f.id, f.does]));
const serving = async (dir, fn) => {
  const s = await serve(dir);
  try {
    return await fn(s, (input, v) => query(s, ANSWERS, { i: input, v }));
  } finally {
    await s.close();
  }
};
const stored = (dir, id = 'a') => parse(readFileSync(path.join(dir, 'review/answers.yaml'), 'utf8')).answers.find((e) => e.finding === id);

test('a specialist\u2019s decision shows through an approved list, and the list doesn\u2019t cover what waited for one', async () => {
  const dir = folder({ now: ONE, rated: { a: item('look', security), b: 'look' } });
  await serving(dir, async (s, save) => {
    await save({ target: 'at:findings', verdict: 'accept' }, await versionOf(s));
    const covers = parse(readFileSync(path.join(dir, 'review/answers.yaml'), 'utf8')).answers[0]['verdict-of'];
    assert.deepEqual(Object.keys(covers), ['b']);
  });
  writeFileSync(path.join(dir, 'review/findings-provenance.yaml'), JSON.stringify(decided(sum(ONE, 'a'))));
  const r = await both(dir, 'decided');
  assert.match(r.cmd.findings[0].why, /decided by the security specialist/);
  assert.equal(r.states.a.because, 'decided');
  // one the list did cover, when a specialist decides on it without being asked, is the list's (v0.28.0): its rating never sent it to one
  const covered = await both(folder({ now: ONE, rated: look, answers: APPROVED, open: decided(sum(ONE, 'a')) }), 'covered');
  assert.deepEqual([covered.states.a.because, covered.states.b.because], ['list', 'list']);
  assert.match(covered.cmd.findings[0].ignored, /sends it to no specialist/);
  // one the list never covered waits, when the specialist hands it back
  writeFileSync(path.join(dir, 'review/findings-provenance.yaml'), JSON.stringify({ 'finding:a': { origin: 'own', of: sum(ONE, 'a'), 'specialist-review': { outcome: 'cant-decide', specialist: 'security' } } }));
  assert.equal((await both(dir, 'handed back')).does.a, 'wait');
});

test('a decision on record that isn\u2019t used is named, with why, also on an unrated finding', async () => {
  const unrouted = /sends it to no specialist/;
  const cases = (routed) => [
    [decided(undefined), /no `of`/], [decided('x'), /earlier wording/], [decided(sum(ONE, 'a'), { specialist: 'test adequacy' }), routed ? /doesn\u2019t say that the test adequacy specialist decides alone/ : unrouted],
    [decided(sum(ONE, 'a'), { specialist: undefined }), /doesn\u2019t name the specialist/], [decided(sum(ONE, 'a'), { origin: 'own' }), /isn\u2019t marked as a specialist/], [decided(sum(ONE, 'a')), routed ? null : unrouted],
  ];
  for (const [rated, routed] of [[look, false], [{}, false], [{ a: item('look', { specialist: 'test adequacy' }), b: 'look' }, 'test adequacy'], [{ a: item('look', security), b: 'look' }, 'security']]) {
    for (const [open, why0] of cases(routed)) {
      // routed to one specialist, an entry by the other is named as such
      const why = routed && why0 === null && routed !== 'security' ? /by the security specialist/ : routed === 'security' && String(why0).includes('test adequacy') ? /by the test adequacy specialist, and the finding is with the security specialist/ : why0;
      const r = await both(folder({ now: ONE, rated, open }), String(why));
      if (why) assert.match(r.cmd.findings[0].ignored, why);
      else assert.equal(r.cmd.findings[0].ignored, null);
      assert.equal(r.cmd.findings[1].ignored, null);
    }
  }
  const other = await both(folder({ now: ONE, rated: { a: item('look', { specialist: 'ux' }), b: 'look' }, open: decided(sum(ONE, 'a')) }), 'another');
  assert.match(other.cmd.findings[0].ignored, /by the security specialist, and the finding is with the ux specialist/);
});

test('a comment needs an answer and nothing else; the reply leaves the finding as it stood, or hands it back', async () => {
  const start = async (given, expected, reply, then) => {
    const dir = folder({ now: ONE, ...given });
    await serving(dir, async (s, save) => {
      await save({ target: 'finding:a', comment: 'Hm?' });
      const asked = await both(dir, 'asked');
      assert.equal(asked.does.a, 'answer');
      assert.equal(asked.states.a.state, expected);
      assert.deepEqual([asked.cmd.answers, asked.page.rows.some((r) => r.id === 'finding:a')], [1, false]);
      outcome(dir, { finding: 'a' }, 'So.', { adapter, answers: commentSum(stored(dir)), ...(reply ? { status: reply } : {}) });
      const after_ = await both(dir, 'answered');
      assert.equal(after_.does.a, then);
      assert.equal(after_.cmd.answers, 0);
    });
    return dir;
  };
  const back = { finding: 'a', outcome: 'No', status: 'not-fixed' };
  assert.equal(stored(await start({ rated: skip }, 'answer', null, 'go')).status, 'answered');
  await start({ rated: look }, 'answer', null, 'wait');
  await start({ rated: look, answers: APPROVED }, 'answer', null, 'go');
  await start({ rated: skip }, 'answer', 'not-fixed', 'wait');
  await start({ rated: look, answers: APPROVED }, 'answer', 'not-fixed', 'wait');
  await start({ rated: skip, answers: [back] }, 'answer', null, 'wait');
  // handed back and agreed to since: the answer doesn't take that away
  await start({ rated: look, answers: [back, ...APPROVED] }, 'answer', null, 'go');
  await start({ rated: look, answers: [back, ...APPROVED] }, 'answer', 'not-fixed', 'wait');
  // a finished one stays so
  for (const status of ['fixed', 'moot']) assert.equal(stored(await start({ rated: skip, answers: [{ finding: 'a', outcome: 'x', status }] }, status, null, 'done')).status, status);
  // and one fixed in an earlier run isn't fixed by an answer
  await start({ now: RERUN, was: ONE, rated: look, answers: [{ finding: 'a', outcome: 'x', status: 'fixed' }] }, 'answer', null, 'wait');
});

test('an answer is for the comment it was written for; a dismissal\u2019s reason needs none', async () => {
  const dir = folder({ now: ONE, rated: skip });
  await serving(dir, async (s, save) => {
    await save({ target: 'finding:a', comment: 'One' });
    outcome(dir, { finding: 'a' }, 'So.', { adapter, answers: commentSum(stored(dir)) });
    assert.equal((await both(dir, 'answered')).does.a, 'go');
    await save({ target: 'finding:a', comment: 'Two' });
    assert.equal((await both(dir, 'another')).does.a, 'answer');
    await save({ target: 'finding:a', verdict: 'overrule', comment: 'Two' }, await versionOf(s));
    assert.deepEqual([(await both(dir, 'dismissed')).does.a, (await both(dir, 'dismissed')).cmd.answers], ['dismissed', 0]);
  });
  // what UNDO writes isn't an answer that keeps it fixed
  const undo = folder({ now: ONE, rated: look, answers: [{ finding: 'a', outcome: 'x', status: 'fixed' }] });
  await serving(undo, async (s, save) => {
    await save({ target: 'finding:a', verdict: 'overrule', comment: 'Not a problem' }, await versionOf(s));
    assert.equal((await both(undo, 'undo')).does.a, 'undo');
    outcome(undo, { finding: 'a' }, 'Took it back.', { adapter });
    assert.equal((await both(undo, 'undone')).does.a, 'dismissed');
    assert.equal(stored(undo).status, undefined);
  });
});

// The command line in this process: its exit code and what it printed.
async function cli(...args) {
  const { log, error } = console;
  const said = { out: [], err: [] };
  console.log = (l) => said.out.push(l);
  console.error = (l) => said.err.push(l);
  try {
    const code = await runCli(['node', 'cli', ...args], { adapter });
    return { code, out: said.out.join('\n'), err: said.err.join('\n') };
  } finally {
    Object.assign(console, { log, error });
  }
}
const READ = /^  COMMENT \[answers (\S+)\]/m;
const findingsCli = (dir) => cli('findings', dir, '--reviewers-root', who(dir).reviewersRoot, '--reviewer', 'ann');
const sumSeen = async (dir) => READ.exec((await findingsCli(dir)).out)?.[1];

test('an outcome answers only the comment the thread read: one written or edited since still needs an answer', async () => {
  for (const status of ['fixed', 'moot', 'not-fixed', null]) {
    const flags = status ? ['--status', status] : [];
    const settled = { fixed: 'done', moot: 'done', 'not-fixed': 'wait', null: 'go' }[status];
    // written while the thread worked
    const dir = folder({ now: ONE, rated: skip });
    await serving(dir, async (s, save) => {
      assert.equal((await both(dir, 'before')).does.a, 'go');
      await save({ target: 'finding:a', comment: 'Stop' });
      const r = await cli('outcome', dir, '--finding', 'a', '--text', 'Done.', ...flags);
      assert.equal(r.code, 0);
      assert.match(r.err, /comment on finding a STILL HAS NO ANSWER: this outcome doesn\u2019t say which comment/);
      assert.equal(stored(dir).outcome, 'Done.', 'it is saved all the same');
      const left = await both(dir, `${status}, never seen`);
      assert.deepEqual([left.does.a, left.cmd.answers], ['answer', 1], String(status));
      // edited after it was read
      const read = await sumSeen(dir);
      await save({ target: 'finding:a', comment: 'Stop, now' });
      const late = await cli('outcome', dir, '--finding', 'a', '--text', 'Going ahead.', '--answers', read, ...flags);
      assert.match(late.err, /STILL HAS NO ANSWER: it isn\u2019t the one this outcome answers/);
      assert.equal((await both(dir, `${status}, edited`)).does.a, 'answer', String(status));
      // read, and answered
      const last = await cli('outcome', dir, '--finding', 'a', '--text', 'So.', '--answers', await sumSeen(dir), ...flags);
      assert.doesNotMatch(last.err, /NO ANSWER/);
      const now = await both(dir, `${status}, answered`);
      assert.deepEqual([now.does.a, now.cmd.answers], [settled, 0], String(status));
      // a later outcome needn't name it again
      assert.doesNotMatch((await cli('outcome', dir, '--finding', 'a', '--text', 'Done.', '--status', 'fixed')).err, /NO ANSWER/);
      assert.equal((await both(dir, 'later')).does.a, 'done');
    });
  }
  // nothing to answer, nothing said; only a finding's comment has a sum
  const none = folder({ now: ONE, rated: skip });
  assert.doesNotMatch((await cli('outcome', none, '--finding', 'a', '--text', 'x', '--status', 'fixed')).err, /NO ANSWER/);
  const wrong = await cli('outcome', none, '--on', 'doc', '--text', 'x', '--answers', 'y');
  assert.deepEqual([wrong.code, wrong.err], [1, '--answers is only for an outcome on a finding']);
});

test('a record of decisions that can\u2019t be read stops the command, and the page says so', async () => {
  for (const name of ['findings-provenance.yaml', 'provenance.yaml']) {
    for (const text of ['finding:a: {origin: own\n  bad', '- a\n- list\n']) {
      const dir = folder({ now: ONE, rated: { a: item('skip', security), b: 'skip' }, files: { [name]: text } });
      const r = await findingsCli(dir);
      assert.equal(r.code, 1, name);
      assert.match(r.err, new RegExp(`review/${name} can\u2019t be read`));
      assert.match(r.out, /^WAITING FOR THE REVIEWER: can\u2019t tell/m);
      assert.deepEqual((await both(dir, name)).does, { a: 'wait', b: 'wait' });
    }
    const empty = folder({ now: ONE, rated: skip, files: { [name]: '# nothing yet\n' } });
    assert.equal((await findingsCli(empty)).code, 0, 'an empty one is no decisions');
  }
});

test('a verdict covers what the page showed: one from before something came back is refused', async () => {
  const dir = folder({ now: ONE, rated: { a: item('look', security), b: 'look' } });
  await serving(dir, async (s, save) => {
    const before = await versionOf(s);
    const refused = async (v) => {
      const { errors } = await save({ target: 'at:findings', verdict: 'accept' }, v);
      assert.match(errors[0].message, /have changed since this page was drawn\. Reload/);
      assert.equal(errors[0].extensions.code, 'CONFLICT');
    };
    outcome(dir, { finding: 'b' }, 'I disagree', { adapter, status: 'not-fixed' });
    await refused(before);
    const second = await versionOf(s);
    outcome(dir, { finding: 'b' }, 'For another reason', { adapter, status: 'not-fixed' });
    await refused(second);
    const third = await versionOf(s);
    writeFileSync(path.join(dir, 'review/findings-provenance.yaml'), JSON.stringify({ 'finding:a': { origin: 'own', of: sum(ONE, 'a'), 'specialist-review': { outcome: 'needs-approval', decision: 'd', specialist: 'security' } } }));
    await refused(third);
    const fourth = await versionOf(s);
    writeFileSync(path.join(dir, 'review/findings-provenance.yaml'), JSON.stringify({ 'finding:a': { origin: 'own', of: sum(ONE, 'a'), 'specialist-review': { outcome: 'needs-approval', decision: 'something else', specialist: 'security' } } }));
    await refused(fourth);
    assert.deepEqual(await doesOf(dir), { a: 'wait', b: 'wait' });
    await save({ target: 'at:findings', verdict: 'accept' }, await versionOf(s));
    assert.deepEqual(await doesOf(dir), { a: 'go', b: 'go' });
    // a comment doesn't make the page out of date
    const last = await versionOf(s);
    await save({ target: 'finding:a', comment: 'x' });
    assert.equal(await versionOf(s), last);
    assert.equal(last.split('.')[0], before.split('.')[0]);
  });
});

test('a verdict without a version is refused when it isn\u2019t the one on file; a save without a verdict keeps it', async () => {
  const dir = folder({ now: ONE, rated: look });
  await serving(dir, async (s, save) => {
    assert.ok((await save({ target: 'finding:a', verdict: 'overrule', comment: 'x' })).errors);
    await save({ target: 'finding:a', verdict: 'overrule' }, await versionOf(s));
    assert.equal((await save({ target: 'finding:a', comment: 'x' })).data.answer.verdict, 'overrule');
    assert.equal((await save({ target: 'finding:a', verdict: 'overrule', comment: 'y' })).data.answer.comment, 'y');
    assert.ok((await save({ target: 'finding:a', verdict: null, comment: 'y' })).errors);
    assert.ok((await save({ target: 'finding:a', verdict: 'accept', comment: 'y' })).errors);
    // a page that still has the dismissal they took back can't put it back with a comment
    assert.equal((await save({ target: 'finding:a', verdict: null, comment: 'y' }, await versionOf(s))).data.answer.verdict, null);
    assert.ok((await save({ target: 'finding:a', verdict: 'overrule', comment: 'z' })).errors);
    assert.equal(stored(dir).verdict, undefined);
  });
});

test('records from before wording was kept are called that, and count once stamped', async () => {
  const answers = [{ finding: 'a', outcome: 'x', status: 'fixed' }, { finding: 'b', verdict: 'overrule' }];
  const r = await both(folder({ now: ONE, rated: look, files: { 'answers.yaml': { answers } } }), 'old');
  assert.deepEqual(r.does, { a: 'wait', b: 'wait' });
  for (const f of r.cmd.findings) assert.match(f.why, /recorded before findings\u2019 wording was kept, so it can\u2019t be matched/);
  assert.deepEqual((await both(folder({ now: ONE, rated: look, answers }), 'stamped')).does, { a: 'done', b: 'dismissed' });
  const rerun = await both(folder({ now: RERUN, was: ONE, rated: look, answers }), 'rerun');
  assert.doesNotMatch(rerun.cmd.findings[0].why, /wording was kept/);
});

test('a correction of a rating holds for the wording it was made on, and its sum is kept with it', async () => {
  const dir = folder({ now: ONE, rated: skip });
  await serving(dir, async (s) => {
    await query(s, 'mutation { setFactor(target: "finding:a", factor: "impact", value: "high") { rating { level } } }');
    await query(s, 'mutation { setFactor(target: "finding:a", factor: "decided", value: "no") { rating { level } } }');
  });
  assert.equal(stored(dir)['factors-of'], sum(ONE, 'a'));
  assert.equal((await both(dir, 'corrected')).does.a, 'wait');
});

test('how the text is broken over lines doesn\u2019t matter to what is on record', () => {
  const of = (text) => findingSum({ finding: 'a', wording: ['a', 'code', text] });
  assert.equal(of('one two\n  three '), of('one two three'));
  assert.notEqual(of('one two'), of('one too'));
});

test('in the middle of a revision the command reads the files as they are, not the copy the page shows', async () => {
  const dir = folder({ now: ONE, rated: skip });
  assert.equal(markRevising(dir, undefined, { adapter, err: () => {} }), 0);
  const next = folder({ now: CHANGED, rated: look });
  for (const f of ['findings.yaml', 'findings-attention.json']) writeFileSync(path.join(dir, 'review', f), readFileSync(path.join(next, 'review', f)));
  const r = await findingsNow(dir, { adapter, ...who(dir) });
  assert.deepEqual(r.findings.map((f) => f.does), ['wait', 'wait']);
  outcome(dir, { finding: 'a' }, 'Done.', { adapter, status: 'fixed' });
  assert.equal((await findingsNow(dir, { adapter, ...who(dir) })).findings[0].does, 'done');
});

test('which specialists decide alone, from the profile\'s table', () => {
  const table = (rows) => `# P\n\n| Area | Specialist | Decides alone |\n| --- | --- | --- |\n${rows}\n\ntext | yes | yes\n`;
  assert.deepEqual([...decidesAlone(table('| A | Specialist agent: Security | Yes |\n| B | ux | yes |\n| F | policy | Yes, except policy |\n| G | bold | **Yes** |\n| C | tests | No |\n| D | x | |\n| E | | Yes |'))], ['security', 'ux']);
  assert.deepEqual([...decidesAlone('| Specialist | Yes |\n| --- | --- |\n| a | Yes |')], []);
  assert.deepEqual([...decidesAlone(null)], []);
});

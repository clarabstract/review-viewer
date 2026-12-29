// What is on record about a finding counts only for the finding it was made
// of (src/finding-records.mjs). Each case writes a package's review files, as
// a run, a reviewer and a thread leave them, and is asked of both: the
// `findings` command and the page served from the same folder must agree on
// every finding and on how many wait.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
import { findingsNow, markRevising, outcome, reply, runCli, startServer } from '../src/review-server.mjs';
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
    { key: 'findings', title: 'Findings', accepts: ['verdict', 'comment'], broken, blocks: [{ block: 'items', group: 'level', items: found.map((f) => ({ id: `finding:${f.id}`, kind: 'finding', what: `a ${f.kind ?? 'code'} finding`, title: f.id, body: f.text, severity: f.severity ?? 'low', run: textSum(text), target: { finding: f.id } })) }] },
    { key: 'doc', title: 'Doc', blocks: [{ block: 'items', items: [{ id: 'doc', kind: 'file', title: 'doc', target: { on: 'doc' } }] }] },
  ] };
};
const adapter = docAdapter({
  ...stub, doc: (m) => m.doc, targets: undefined, render: undefined, check: undefined,
  load: (dir, reader = folderReader(dir)) => ({ model: { doc: docOf(reader.exists(FINDINGS) ? reader.read(FINDINGS) : 'findings: []') }, lines: [] }),
  files: { ...stub.files, snapshot: () => [FINDINGS], state: () => true, watch: [FINDINGS] },
  attention: { ...stub.attention, file: ['review/attention.json', { file: 'review/findings-attention.json', of: FINDINGS }], targetOf: (ref) => (ref.startsWith('finding:') ? ref : `on:${ref}`) },
});
const textOf = (found, run = 1) => JSON.stringify({ run, findings: Object.entries(found).map(([id, text]) => ({ id, text })) });
const targetsOf = (text) => docTargets(docOf(text));
const sum = (text, id) => findingSum(targetsOf(text).findings.find((f) => f.finding === id));
const V = { look: ['no', 'high', 'high'], maybe: ['no', 'low', 'high'], skip: ['no', 'low', 'low'] }; // by the stand-in rule
const item = (l, over = {}) => ({ factors: { decided: { value: V[l][0], origin: 'own', why: 'w' }, uncertainty: { value: 'low', why: 'w' }, impact: { value: V[l][1], why: 'w' }, leverage: { value: V[l][2], why: 'w' } }, specialist: null, level: { look: 'review' }[l] ?? l, ...over });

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
const serve = (dir, watchFiles = false) => startServer(dir, { adapter, ...who(dir), out: () => {}, log: () => {}, watchFiles });

// What both say, after checking that they say the same.
async function both(dir, name) {
  const cmd = await findingsNow(dir, { adapter, ...who(dir) });
  const s = await serve(dir);
  try {
    const { review } = (await query(s, REVIEW)).data;
    const page = selectReview(review, review);
    const states = Object.fromEntries(review.findings.map((f) => [f.finding, page.get(`finding:${f.finding}`)]));
    const says = { go: ['skip', 'decided'], wait: ['open'], specialist: ['specialist'], answer: ['answer', 'fixed', 'moot', 'logged'], done: ['fixed', 'moot', 'logged'], undo: ['decided'], dismissed: ['decided'] };
    for (const f of cmd.findings) {
      // one rated Maybe is worked on, and stays on the page for them to decide
      assert.ok(says[f.does].includes(states[f.id].state) || (f.does === 'go' && states[f.id].because === 'maybe'), `${name}: ${f.id}: the command says ${f.does}, the page ${states[f.id].state}`);
      assert.equal(['undo', 'dismissed'].includes(f.does), states[f.id].because === 'dismissed', `${name}: ${f.id}`);
    }
    const open = Object.values(states).filter((t) => t.state === 'open' && t.because !== 'maybe').length;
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
  // logged: only a low one nobody else is on is left as it is
  ['logged, one rated Skip and one rated Look', { now: ONE, rated: { a: 'skip', b: 'look' }, answers: ['a', 'b'].map((finding) => ({ finding, outcome: 'x', status: 'logged' })) }, { a: 'done', b: 'wait' }],
  ['logged, in an approved list', { now: ONE, rated: skip, answers: [...APPROVED, { finding: 'a', outcome: 'x', status: 'logged' }] }, { a: 'done', b: 'go' }],
  ['logged, but agreed to by itself', { now: ONE, rated: skip, answers: [{ finding: 'a', verdict: 'accept', outcome: 'x', status: 'logged' }] }, { a: 'go', b: 'go' }],
  ['logged, but with a specialist', { now: ONE, rated: { a: item('skip', security), b: 'skip' }, answers: [{ finding: 'a', outcome: 'x', status: 'logged' }] }, { a: 'specialist', b: 'go' }],
  ['logged, but a specialist decided it', { now: ONE, rated: { a: item('skip', security), b: 'skip' }, open: decided(sum(ONE, 'a')), answers: [{ finding: 'a', outcome: 'x', status: 'logged' }] }, { a: 'go', b: 'go' }],
  ['logged, rated Skip though a mistake would cost', { now: ONE, rated: { a: item('skip', { factors: { ...item('skip').factors, impact: { value: 'medium', why: 'w' } } }), b: 'skip' }, answers: [{ finding: 'a', outcome: 'x', status: 'logged' }] }, { a: 'go', b: 'go' }],
  ['logged, then found again', { now: RERUN, was: ONE, rated: skip, answers: [{ finding: 'a', outcome: 'x', status: 'logged' }] }, { a: 'go', b: 'go' }],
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
  ['one rated Maybe is worked on, one rated Look waits', { now: ONE, rated: { a: 'maybe', b: 'look' } }, { a: 'go', b: 'wait' }],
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
const serving = async (dir, fn, watch = false) => {
  const s = await serve(dir, watch);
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
    const p = await versionOf(s);
    await query(s, 'mutation($p: String) { setFactor(target: "finding:a", factor: "impact", value: "high", seenVersion: $p) { rating { level } } }', { p });
    await query(s, 'mutation($p: String) { setFactor(target: "finding:a", factor: "decided", value: "no", seenVersion: $p) { rating { level } } }', { p });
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

// ---- v0.28.1: fixes from the review of v0.28.0 ------------------------------------

const OPEN_FILE = 'review/findings-provenance.yaml';
const recorded = (dir, file = OPEN_FILE) => parse(readFileSync(path.join(dir, file), 'utf8'));
// a true hand-back holds no decision
const block = (outcome, over = {}, of = sum(ONE, 'a')) => ({ 'finding:a': { origin: 'own', of, 'specialist-review': { specialist: 'test adequacy', outcome, ...(outcome === 'cant-decide' ? {} : { decision: 'd' }), why: 'w', ...over } } });

test('a specialist\u2019s block holds a finding whoever its rating names, also one written on a decision of the reviewer\u2019s', async () => {
  for (const outcome of ['needs-approval', 'cant-decide']) {
    const why = outcome === 'cant-decide' ? /couldn\u2019t decide/ : /needs the reviewer\u2019s approval/;
    for (const over of [{}, { specialist: undefined }, { specialist: 'nobody' }]) {
      const r = await both(folder({ now: ONE, rated: skip, open: block(outcome, over) }), outcome);
      assert.deepEqual(r.does, { a: 'wait', b: 'go' });
      assert.match(r.cmd.findings[0].why, why);
      assert.equal(r.cmd.findings[0].ignored, null);
    }
    // routed to another specialist it waits for that one; on another wording it is about nothing here
    assert.equal((await both(folder({ now: ONE, rated: { a: item('skip', security), b: 'skip' }, open: block(outcome) }), outcome)).does.a, 'specialist');
    assert.equal((await both(folder({ now: CHANGED, rated: skip, open: block(outcome) }), outcome)).does.a, 'go');
    const told = { 'finding:a': { ...block(outcome)['finding:a'], origin: 'told', quote: 'q', date: '2026-12-22' } };
    assert.equal((await both(folder({ now: ONE, rated: skip, open: told }), outcome)).does.a, 'wait');
  }
  // and it still can't let one go: decided, on a finding the rating doesn't send anywhere
  assert.equal((await both(folder({ now: ONE, rated: look, open: block('decided', { specialist: 'security' }) }), 'decided')).does.a, 'wait');
});

test('a decision the reviewer types settles a specialist\u2019s that needed their approval', async () => {
  for (const rated of [{ a: 'look', b: 'skip' }, { a: item('look', { specialist: 'test adequacy' }), b: 'skip' }]) {
    const byIt = { 'finding:a': { origin: 'specialist', specialist: 'test adequacy', decision: 'd', why: 'w', checked: ['x'], date: '2026-12-15', of: sum(ONE, 'a') } };
    for (const open of [block('needs-approval'), byIt]) {
      const dir = folder({ now: ONE, rated, open });
      assert.equal((await both(dir, 'before')).does.a, 'wait');
      await serving(dir, async (s) => {
        const r = await say(s, 'a', 'Do the second one.', await versionOf(s));
        assert.equal(r.errors ?? null, null);
      });
      const after_ = await both(dir, 'after');
      assert.equal(after_.does.a, 'go');
      assert.equal(after_.cmd.findings[0].decision.quote, 'Do the second one.');
      const kept = recorded(dir)['finding:a'];
      assert.deepEqual([kept.origin, kept['specialist-review'].outcome, kept['specialist-review'].decision], ['told', 'decided', 'd']);
      // it was said on this wording only
      change(dir, CHANGED, rated);
      assert.equal((await both(dir, 'reworded')).does.a === 'go', false);
    }
  }
});

test('a finding its specialist hasn\u2019t looked at takes no decision of the reviewer\u2019s, and nothing is written', async () => {
  const dir = folder({ now: ONE, rated: { a: item('look', security), b: 'look' } });
  await serving(dir, async (s, save) => {
    const files = () => ['review/answers.yaml', 'review/questions.yaml', OPEN_FILE].map((f) => (existsSync(path.join(dir, f)) ? readFileSync(path.join(dir, f), 'utf8') : null));
    const before = files();
    const now = await versionOf(s);
    for (const r of [await say(s, 'a', 'Do it', now), await correct(s, 'a', 'decided', 'yes', now), await query(s, 'mutation { findDecision(target: "finding:a") { on } }')]) {
      assert.match(r.errors[0].message, /security specialist hasn\u2019t reviewed this yet/);
    }
    assert.deepEqual(files(), before);
    // the other factors, and a finding that is the reviewer's, are as they were
    assert.equal((await correct(s, 'a', 'impact', 'low', now)).errors ?? null, null);
    assert.equal((await say(s, 'b', 'Do it', await versionOf(s))).errors ?? null, null);
    // and it can still be dismissed
    await save({ target: 'finding:a', verdict: 'overrule' }, await versionOf(s));
  });
  assert.deepEqual(await doesOf(dir), { a: 'dismissed', b: 'go' });
});

test('test-adequacy, as the rater writes it, is the specialist test adequacy', async () => {
  const r = await both(folder({ now: ONE, rated: { a: item('skip', { specialist: 'test-adequacy' }), b: 'look' }, open: block('needs-approval') }), 'kebab');
  assert.equal(r.does.a, 'wait');
  assert.equal(r.cmd.findings[0].ignored, null);
  assert.ok(decidesAlone('| Specialist | Decides alone |\n| --- | --- |\n| Test adequacy | yes |').has('test adequacy'));
});

const correct = (s, id, factor, value, page) => query(s, 'mutation($t: ID!, $f: String!, $v: String!, $p: String) { setFactor(target: $t, factor: $f, value: $v, seenVersion: $p) { rating { level } } }', { t: `finding:${id}`, f: factor, v: value, p: page });
const say = (s, id, text, page) => query(s, 'mutation($t: ID!, $x: String!, $p: String) { sayDecision(target: $t, text: $x, seenVersion: $p) { rating { level } } }', { t: `finding:${id}`, x: text, p: page });
const change = (dir, text, rated) => {
  const from = folder({ now: text, rated });
  for (const f of ['findings.yaml', 'findings-attention.json']) writeFileSync(path.join(dir, 'review', f), readFileSync(path.join(from, 'review', f)));
};
// the same, under a server that watches the folder, once it has seen it
const changeUnder = async (s, dir, text, rated) => {
  const before = await versionOf(s);
  change(dir, text, rated);
  for (let i = 0; i < 100 && (await versionOf(s)) === before; i++) await new Promise((r) => { setTimeout(r, 50); });
  assert.notEqual(await versionOf(s), before, 'the server never saw the change');
};
const refusedAsStale = ({ errors }) => {
  assert.match(errors[0].message, /^Not saved: the findings have changed since this page was drawn\. Reload/);
  assert.deepEqual([errors[0].extensions.code, errors[0].extensions.reload], ['CONFLICT', true]);
};

test('a correction or a decision on a finding is refused from a page that shows other words, and never from one that shows these', async () => {
  const dir = folder({ now: ONE, rated: look });
  await serving(dir, async (s) => {
    const old = await versionOf(s);
    await changeUnder(s, dir, CHANGED, look);
    for (const page of [old, null, 'bogus']) {
      refusedAsStale(await correct(s, 'a', 'decided', 'yes', page));
      refusedAsStale(await say(s, 'a', 'Do as it suggests', page));
    }
    assert.deepEqual(await doesOf(dir), { a: 'wait', b: 'wait' });
    assert.equal(existsSync(path.join(dir, OPEN_FILE)), false, 'nothing is recorded');
    // b reads the same on the old page; and a level changed by a correction just before doesn't make a page old
    assert.equal((await correct(s, 'b', 'decided', 'yes', old)).errors, null);
    const now = await versionOf(s);
    assert.equal((await correct(s, 'b', 'decided', 'no', now)).errors, null);
    assert.equal((await correct(s, 'b', 'impact', 'low', now)).errors, null);
    assert.equal((await say(s, 'a', 'Refuse it', now)).errors, null);
    // what isn't a finding needs no version
    assert.equal((await query(s, 'mutation { setFactor(target: "on:doc", factor: "impact", value: "low") { rating { level } } }')).errors?.[0]?.message ?? 'on:doc has no rating', 'on:doc has no rating');
  }, true);
  assert.deepEqual(recorded(dir)['finding:a'].of, sum(CHANGED, 'a'));
  assert.equal(stored(dir).decision.of, sum(CHANGED, 'a'));
});

test('a found decision, or a proposed verdict on a finding or its list, is refused from a page that shows other words', async () => {
  const dir = folder({ now: ONE, rated: look });
  const use = (s, q, page) => query(s, 'mutation($q: ID!, $fp: String!, $p: String) { actOnProposal(question: $q, action: use, fp: $fp, seenVersion: $p) { question { id } } }', { q: q.id, fp: q.proposalView.fp, p: page });
  await serving(dir, async (s) => {
    const old = await versionOf(s);
    await changeUnder(s, dir, CHANGED, look);
    const asked = (await query(s, 'mutation { findDecision(target: "finding:a") { question { id } } }')).data.findDecision.question.id;
    reply(dir, asked, 'Here.', { adapter, proposal: { quote: 'refuse it', date: '2026-12-01' } });
    const onList = (await query(s, 'mutation { ask(target: "at:findings", text: "All of them?") { id } }')).data.ask.id;
    reply(dir, onList, 'Yes.', { adapter, proposal: { verdict: 'accept' } });
    let q;
    let l;
    for (let i = 0; i < 100 && !l?.proposalView; i++) { // the server reads what the command wrote
      await new Promise((r) => { setTimeout(r, 50); });
      [q, l] = (await query(s, '{ review { questions { id proposalView { fp } } } }')).data.review.questions;
    }
    refusedAsStale(await use(s, q, old));
    refusedAsStale(await use(s, l, old));
    refusedAsStale(await use(s, q, null));
    assert.equal(existsSync(path.join(dir, OPEN_FILE)), false);
    assert.equal((await use(s, q, await versionOf(s))).errors, null);
    assert.equal((await use(s, l, await versionOf(s))).errors, null);
  }, true);
  assert.deepEqual(recorded(dir)['finding:a'], { origin: 'told', quote: 'refuse it', date: '2026-12-01', of: sum(CHANGED, 'a') });
});

const printed = async (dir) => {
  const lines = [];
  const { log } = console;
  console.log = (l) => lines.push(l);
  try { await runCli(['node', 'x', 'findings', dir, '--reviewers-root', path.join(dir, 'people'), '--reviewer', 'ann'], { adapter }); } finally { console.log = log; }
  return lines;
};

test('what the reviewer decided is an instruction only for the wording they decided on', async () => {
  const dir = folder({ now: ONE, rated: look });
  await serving(dir, async (s) => { await say(s, 'a', 'Refuse it', await versionOf(s)); });
  const told = recorded(dir)['finding:a'];
  assert.deepEqual([told.origin, told.quote, told.of], ['told', 'Refuse it', sum(ONE, 'a')]);
  const first = await printed(dir);
  assert.match(first[0], /^GO a .*reviewer\u2019s own decision/);
  assert.match(first[1], /^ {2}REVIEWER DECIDED \(.*\): Refuse it$/);
  const never = async (d, name, does) => {
    const lines = await printed(d);
    assert.doesNotMatch(lines.join('\n'), /REVIEWER DECIDED|own decision|also said what to do/, name);
    assert.match(lines[0], new RegExp(`^${does} a `), name);
    assert.match(lines[1], /DECISION ON RECORD, NOT USED: the reviewer\u2019s own .*no instruction/, name);
    await both(d, name);
  };
  // the id comes back with other words: the answer still there, gone, and the entry moved to the record (as commit-records.mjs does)
  change(dir, CHANGED, skip);
  await never(dir, 'answer there', 'WAIT');
  writeFileSync(path.join(dir, 'review/answers.yaml'), 'answers: []\n');
  await never(dir, 'answer gone', 'GO');
  await never(folder({ now: CHANGED, rated: skip, provenance: { 'finding:a': told } }), 'moved', 'GO');
  assert.match((await printed(folder({ now: ONE, rated: skip, provenance: { 'finding:a': told } })))[1], /REVIEWER DECIDED/, 'moved, the same words');
  // one from before v0.28.1 says no wording
  const { of: _of, ...old } = told;
  await never(folder({ now: ONE, rated: skip, open: { 'finding:a': old } }), 'no of', 'GO');
  await never(folder({ now: ONE, rated: look, answers: [{ finding: 'a', factors: { decided: 'yes' }, decision: { quote: 'Refuse it', date: '2026-12-01', how: 'typed' } }] }), 'no of, corrected by it', 'WAIT');
  // corrected again on the new wording: the decision is still of the old one
  await never(folder({ now: CHANGED, rated: look, answers: [{ finding: 'a', factors: { decided: 'yes' }, decision: { quote: 'Refuse it', date: '2026-12-01', how: 'typed', of: sum(ONE, 'a') } }] }), 'corrected since', 'WAIT');
});

test('a dismissal lost from answers.yaml makes the finding wait; one taken back, or of other words, doesn\u2019t', async () => {
  const dir = folder({ now: ONE, rated: skip });
  const file = path.join(dir, 'review/answers.yaml');
  await serving(dir, async (s, save) => {
    await save({ target: 'finding:a', verdict: 'overrule' }, await versionOf(s));
    assert.equal((await doesOf(dir)).a, 'dismissed');
    const kept = readFileSync(file, 'utf8');
    for (const text of ['answers: []\n', 'answers:\n', '# nothing\n', '{}\n', null]) {
      if (text === null) rmSync(file); else writeFileSync(file, text);
      const r = await both(dir, String(text));
      assert.deepEqual(r.does, { a: 'wait', b: 'go' }, String(text));
      assert.match(r.cmd.findings[0].why, /was dismissed on the review page, and that answer has gone from review\/answers\.yaml/);
    }
    // a save on something else doesn't forget it
    await save({ target: 'finding:b', comment: 'x' });
    assert.equal((await doesOf(dir)).a, 'wait');
    writeFileSync(file, kept);
    assert.equal((await doesOf(dir)).a, 'dismissed');
    await save({ target: 'finding:a', verdict: null }, await versionOf(s));
    assert.deepEqual(await doesOf(dir), { a: 'go', b: 'go' }, 'taken back');
    // lost, then agreed to
    await save({ target: 'finding:a', verdict: 'overrule' }, await versionOf(s));
    writeFileSync(file, 'answers: []\n');
    await save({ target: 'finding:a', verdict: 'accept' }, await versionOf(s));
    assert.equal((await doesOf(dir)).a, 'go');
    writeFileSync(file, 'answers: []\n');
    assert.equal((await doesOf(dir)).a, 'go', 'the agreement took its place');
    await save({ target: 'finding:a', verdict: 'overrule' }, await versionOf(s));
  });
  writeFileSync(file, 'answers: []\n');
  change(dir, CHANGED, skip);
  assert.equal((await both(dir, 'other words')).does.a, 'go');
  // a list approved before or after the dismissal doesn't let it go once that is lost, rated or not; approved again since, it does
  for (const rated of [look, {}]) {
    const listed = folder({ now: ONE, rated, answers: [...APPROVED, { finding: 'a', verdict: 'overrule' }] });
    await serving(listed, async (s, save) => {
      const all = parse(readFileSync(path.join(listed, 'review/answers.yaml'), 'utf8')).answers;
      writeFileSync(path.join(listed, 'review/answers.yaml'), JSON.stringify({ answers: all.filter((e) => e.finding !== 'a') }));
      assert.deepEqual((await both(listed, 'in an approved list')).does, { a: 'wait', b: 'go' });
      await save({ target: 'at:findings', verdict: null }, await versionOf(s));
      await save({ target: 'at:findings', verdict: 'accept' }, await versionOf(s));
      assert.deepEqual((await both(listed, 'approved again')).does, { a: 'go', b: 'go' });
    });
  }
  // one from before the record was kept is in it once a server has started
  const before = folder({ now: ONE, rated: skip, answers: [{ finding: 'a', verdict: 'overrule' }] });
  await serving(before, async () => {});
  writeFileSync(path.join(before, 'review/answers.yaml'), 'answers:\n');
  assert.equal((await both(before, 'an older dismissal')).does.a, 'wait');
  writeFileSync(path.join(dir, 'review/dismissals.yaml'), '{oops');
  assert.ok((await findingsNow(dir, { adapter, ...who(dir) })).broken.some((b) => /dismissals\.yaml can\u2019t be read/.test(b)));
  assert.equal((await doesOf(dir)).a, 'wait');
});

// ---- v0.29.1: fixes from the review of v0.28.1 ------------------------------------

const claims = (origin, over = {}) => { const i = item('look', over); return { ...i, level: 'skip', factors: { ...i.factors, decided: { value: 'yes', origin, why: 'w' } } }; };
const toldOf = (of, quote = 'Refuse it') => ({ 'finding:a': { origin: 'told', quote, date: '2026-12-22', ...(of ? { of } : {}) } });

test('a Skip that rests on a decision the rater claims goes ahead only with a record of one for the wording now', async () => {
  const as = async (rating, given = {}) => {
    const r = await both(folder({ now: CHANGED, rated: { a: rating, b: 'skip' }, ...given }), JSON.stringify([rating.factors.decided, given]));
    return [r.does.a, r.cmd.findings[0].why];
  };
  const now = sum(CHANGED, 'a');
  for (const origin of ['told', 'built-on', 'from-solution', 'own', undefined]) {
    const [does, why] = await as(claims(origin));
    assert.equal(does, 'wait', `${origin}, nothing on record`);
    assert.match(why, /rests on a decision .* isn\u2019t on record/);
    for (const [of, says] of [[sum(ONE, 'a'), /on an earlier wording/], [null, /can\u2019t be matched/]]) {
      const [d, w] = await as(claims(origin), { open: toldOf(of) });
      assert.equal(d, 'wait', `${origin}, of ${of}`);
      assert.match(w, says);
    }
    // the writing agent's own account of where it came from is nobody's decision
    assert.equal((await as(claims(origin), { open: { 'finding:a': { origin: origin ?? 'own', of: now } } }))[0], 'wait');
    assert.equal((await as(claims(origin), { open: { 'finding:a': { origin: 'told', of: now } } }))[0], 'wait', 'no words of theirs');
    for (const where of ['open', 'provenance']) assert.equal((await as(claims(origin), { [where]: toldOf(now) }))[0], 'go', `${origin}, in ${where}`);
  }
  assert.equal((await as(claims('specialist')))[0], 'wait');
  assert.equal((await as(claims('specialist'), { open: decided(sum(ONE, 'a')) }))[0], 'wait');
  assert.equal((await as(claims('specialist'), { open: decided(now) }))[0], 'go');
  assert.equal((await as(claims('specialist'), { open: toldOf(now) }))[0], 'go', 'the reviewer decided it themselves');
  // rated Skip whatever was decided, and what the reviewer agreed to, need no record
  const low = claims('told');
  low.factors.impact.value = 'low';
  low.factors.leverage.value = 'low';
  assert.equal((await as(low))[0], 'go');
  assert.equal((await as(claims('told'), { answers: APPROVED }))[0], 'go');
});

test('"already decided" set back to the rater\u2019s yes is refused when nothing on record backs that up', async () => {
  const dir = folder({ now: ONE, rated: { a: claims('told'), b: 'look' } });
  await serving(dir, async (s) => {
    assert.equal((await correct(s, 'a', 'decided', 'no', await versionOf(s))).errors, null);
    const { errors } = await correct(s, 'a', 'decided', 'yes', await versionOf(s));
    assert.match(errors[0].message, /^Not saved: its rating rests on a decision/);
    assert.deepEqual(stored(dir).factors, { decided: 'no' });
    assert.equal((await say(s, 'a', 'Do it', await versionOf(s))).errors, null);
    assert.equal((await doesOf(dir)).a, 'go');
  });
});

test('what the reviewer does again on a finding whose words changed counts for the words now, and nothing else they did before does', async () => {
  // the same correction
  const maybe = { a: 'maybe', b: 'look' };
  const dir = folder({ now: ONE, rated: maybe });
  await serving(dir, async (s, save) => {
    await correct(s, 'a', 'leverage', 'low', await versionOf(s));
    await save({ target: 'finding:a', verdict: 'accept' }, await versionOf(s));
    assert.equal((await doesOf(dir)).a, 'go');
    await changeUnder(s, dir, CHANGED, maybe);
    assert.equal((await doesOf(dir)).a, 'wait');
    const was = stored(dir)['verdict-of'];
    assert.equal((await correct(s, 'a', 'leverage', 'low', await versionOf(s))).errors, null);
    assert.equal(stored(dir)['factors-of'], sum(CHANGED, 'a'));
    assert.equal(stored(dir)['verdict-of'], was, 'the agreement was with the old words');
    assert.equal((await doesOf(dir)).a, 'go');
  }, true);
  // a verdict given again doesn't bring back a correction
  const other = folder({ now: ONE, rated: look });
  await serving(other, async (s, save) => {
    await correct(s, 'a', 'decided', 'yes', await versionOf(s));
    await changeUnder(s, other, CHANGED, look);
    const was = stored(other)['factors-of'];
    await save({ target: 'finding:a', verdict: 'accept' }, await versionOf(s));
    assert.equal(stored(other)['factors-of'], was);
    await save({ target: 'finding:a', verdict: null }, await versionOf(s));
    assert.equal((await doesOf(other)).a, 'wait');
  }, true);
});

test('a decision typed on a finding whose words changed counts, the same words or others; the old one isn\u2019t shown as made on it', async () => {
  for (const words of ['Refuse it', 'Allow it']) {
    for (const extra of [{}, { 'specialist-review': { specialist: 'test adequacy', outcome: 'cant-decide', why: 'w', of: sum(CHANGED, 'a') } }]) {
      const dir = folder({ now: ONE, rated: look });
      await serving(dir, async (s) => {
        await say(s, 'a', 'Refuse it', await versionOf(s));
        await changeUnder(s, dir, CHANGED, look);
        if (Object.keys(extra).length) writeFileSync(path.join(dir, OPEN_FILE), JSON.stringify({ 'finding:a': { ...recorded(dir)['finding:a'], ...extra } }));
        const rating = async () => (await query(s, '{ review { attention { items { target decision { quote } } } } }')).data.review.attention.items.find((i) => i.target === 'finding:a');
        assert.equal((await rating()).decision, null);
        assert.equal((await doesOf(dir)).a, 'wait');
        assert.equal((await say(s, 'a', words, await versionOf(s))).errors, null);
        assert.deepEqual([(await rating()).decision.quote, recorded(dir)['finding:a'].quote, recorded(dir)['finding:a'].of], [words, words, sum(CHANGED, 'a')]);
        assert.equal((await doesOf(dir)).a, 'go');
        // on these words it is theirs now: another isn't put in its place
        assert.match((await say(s, 'a', 'Something else', await versionOf(s))).errors[0].message, /already records your decision/);
      }, true);
    }
  }
});

test('"Use this" with the verdict already on file counts for the words now', async () => {
  for (const [target, verdict, then] of [['finding:a', 'accept', 'go'], ['finding:a', 'overrule', 'dismissed'], ['at:findings', 'accept', 'go']]) {
    const dir = folder({ now: ONE, rated: look });
    await serving(dir, async (s, save) => {
      await save({ target, verdict }, await versionOf(s));
      await changeUnder(s, dir, CHANGED, look);
      assert.equal((await doesOf(dir)).a, 'wait');
      const id = (await query(s, 'mutation($t: ID!) { ask(target: $t, text: "Still?") { id } }', { t: target })).data.ask.id;
      reply(dir, id, 'Yes.', { adapter, proposal: { verdict } });
      let q;
      for (let i = 0; i < 100 && !q?.proposalView; i++) {
        await new Promise((r) => { setTimeout(r, 50); });
        [q] = (await query(s, '{ review { questions { id proposalView { fp } } } }')).data.review.questions;
      }
      const use = async (p) => query(s, 'mutation($q: ID!, $fp: String!, $p: String) { actOnProposal(question: $q, action: use, fp: $fp, seenVersion: $p) { question { id } } }', { q: id, fp: q.proposalView.fp, p });
      const page = await versionOf(s);
      assert.equal((await use(page)).errors, null);
      assert.equal((await doesOf(dir)).a, then, `${target} ${verdict}`);
      assert.equal((await use(page)).errors, null, 'pressed twice');
      // used, then the words change: the page from before is told so
      await changeUnder(s, dir, textOf({ a: 'a third thing', b: 'second' }, 3), look);
      refusedAsStale(await use(page));
    }, true);
  }
});

test('a page from many versions ago can still correct a finding whose words are the same', async () => {
  const dir = folder({ now: ONE, rated: look });
  await serving(dir, async (s) => {
    const old = await versionOf(s);
    for (let i = 0; i < 12; i++) await changeUnder(s, dir, textOf({ a: `version ${i}`, b: 'second' }, i + 2), look);
    assert.equal((await correct(s, 'b', 'decided', 'yes', old)).errors, null);
    refusedAsStale(await correct(s, 'a', 'decided', 'yes', old));
  }, true);
  assert.deepEqual(await doesOf(dir), { a: 'wait', b: 'go' });
});

const KEPT = 'review/dismissals.yaml';
test('an emptied or damaged dismissals.yaml holds everything, says so, and is put right without letting a dismissed finding go', async () => {
  const good = (dir) => { const l = recorded(dir, KEPT); return Array.isArray(l?.dismissals) && l.dismissals.every((d) => d.finding && d['verdict-of']); };
  const start = async (fn) => {
    const dir = folder({ now: ONE, rated: skip });
    await serving(dir, async (s, save) => {
      await save({ target: 'finding:a', verdict: 'overrule' }, await versionOf(s));
      await fn?.(dir, s, save);
    });
    return dir;
  };
  const lose = (dir) => writeFileSync(path.join(dir, 'review/answers.yaml'), 'answers: []\n');
  const texts = ['', ' \n', '# nothing\n', '{}\n', 'dismissals:\n', 'dismissals: {a: 1}\n', '- finding: a\n', 'dismissals: [a]\n', 'dismissals:\n  - finding: a\n', `dismissals:\n  - finding: a\n    verdict-of: ${sum(ONE, 'a').slice(0, 10)}`, '{oops'];
  for (const text of texts) {
    // while the server runs: it knows what was in it
    await start(async (dir, s, save) => {
      lose(dir);
      writeFileSync(path.join(dir, KEPT), text);
      const r = await findingsNow(dir, { adapter, ...who(dir) });
      assert.deepEqual(r.findings.map((f) => f.does), ['wait', 'wait'], JSON.stringify(text));
      assert.match(r.broken.join(), /review\/dismissals\.yaml .*(starts|saves)/);
      assert.ok((await query(s, '{ review { problems } }')).data.review.problems.some((p) => p.includes('dismissals.yaml')));
      await save({ target: 'finding:b', comment: 'x' });
      assert.ok(good(dir), JSON.stringify(text));
      const after_ = await both(dir, 'repaired');
      assert.deepEqual([after_.does.a, after_.cmd.broken], ['wait', []]);
      assert.match(after_.cmd.findings[0].why, /was dismissed on the review page/);
    });
    // while none ran: the answers say what was dismissed, and what they don't say may have been
    const kept = await start();
    writeFileSync(path.join(kept, KEPT), text);
    const at = await doesOf(kept);
    assert.deepEqual(at, { a: 'dismissed', b: 'wait' });
    await serving(kept, async () => {});
    const r = await both(kept, 'still in the answers');
    assert.deepEqual([r.does, good(kept)], [{ a: 'dismissed', b: 'wait' }, true], JSON.stringify(text));
    assert.match(r.cmd.findings[1].why, /may have been dismissed/);
    const lost = await start();
    lose(lost);
    writeFileSync(path.join(lost, KEPT), text);
    await serving(lost, async () => {});
    assert.deepEqual((await both(lost, 'lost from both')).does, { a: 'wait', b: 'wait' }, JSON.stringify(text));
    await serving(lost, async (s, save) => {
      await save({ target: 'at:findings', verdict: 'accept' }, await versionOf(s));
      assert.deepEqual(await doesOf(lost), { a: 'go', b: 'go' }, 'settled on the page');
      await save({ target: 'at:findings', verdict: null }, await versionOf(s));
      assert.deepEqual(await doesOf(lost), { a: 'go', b: 'go' }, 'and for good');
    });
  }
  // an entry that can still be read in a damaged file is kept, also of a finding that isn't listed now
  const part = await start();
  lose(part);
  writeFileSync(path.join(part, KEPT), `${readFileSync(path.join(part, KEPT), 'utf8')}  - finding: gone\n    verdict-of: AAAAAAAAAAAAAAAA\n  : [broken\n`);
  await serving(part, async () => {});
  assert.deepEqual(recorded(part, KEPT).dismissals.filter((d) => !d.maybe), [{ finding: 'a', 'verdict-of': sum(ONE, 'a') }, { finding: 'gone', 'verdict-of': 'AAAAAAAAAAAAAAAA' }]);
  // deleted while the server runs: it is written again
  await start(async (dir, s, save) => {
    lose(dir);
    rmSync(path.join(dir, KEPT));
    await save({ target: 'finding:b', comment: 'x' });
    assert.equal((await doesOf(dir)).a, 'wait');
  });
  // none, and nothing dismissed: nothing is wrong
  const never = folder({ now: ONE, rated: skip });
  assert.deepEqual((await both(never, 'never one')).does, { a: 'go', b: 'go' });
  assert.equal(existsSync(path.join(never, KEPT)), false);
});

test('a logged finding is written down with what it said, once, until it gets another outcome', async () => {
  const dir = folder({ now: ONE, rated: skip });
  const log = () => parse(readFileSync(path.join(dir, 'review/logged-findings.yaml'), 'utf8')).findings;
  const say = (text, status) => outcome(dir, { finding: 'a' }, text, { adapter, status });
  say('Not worth it.', 'logged');
  say('Rare, and harmless.', 'logged');
  assert.deepEqual(log().map(({ logged, ...e }) => e), [{ finding: 'a', why: 'Rare, and harmless.', said: ['a code finding', 'first'], of: sum(ONE, 'a') }]);
  // what was noted on it stays when it is logged again
  const file = path.join(dir, 'review/logged-findings.yaml');
  writeFileSync(file, readFileSync(file, 'utf8').replace('- finding: a', '- offered: 2026-12-24\n    finding: a'));
  say('Rare.', 'logged');
  assert.deepEqual([log()[0].offered, log()[0].why], ['2026-12-24', 'Rare.']);
  // the next run replaces the findings, not what was logged
  writeFileSync(path.join(dir, FINDINGS), textOf({ b: 'second' }, 2));
  assert.equal(log().length, 1);
  writeFileSync(path.join(dir, FINDINGS), ONE);
  say('Done after all.', 'fixed');
  assert.deepEqual(log(), []);
});

test('only a finding of low severity can be logged, and one whose rating or specialist says otherwise is taken out again', async () => {
  const bad = folder({ now: JSON.stringify({ findings: [{ id: 'a', text: 'first', severity: 'high' }] }), rated: { a: 'skip' } });
  assert.throws(() => outcome(bad, { finding: 'a' }, 'Later.', { adapter, status: 'logged' }), /only a finding of low severity can be logged.*a is high/);
  assert.equal(existsSync(path.join(bad, 'review/answers.yaml')), false);
  const dir = folder({ now: ONE, rated: { a: 'look', b: 'skip' } });
  const said = [];
  const was = console.error;
  console.error = (l) => said.push(l);
  try {
    for (const id of ['a', 'b']) assert.equal(await runCli(['node', 'cli', 'outcome', dir, '--finding', id, '--text', 'Later.', '--status', 'logged'], { adapter }), 0);
  } finally {
    console.error = was;
  }
  assert.equal(said.filter((l) => /IS NOT LOGGED/.test(l)).length, 1);
  assert.match(said.join('\n'), /Finding a IS NOT LOGGED.*WAIT/);
  assert.deepEqual(parse(readFileSync(path.join(dir, 'review/logged-findings.yaml'), 'utf8')).findings.map((e) => e.finding), ['b']);
});

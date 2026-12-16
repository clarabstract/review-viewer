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
import { findingSum, stamp } from '../src/finding-records.mjs';
import { folderReader } from '../src/readers.mjs';
import { docAdapter, docTargets } from '../src/review-doc.mjs';
import { findingsNow, markRevising, outcome, startServer } from '../src/review-server.mjs';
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
function folder({ now, was = now, rated = {}, answers = [], provenance = null, questions = null, reviewer = 'ann', files = {} }) {
  const dir = temp();
  cpSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture'), dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  const write = (name, value) => writeFileSync(path.join(dir, 'review', name), typeof value === 'string' ? value : JSON.stringify(value));
  if (now != null) write('findings.yaml', now);
  write('findings-attention.json', { version: 1, reviewer, skill: 's', scope: 'p', of: textSum(now ?? ''), items: Object.fromEntries(Object.entries(rated).map(([id, l]) => [`finding:${id}`, typeof l === 'string' ? item(l) : l])) });
  if (answers.length) write('answers.yaml', { answers: stamp(targetsOf(was), [], answers) });
  if (provenance) write('provenance.yaml', provenance);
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
    const says = { go: ['skip', 'decided'], wait: ['open'], specialist: ['specialist'], done: ['fixed', 'moot'], undo: ['decided'], dismissed: ['decided'] };
    for (const f of cmd.findings) {
      assert.ok(says[f.does].includes(states[f.id].state), `${name}: ${f.id}: the command says ${f.does}, the page ${states[f.id].state}`);
      assert.equal(['undo', 'dismissed'].includes(f.does), states[f.id].because === 'dismissed', `${name}: ${f.id}`);
    }
    const open = Object.values(states).filter((t) => t.state === 'open').length;
    assert.deepEqual([cmd.waiting, cmd.specialists], [open, Object.values(states).filter((t) => t.state === 'specialist').length], name);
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
  ['decided by a specialist', { now: ONE, rated: look, provenance: decided(sum(ONE, 'a')) }, { a: 'go', b: 'wait' }],
  ['decided on other words', { now: CHANGED, rated: look, provenance: decided(sum(ONE, 'a')) }, { a: 'wait', b: 'wait' }],
  ['decided, without saying on what', { now: ONE, rated: look, provenance: decided(undefined) }, { a: 'wait', b: 'wait' }],
  ['decided on other words, and routed', { now: CHANGED, rated: { a: item('skip', security), b: 'look' }, provenance: decided(sum(ONE, 'a')) }, { a: 'specialist', b: 'wait' }],
  ['decided by one that doesn’t decide alone', { now: ONE, rated: look, provenance: decided(sum(ONE, 'a'), { specialist: 'test adequacy' }) }, { a: 'wait', b: 'wait' }],
  ['decided by one nobody has heard of, or not named', { now: ONE, rated: look, provenance: { ...decided(sum(ONE, 'a'), { specialist: 'nobody' }), 'finding:b': { origin: 'specialist', of: sum(ONE, 'b') } } }, { a: 'wait', b: 'wait' }],
  ['a rating that claims a specialist decided', { now: ONE, rated: { a: { ...item('skip'), factors: { ...item('skip').factors, decided: { value: 'yes', origin: 'specialist', why: 'w' } } }, b: { ...item('look'), specialistReview: { outcome: 'decided', specialist: 'security' } } } }, { a: 'wait', b: 'wait' }],
  ['routed to a specialist, the list approved', { now: ONE, rated: { a: item('look', security), b: item('skip', security) }, answers: APPROVED }, { a: 'specialist', b: 'specialist' }],
  ['a specialist couldn’t decide, or needs approval', { now: ONE, rated: { a: item('skip', security), b: item('skip', security) }, provenance: { 'finding:a': { origin: 'own', of: sum(ONE, 'a'), 'specialist-review': { outcome: 'cant-decide', specialist: 'security' } }, 'finding:b': { origin: 'own', of: sum(ONE, 'b'), 'specialist-review': { outcome: 'needs-approval', specialist: 'security' } } } }, { a: 'wait', b: 'wait' }],
  // what comes back to the reviewer waits, approved or not, until they agree again
  ['not fixed, and no status, with the list approved before', { now: ONE, rated: look, files: { 'answers.yaml': { answers: stamp(targetsOf(ONE), [], APPROVED).concat([{ finding: 'a', outcome: 'I disagree', status: 'not-fixed' }, { finding: 'b', outcome: 'Hm' }]) } } }, { a: 'wait', b: 'wait' }],
  ['not fixed, and then the list approved', { now: ONE, rated: look, answers: [...APPROVED, { finding: 'a', outcome: 'I disagree', status: 'not-fixed' }] }, { a: 'go', b: 'go' }],
  ['rated Skip, and handed back', { now: ONE, rated: skip, answers: [{ finding: 'a', outcome: 'I disagree', status: 'not-fixed' }, { finding: 'b', outcome: 'Hm' }] }, { a: 'wait', b: 'wait' }],
  // what the reviewer wrote
  ['Skip, with a comment, and with a question', { now: ONE, rated: skip, answers: [{ finding: 'a', comment: 'not yet' }], questions: [{ id: 'q1', finding: 'b', text: 'why?', status: 'open' }] }, { a: 'wait', b: 'wait' }],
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
    await query(s, ANSWER, { i: { target: 'at:findings', verdict: 'accept', comment: 'hm' } });
    assert.deepEqual(await does(), { a: 'wait', b: 'go' });
    await approve(await version());
    assert.deepEqual(await does(), { a: 'go', b: 'go' });
    outcome(dir, { finding: 'a' }, 'Done.', { adapter, status: 'fixed' });
    assert.deepEqual(await does(), { a: 'done', b: 'go' });
  } finally {
    await s.close();
  }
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
  assert.deepEqual([...decidesAlone(table('| A | Specialist agent: Security | Yes |\n| B | ux | yes, always |\n| C | tests | No |\n| D | x | |\n| E | | Yes |'))], ['security', 'ux']);
  assert.deepEqual([...decidesAlone('| Specialist | Yes |\n| --- | --- |\n| a | Yes |')], []);
  assert.deepEqual([...decidesAlone(null)], []);
});

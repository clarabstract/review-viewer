// Findings with attention ratings: which go ahead without the reviewer
// (src/select-review.mjs), which outcomes are news (src/ui/review-index.mjs),
// ratings kept in a file of their own and made from the findings as they read
// now (src/attention.mjs), and the `findings` and `calibrate` commands.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { textSum } from '../src/attention.mjs';
import { findingSum, stamp } from '../src/finding-records.mjs';
import { docAdapter, docTargets } from '../src/review-doc.mjs';
import { calibrate, findingsNow, startServer } from '../src/review-server.mjs';
import { selectReview } from '../src/select-review.mjs';
import { allMarks, indexReview, newMarks } from '../src/ui/review-index.mjs';
import { query } from './gql.mjs';
import stub from './stub-adapter.mjs';

// ---- The selection -------------------------------------------------------

const LIST = { walkthrough: [{ at: 'findings', name: 'Findings' }], findings: ['a', 'b', 'c'].map((finding) => ({ finding, listId: 'at:findings', level: 'normal' })) };
const rated = (pages) => ({ items: Object.fromEntries(Object.entries(pages).map(([f, r]) => [`finding:${f}`, typeof r === 'string' ? { page: r } : r])) });
const select = (answers, attention, document = LIST) => selectReview(document, { answers: answers.map((a) => ({ outdated: [], ...a })), attention });
const states = (s) => ['a', 'b', 'c'].map((f) => s.get(`finding:${f}`).state);

test('every finding rated Skip: nothing is open, left or to approve, and each is done', () => {
  const s = select([], rated({ a: 'low', b: 'low', c: 'low' }));
  assert.deepEqual(states(s), ['skip', 'skip', 'skip']);
  assert.deepEqual([s.left, s.total, s.rows, s.get('at:findings').state], [0, 0, [], 'decided']);
  assert.deepEqual(s.count(['finding:a', 'finding:b', 'finding:c']), { open: 0, total: 0 });
  assert.ok(s.get('finding:a').done);
});

test('some rated Skip: the list counts only those that wait; Look and Maybe wait as an unrated one does', () => {
  const s = select([], rated({ a: 'high', b: 'low' }));
  assert.deepEqual(states(s), ['open', 'skip', 'open']);
  assert.deepEqual(s.rows.map((r) => [r.id, r.findings]), [['at:findings', 2]]);
  assert.deepEqual(s.count(['finding:a', 'finding:b', 'finding:c']), { open: 2, total: 2 });
  assert.deepEqual(states(select([], rated({ a: 'normal', b: 'low', c: 'high' }))), ['maybe', 'skip', 'open']);
});

test('unrated findings stand as they did: open until dismissed, finished or approved, whatever level the document gives them', () => {
  for (const attention of [null, { items: {} }, { items: [] }]) assert.deepEqual(states(select([], attention)), ['open', 'open', 'open']);
  const low = { ...LIST, findings: LIST.findings.map((f) => ({ ...f, level: 'low' })) };
  assert.deepEqual(states(select([], null, low)), ['open', 'open', 'open']);
});

test('one rated Skip can still be dismissed, approved with its list, finished, and rated up again', () => {
  const att = rated({ a: 'low', b: 'low', c: 'high' });
  const of = (answers, attention = att) => select(answers, attention).get('finding:a').state;
  assert.equal(of([{ finding: 'a', verdict: 'overrule' }]), 'decided');
  assert.equal(of([{ at: 'findings', verdict: 'accept' }]), 'decided');
  assert.equal(of([{ finding: 'a', outcome: 'x', status: 'fixed' }]), 'fixed');
  assert.equal(of([{ finding: 'a', verdict: 'overrule', outcome: 'x', status: 'fixed' }]), 'decided');
  assert.equal(of([{ finding: 'a', comment: 'hm', outdated: ['comment'] }]), 'answer', 'what they wrote needs an answer');
  assert.equal(of([{ finding: 'a', comment: 'hm', outcome: 'So.', status: 'answered' }]), 'skip', 'and has it');
  assert.equal(of([{ finding: 'a', comment: 'hm', outcome: 'x', status: 'fixed' }]), 'fixed');
  assert.equal(of([{ finding: 'a', outcome: 'You say.', status: 'not-fixed' }]), 'open', 'handed back, it waits');
  assert.equal(of([], rated({ a: 'high' })), 'open');
  assert.equal(select([], rated({ a: 'high', b: 'low', c: 'low' })).left, 1);
  assert.equal(select([], rated({ a: 'low', b: 'low', c: 'low' })).left, 0);
});

test('a specialist\'s decision stands without the reviewer, until they correct its rating; one that needs their approval waits', () => {
  const with_ = (over) => select([], rated({ a: { page: 'high', specialistState: { state: 'decided', specialist: 'security' }, ...over } })).get('finding:a');
  assert.deepEqual([with_({}).state, with_({}).specialist], ['decided', 'security']);
  assert.equal(with_({ corrections: {} }).state, 'decided');
  assert.equal(with_({ corrections: { impact: 'high' } }).state, 'open');
  assert.equal(with_({ page: 'low', specialistState: { state: 'needs-approval' } }).state, 'open');
  assert.equal(with_({ specialistState: { state: 'waiting' } }).state, 'specialist');
  assert.equal(with_({ page: 'low', specialistState: { state: 'cant-decide' } }).state, 'open');
  // one the specialist decided its part of goes by its level: only the rest is rated
  const part = { state: 'cant-decide', decision: 'only the owner may cancel' };
  assert.equal(with_({ page: 'low', specialistState: part }).state, 'skip');
  assert.equal(with_({ page: 'normal', specialistState: part }).because, 'maybe');
  assert.equal(with_({ page: 'high', specialistState: part }).because, 'level');
  assert.equal(with_({ page: 'normal', specialistState: null, holds: 'x' }).because, 'doubt');
  assert.equal(with_({ page: 'low', specialistState: { ...part, decision: ' ' } }).because, 'undecided');
  assert.equal(with_({ page: 'low', specialistState: part, holds: 'x' }).because, 'doubt');
  assert.equal(with_({ page: 'low', specialistState: null, holds: 'x' }).state, 'open');
});

// ---- What is new ----------------------------------------------------------

const indexOf = (answer, { page = null, questions = [], approved = false } = {}) => indexReview({
  answers: [...(approved ? [{ at: 'findings', verdict: 'accept', outdated: [] }] : []), { finding: 'a', outdated: [], outcomeTree: [], outcome: 'x', resolved: 't', ...answer }], questions, findings: [{ finding: 'a', listId: 'at:findings' }], walkthrough: [{ at: 'findings' }],
  attention: { items: page ? [{ target: 'finding:a', page }] : [] },
}, { agent: 'a', work: 'w' });

test('an outcome is news unless its finding needed nothing from the reviewer and they said nothing there', () => {
  const asked = { questions: [{ finding: 'a', id: 'q1', status: 'answered', replyTree: [], replied: 'r' }] };
  for (const [name, answer, opts, isNew] of [
    ['rated Skip', { status: 'fixed' }, { page: 'low' }, false],
    ['fixed, unrated', { status: 'fixed' }, {}, true],
    ['moot, rated Look, never agreed to', { status: 'moot' }, { page: 'high' }, true],
    ['moot, rated Look, in an approved list', { status: 'moot' }, { page: 'high', approved: true }, false],
    ['rated Skip, with no status', {}, { page: 'low' }, true],
    ['fixed after the list was approved', { status: 'fixed', verdict: 'accept' }, {}, false],
    ['rated Look, nothing done yet', {}, { page: 'high' }, true],
    ['unrated, no status', {}, {}, true],
    ['handed back', { status: 'not-fixed' }, { page: 'low' }, true],
    ['rated Skip, with a comment', { comment: 'this way' }, { page: 'low' }, true],
    ['fixed, with a comment', { status: 'fixed', comment: 'this way' }, {}, true],
    ['dismissed after it was fixed', { status: 'fixed', verdict: 'overrule' }, { page: 'low' }, true],
    ['fixed, with a question', { status: 'fixed' }, asked, true],
  ]) {
    const index = indexOf(answer, opts);
    assert.equal(index.outcomeNew('finding:a'), isNew, name);
    assert.equal(index.newOutcomes(), isNew ? 1 : 0, name);
    assert.equal('o:finding:a' in newMarks(index, [], 'finding:a'), isNew, name);
    assert.equal('o:finding:a' in allMarks(index), isNew, name);
  }
  // the rule is about findings: an outcome on a choice is news as before
  const note = indexReview({ answers: [{ note: 'n', outcomeTree: [], resolved: 't' }], questions: [], notes: [{ note: 'n' }], attention: { items: [{ target: 'note:n', page: 'low' }] } }, { agent: 'a', work: 'w' });
  assert.equal(note.outcomeNew('note:n'), true);
});

// ---- Ratings of their own file ------------------------------------------------

const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-findings-')); temps.push(d); return d; };
process.env.REVIEW_VIEWER_SETTINGS = path.join(temp(), 'no-settings.json');
delete process.env.REVIEWERS_ROOT;
delete process.env.REVIEWER;

const IDS = ['look', 'maybe', 'skip', 'shut'];
const finding = (key) => ({ id: `finding:${key}`, kind: 'finding', what: 'a code finding', title: key, body: key, target: { finding: key } });
const DOC = { title: 'T', sections: [
  { key: 'findings', title: 'Findings', accepts: ['verdict', 'comment'], blocks: [{ block: 'items', group: 'level', noun: 'findings', items: IDS.map(finding) }] },
  { key: 'doc', title: 'Doc', blocks: [{ block: 'items', items: [{ id: 'doc', kind: 'file', title: 'doc', target: { on: 'doc' } }] }] },
] };
const FILES = ['review/attention.json', { file: 'review/findings-attention.json', of: 'review/findings.yaml' }];
const adapter = docAdapter({
  ...stub, doc: () => DOC, load: () => ({ model: {}, lines: [] }), targets: undefined, render: undefined,
  attention: { ...stub.attention, file: FILES, targetOf: (ref) => (ref.startsWith('finding:') ? ref : `on:${ref}`) },
});
const factor = (value, why = 'why') => ({ value, why });
const LEVELS = { look: 'review', maybe: 'maybe', skip: 'skip', shut: 'review' };
const item = (level, over = {}) => ({
  factors: { decided: factor('no'), uncertainty: factor('low'), impact: factor(level === 'review' ? 'high' : 'low', 'it would lose data'), leverage: factor(level === 'skip' ? 'low' : 'high') },
  specialist: null, level, route: 'reviewer', step: 4, ...over,
});
const FOUND = 'findings:\n  - id: look\n';
function folder({ answers = [], of = textSum(FOUND), levels = LEVELS, over = {}, provenance = null } = {}) {
  const dir = temp();
  cpSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture'), dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  const write = (name, text) => writeFileSync(path.join(dir, 'review', name), text);
  const head = { version: 1, reviewer: 'ann', skill: 'stub', rated: '2026-12-15' };
  write('findings.yaml', FOUND);
  write('attention.json', JSON.stringify({ ...head, scope: 'contract', items: { doc: item('review') } }));
  write('findings-attention.json', JSON.stringify({ ...head, scope: 'the-findings', of, items: Object.fromEntries(Object.entries(levels).map(([f, l]) => [`finding:${f}`, item(l, over[f])])) }));
  if (answers.length) write('answers.yaml', JSON.stringify({ answers: stored(answers) }));
  if (provenance) write('provenance.yaml', JSON.stringify(provenance));
  mkdirSync(path.join(dir, 'people', 'ann'), { recursive: true });
  writeFileSync(path.join(dir, 'people', 'ann', 'profile.md'), '| Area | Specialist | Decides alone |\n| --- | --- | --- |\n| Auth | Specialist agent: security | Yes |\n| Tests | Specialist agent: tests, then me | No |\n');
  return dir;
}
// the answers as the server stores them when they are given on the findings as they are
const stored = (answers, d = DOC) => stamp(docTargets(d), [], answers);
const people = (dir) => ({ reviewersRoot: path.join(dir, 'people'), reviewer: 'ann' });
const sumOf = (id, d = DOC) => findingSum(docTargets(d).findings.find((f) => f.finding === id));
const does = async (dir, over = {}) => {
  const r = await findingsNow(dir, { adapter: { ...adapter, ...over }, ...people(dir) });
  return { ...Object.fromEntries(r.findings.map((f) => [f.id, f.does])), waiting: r.waiting, problems: r.problems };
};

test('findings: what goes ahead and what waits, for every way a finding can stand', async () => {
  const all = (d, waiting) => ({ look: d, maybe: d, skip: d, shut: d, waiting, problems: [] });
  assert.deepEqual(await does(folder({ levels: { look: 'skip', maybe: 'skip', skip: 'skip', shut: 'skip' } })), all('go', 0), 'all Skip');
  assert.deepEqual(await does(folder()), { look: 'wait', maybe: 'go', skip: 'go', shut: 'wait', waiting: 2, problems: [] }, 'mixed');
  assert.deepEqual(await does(folder({ levels: { skip: 'skip' } })), { look: 'wait', maybe: 'wait', skip: 'go', shut: 'wait', waiting: 3, problems: [] }, 'some unrated');
  assert.deepEqual(await does(folder({ levels: {} })), all('wait', 4), 'unrated');
  assert.deepEqual(await does(folder({ answers: [{ at: 'findings', verdict: 'accept' }, { finding: 'shut', verdict: 'overrule' }] })), { look: 'go', maybe: 'go', skip: 'go', shut: 'dismissed', waiting: 0, problems: [] }, 'approved');
  assert.deepEqual(await does(folder({ answers: [
    { finding: 'look', outcome: 'Done.', status: 'fixed' }, { finding: 'maybe', verdict: 'overrule' },
    { finding: 'skip', verdict: 'overrule', outcome: 'Done.', status: 'fixed' }, { finding: 'shut', outcome: 'Gone.', status: 'moot' },
  ] })), { look: 'done', maybe: 'dismissed', skip: 'undo', shut: 'done', waiting: 0, problems: [] }, 'finished and dismissed');
  assert.equal((await does(folder({ answers: [{ finding: 'skip', outcome: 'I disagree.', status: 'not-fixed' }] }))).skip, 'wait', 'handed back');
  // a correction moves one either way, as on the page
  const corrected = await does(folder({ answers: [{ finding: 'skip', factors: { decided: 'no', impact: 'high' } }, { finding: 'look', factors: { decided: 'yes' } }] }));
  assert.deepEqual([corrected.skip, corrected.look, corrected.waiting], ['wait', 'go', 2]);
});

test('findings: one routed to a specialist waits for it, and what it decided goes ahead before anything is rated again', async () => {
  const over = { shut: { specialist: 'security', route: 'specialist:security' }, skip: { specialist: 'security', route: 'specialist:security' } };
  const before = await does(folder({ over }));
  assert.deepEqual([before.shut, before.skip, before.waiting], ['specialist', 'specialist', 1]);
  const decided = { 'finding:shut': { origin: 'specialist', specialist: 'security', decision: 'Upheld', why: 'w', date: '2026-12-15', of: sumOf('shut') } };
  const there = folder({ over, provenance: decided });
  const r = await findingsNow(there, { adapter, ...people(there) });
  assert.deepEqual(r.findings.find((f) => f.id === 'shut'), { id: 'shut', what: 'a code finding', does: 'go', why: 'decided by the security specialist: do what the decision on record says', of: sumOf('shut'), finished: false, logged: false, decision: null, ignored: null, unanswered: false, comment: null, commentSum: null, questions: [] });
  assert.deepEqual([r.waiting, r.specialists], [1, 1]);
  const held = { 'finding:skip': { origin: 'own', 'specialist-review': { specialist: 'security', outcome: 'needs-approval', decision: 'd' }, of: sumOf('skip') } };
  assert.equal((await does(folder({ over, provenance: held }))).skip, 'wait');
});

test('findings: one a specialist decided its part of goes by its level, if it decides alone; a true hand-back waits', async () => {
  const run = async (specialist, block, id = 'skip', routed = specialist) => {
    const over = { [id]: { specialist: routed, route: 'reviewer' } };
    const dir = folder({ over, provenance: { [`finding:${id}`]: { origin: 'own', 'specialist-review': { specialist, outcome: 'cant-decide', why: 'w', ...block }, of: sumOf(id) } } });
    const { does: d, why } = (await findingsNow(dir, { adapter, ...people(dir) })).findings.find((f) => f.id === id);
    return [d, why];
  };
  const PART = 'rated Skip. the security specialist decided part of it: do that part as the decision on record says';
  assert.deepEqual(await run('security', { decision: 'd' }), ['go', PART]);
  assert.deepEqual(await run('security', { decision: 'd' }, 'skip', null), ['go', PART], 'its rating no longer names the specialist');
  assert.deepEqual(await run('security', { decision: 'd' }, 'look'), ['wait', 'rated Look']);
  assert.deepEqual(await run('security', {}), ['wait', 'the specialist couldn\u2019t decide']);
  assert.match((await run('tests', { decision: 'd' })).join(), /^wait,.*approval/);
});

test('ratings made from other findings than those there now count for nothing, and it is said; line ends don\'t matter', async () => {
  for (const of of [undefined, textSum('other')]) {
    const dir = folder({ of: of ?? null });
    const r = await does(dir);
    assert.deepEqual([r.skip, r.waiting], ['wait', 4]);
    assert.match(r.problems[0], /findings-attention\.json wasn't made from review\/findings\.yaml as it is now/);
  }
  const dir = folder();
  writeFileSync(path.join(dir, 'review/findings.yaml'), FOUND.replace(/\n/g, '\r\n'));
  assert.equal((await does(dir)).skip, 'go');
  // without the rater a correction up can't be told, so nothing goes ahead
  const none = await does(folder(), { attention: { ...adapter.attention, rater: () => null } });
  assert.deepEqual([none.skip, none.waiting], ['wait', 4]);
});

test('the page has the ratings of both files, and a finding can be corrected up and down', async () => {
  const dir = folder({ of: textSum(FOUND) });
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false });
  try {
    const levels = async () => Object.fromEntries((await query(s, '{ review { attention { items { target level } } } }')).data.review.attention.items.map((i) => [i.target, i.level]));
    assert.deepEqual(await levels(), { 'on:doc': 'review', 'finding:look': 'review', 'finding:maybe': 'maybe', 'finding:skip': 'skip', 'finding:shut': 'review' });
    // each on the page as it was opened: the levels the corrections before it changed don't make it out of date
    const p = (await query(s, '{ review { version } }')).data.review.version;
    const set = (target, factor_, value) => query(s, 'mutation($t: ID!, $f: String!, $v: String!, $p: String) { setFactor(target: $t, factor: $f, value: $v, seenVersion: $p) { rating { level } } }', { t: target, f: factor_, v: value, p });
    assert.equal((await set('finding:skip', 'leverage', 'high')).data.setFactor.rating.level, 'maybe');
    assert.equal((await set('finding:skip', 'impact', 'high')).data.setFactor.rating.level, 'review');
    assert.equal((await set('finding:look', 'impact', 'low')).data.setFactor.rating.level, 'maybe');
    assert.deepEqual([(await levels())['finding:skip'], (await does(dir)).skip], ['review', 'wait']);
    // the findings change under the ratings: the page says so, the contract's ratings stay
    writeFileSync(path.join(dir, 'review/findings.yaml'), 'findings: []\n');
    const r = (await query(s, '{ review { problems attention { items { target } } } }')).data.review;
    assert.deepEqual(r.attention.items.map((i) => i.target), ['on:doc']);
    assert.match(r.problems.join(), /counts as unrated/);
  } finally {
    await s.close();
  }
});

test('calibrate logs a correction of a finding under its own file\'s scope, also once the findings have changed', async () => {
  const root = temp();
  const dir = folder({ of: 'another', answers: [{ finding: 'look', factors: { impact: 'low' } }, { on: 'doc', factors: { impact: 'medium' } }] });
  const { file } = await calibrate(dir, { adapter, reviewersRoot: root });
  const lines = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => [l.scope, l.item, l.factor, l.from, l.to, l.level.from, l.level.to]), [
    ['contract', 'doc', 'impact', 'high', 'medium', 'review', 'maybe'],
    ['the-findings', 'finding:look', 'impact', 'high', 'low', 'review', 'maybe'],
  ]);
});

test('the findings command: one line each, then how many wait; a wrong use is refused', () => {
  const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), 'stub-cli.mjs');
  const dir = folder();
  const r = spawnSync(process.execPath, [cli, 'findings', dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'WAITING FOR THE REVIEWER: none\n', 'the stub has no findings');
  assert.equal(spawnSync(process.execPath, [cli, 'findings'], { encoding: 'utf8' }).status, 2);
});

// ---- v0.28.0: fixes from the second-model review of v0.18.0-v0.20.0 ---------

test('a finding rated in review/attention.json counts for nothing, alone or beside stale findings ratings, and it is said', async () => {
  const stray = (dir, level = 'skip') => {
    const file = path.join(dir, 'review/attention.json');
    const r = JSON.parse(readFileSync(file, 'utf8'));
    writeFileSync(file, JSON.stringify({ ...r, items: { ...r.items, 'finding:look': item(level) } }));
    return dir;
  };
  const alone = stray(folder({ levels: {} }));
  const r = await does(alone);
  assert.equal(r.look, 'wait');
  assert.match(r.problems.join(), /attention\.json rates a finding \(finding:look\).*left out/);
  const stale = await does(stray(folder({ of: textSum('other') })));
  assert.deepEqual([stale.look, stale.skip, stale.waiting], ['wait', 'wait', 4]);
  // the page agrees: no level for it, and the contract's ratings still count
  const s = await startServer(alone, { adapter, out: () => {}, log: () => {}, watchFiles: false });
  try {
    const items = (await query(s, '{ review { attention { items { target level } } } }')).data.review.attention.items;
    assert.deepEqual(items.map((i) => i.target), ['on:doc']);
  } finally {
    await s.close();
  }
});

test('a decision the reviewer typed is printed with the finding it lets go ahead, and the thread is told to do it', async () => {
  const decision = { quote: 'Refuse it with NOT_FOUND, never commit', date: '2026-12-22', how: 'typed', of: sumOf('look') };
  const dir = folder({ answers: [{ finding: 'look', factors: { decided: 'yes' }, decision }] });
  const r = await findingsNow(dir, { adapter, ...people(dir) });
  const look = r.findings.find((f) => f.id === 'look');
  assert.equal(look.does, 'go');
  assert.match(look.why, /reviewer\u2019s own decision: do what they decided.*not what the finding suggests/);
  assert.deepEqual(look.decision, { quote: decision.quote, date: decision.date, earlier: false });
  assert.equal(r.findings.find((f) => f.id === 'skip').decision, null);
  const cli = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'stub-cli.mjs'), 'findings', dir], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
});

test('an empty answers file stops the findings command, where a missing one or an empty list is no answers', async () => {
  const dir = folder({ answers: [{ finding: 'skip', verdict: 'overrule' }] });
  assert.equal((await does(dir)).skip, 'dismissed');
  writeFileSync(path.join(dir, 'review/answers.yaml'), '');
  await assert.rejects(findingsNow(dir, { adapter, ...people(dir) }), /answers\.yaml is empty.*cut short/);
  writeFileSync(path.join(dir, 'review/answers.yaml'), '  \n');
  await assert.rejects(findingsNow(dir, { adapter, ...people(dir) }), /is empty/);
  writeFileSync(path.join(dir, 'review/answers.yaml'), 'answers: []\n');
  assert.equal((await does(dir)).skip, 'go');
  rmSync(path.join(dir, 'review/answers.yaml'));
  assert.equal((await does(dir)).skip, 'go');
});

test('a specialist\u2019s entry on a finding its rating sends to no specialist doesn\u2019t let it go ahead; one rated as the specialist\u2019s does', async () => {
  const entry = (of) => ({ 'finding:look': { origin: 'specialist', specialist: 'security', decision: 'Upheld', why: 'w', date: '2026-12-22', of } });
  const dir = folder({ provenance: entry(sumOf('look')) });
  const r = await findingsNow(dir, { adapter, ...people(dir) });
  const look = r.findings.find((f) => f.id === 'look');
  assert.equal(look.does, 'wait');
  assert.match(look.ignored, /sends it to no specialist/);
  // rated again after the decision: the rating says the specialist decided it, and names nobody
  const after_ = folder({ provenance: entry(sumOf('look')), over: { look: { factors: { ...item('review').factors, decided: { value: 'yes', origin: 'specialist', why: 'the security specialist decided it' } } } } });
  const r2 = await findingsNow(after_, { adapter, ...people(after_) });
  assert.deepEqual([r2.findings.find((f) => f.id === 'look').does, r2.findings.find((f) => f.id === 'look').ignored], ['go', null]);
});

test('a finding\u2019s records cover all it shows: a later run that changes only its suggested fix voids an agreement; older records carry over where that is safe', async () => {
  const { markOutdated, oldFindingSum, stamp: stampIt } = await import('../src/finding-records.mjs');
  const docWith = (suggest, wording) => ({ title: 'T', sections: [{ key: 'findings', title: 'Findings', accepts: ['verdict', 'comment'], blocks: [{ block: 'items', items: [
    { id: 'finding:a', kind: 'finding', what: 'a code finding', title: 'a', body: 'It commits late.', run: 'r1', fields: [{ label: 'Suggested fix', value: suggest }], ...(wording ? { wording } : {}), target: { finding: 'a' } },
  ] }] }] });
  const t1 = docTargets(docWith('Refuse a cancelled booking.'));
  const t2 = docTargets(docWith('Delete every booking in the table.'));
  assert.notEqual(findingSum(t1.findings[0]), findingSum(t2.findings[0]), 'the default wording takes in its fields');
  assert.equal(oldFindingSum(t1.findings[0]), oldFindingSum(t2.findings[0]));
  // an adapter's own wording is what counts, its id first
  const own = docTargets(docWith('x', ['a code finding', 'It commits late.', 'suggest: x']));
  assert.deepEqual(own.findings[0].wording, ['a', 'a code finding', 'It commits late.', 'suggest: x']);
  const agreed = stampIt(t1, [], [{ finding: 'a', verdict: 'accept' }, { at: 'findings', verdict: 'accept' }]);
  const outdated = (t, list) => markOutdated(t, list).map((e) => e.outdated);
  assert.deepEqual(outdated(t1, agreed), [[], []]);
  assert.deepEqual(outdated(t2, agreed), [['verdict'], ['a']]);
  // records written before v0.28.0, with the sum of id, kind and text only
  const old = oldFindingSum(t1.findings[0]);
  const { contentHash } = await import('../src/review-files.mjs');
  const legacy = [{ finding: 'a', verdict: 'overrule', 'verdict-of': old }, { finding: 'a', outcome: 'Done.', status: 'fixed', 'outcome-of': contentHash([old, 'r1']) }, { finding: 'a', verdict: 'accept', 'verdict-of': contentHash([old, null, null]) }];
  assert.deepEqual(legacy.map((e) => outdated(t2, [e])[0]), [[], [], ['verdict']], 'a dismissal and a finished outcome hold; an agreement doesn\u2019t');
  // an outcome is of its run: another run with the old sum doesn't hold
  assert.deepEqual(outdated(docTargets({ ...docWith('x'), sections: [{ ...docWith('x').sections[0], blocks: [{ block: 'items', items: [{ ...docWith('x').sections[0].blocks[0].items[0], run: 'r2' }] }] }] }), [legacy[1]])[0], ['outcome']);
});

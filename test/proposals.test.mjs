// Proposed answers: a reply's proposal, checked like reviewer input, shown as
// it would be stored, and recorded only by the reviewer's click. Ported from
// the solution planner's tests, against the stub adapter (with an open
// question note, "owner?", which takes an answer).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'yaml';
import { ThreadView } from '../src/build/ui.mjs';
import { REVIEW } from '../src/client/documents.mjs';
import { actOnProposal, carryProposedBy, checkProposal, normalizeAnswer, proposalView } from '../src/review-files.mjs';
import { startServer } from '../src/review-server.mjs';
import { proposalFlags, takeProposal } from '../src/wake-claude-code.mjs';
import { query } from './gql.mjs';
import adapter from './stub-adapter.mjs';
import { markdown } from '../src/markdown.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'fixture');
const CLI = path.join(HERE, 'stub-cli.mjs');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

const UNRESOLVED = 'owner';
const CHOICE = 'first';
const NOTES = 'first: The first note, about the shape of things.\nowner?: Nobody has said who owns the roadmap.\n';
const targetsFor = (notes) => adapter.targets({ notes });
const T = targetsFor([{ key: CHOICE, kind: 'choice', text: 'The first note, about the shape of things.' }, { key: UNRESOLVED, kind: 'unresolved', text: 'Nobody has said who owns the roadmap.' }]);
const qOn = (addr, extra = {}) => ({ id: 'q1', ...addr, text: 'Set that as the answer so I don\'t have to', asked: '2026-11-28T10:00:00.000Z', status: 'answered', reply: 'Yes.', replied: '2026-11-28T10:01:00.000Z', ...extra });

function copyFixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-prop-'));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  writeFileSync(path.join(dir, 'doc', 'notes.txt'), NOTES);
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  return dir;
}

// ---- Checking a proposal like reviewer input ----

test('a proposal is checked like reviewer input: target, kind, shape, length, hidden characters', () => {
  const q = qOn({ note: UNRESOLVED });
  const ok = checkProposal(T, q, { answer: '  The platform team.  ' }, []);
  assert.equal(ok.note, UNRESOLVED, 'the question\'s own target by default');
  assert.equal(ok.answer, 'The platform team.');
  assert.match(ok['target-hash'], /^[\w-]{16}$/);
  assert.match(ok['recorded-hash'], /^[\w-]{16}$/);
  assert.deepEqual(Object.keys(checkProposal(T, q, { note: CHOICE, verdict: 'overrule', comment: 'Say it plainly.' }, [])).slice(0, 3), ['note', 'verdict', 'comment']);
  const bad = (raw, re, question = q) => assert.throws(() => checkProposal(T, question, raw, []), re, JSON.stringify(raw));
  bad({ verdict: 'accept' }, /verdict is not something an answer on an open question can hold/);
  bad({ note: CHOICE, answer: 'x' }, /answer is not something an answer on a note can hold/);
  bad({ note: 'no-such-note', comment: 'x' }, /proposal's target: there is no note "no-such-note"/);
  bad({ note: CHOICE, verdict: 'maybe' }, /verdict must be accept or overrule/);
  bad({ note: CHOICE, verdict: 'accept', answer: 'x' }, /and nothing else/);
  bad({ answer: 'x', comment: 'y' }, /and nothing else/);
  bad({}, /and nothing else/);
  bad({ note: UNRESOLVED }, /and nothing else/);
  bad({ answer: 'x', outcome: 'y' }, /a proposal has no field outcome/);
  bad({ answer: 'x'.repeat(8001) }, /longer than 8000/);
  for (const c of ['‮', '⁦', '‏', '\u0007', '\u009b']) bad({ answer: `safe${c}text` }, /control or text-direction characters/);
  // a question on an item: a comment only
  const onItem = qOn({ on: 'doc' });
  assert.equal(checkProposal(T, onItem, { comment: 'Fine.' }, []).on, 'doc');
  bad({ verdict: 'accept' }, /verdict is not something an answer on a file can hold/, onItem);
  // the answer on file when it was made goes into its hash
  const before = checkProposal(T, q, { answer: 'A' }, [{ note: UNRESOLVED, answer: 'B' }])['recorded-hash'];
  assert.notEqual(before, ok['recorded-hash']);
});

// ---- What the page is shown ----

test('the view: open, replace, stale when the note is reworded or the record changed, gone, used, changed, dismissed', () => {
  const stored = checkProposal(T, qOn({ note: UNRESOLVED }), { answer: 'The platform team.' }, []);
  const q = qOn({ note: UNRESOLVED }, { proposal: stored });
  const v = proposalView(T, [], q);
  assert.equal(v.status, 'open');
  assert.equal(v.replace, false);
  assert.equal(v.elsewhere, false);
  assert.deepEqual(v.fields, { answer: 'The platform team.' });

  // the reviewer answered meanwhile: out of date
  assert.equal(proposalView(T, [{ note: UNRESOLVED, answer: 'Me.' }], q).status, 'stale');
  assert.match(proposalView(T, [{ note: UNRESOLVED, answer: 'Me.' }], q).reason, /what is recorded there has changed since/);
  // an answer already there when it was made: open, as a replacement, showing what is there
  const over = checkProposal(T, qOn({ note: UNRESOLVED }), { answer: 'New.' }, [{ note: UNRESOLVED, answer: 'Old.' }]);
  const ov = proposalView(T, [{ note: UNRESOLVED, answer: 'Old.' }], qOn({ note: UNRESOLVED }, { proposal: over }));
  assert.equal(ov.status, 'open');
  assert.equal(ov.replace, true);
  assert.deepEqual(ov.recorded, { answer: 'Old.' });

  // the note reworded since, gone, or turned into another kind
  const reworded = proposalView(targetsFor([{ key: UNRESOLVED, kind: 'unresolved', text: 'The billing team owns the roadmap now.' }]), [], q);
  assert.equal(reworded.status, 'stale');
  assert.match(reworded.reason, /reworded/);
  assert.equal(reworded.gone, false);
  assert.equal(proposalView(targetsFor([{ key: CHOICE, kind: 'choice', text: 'x' }]), [], q).gone, true);
  assert.equal(proposalView(targetsFor([{ key: UNRESOLVED, kind: 'choice', text: 'Nobody has said who owns the roadmap.' }]), [], q).status, 'stale');

  // used, then changed; dismissed
  const used = proposalView(T, [{ note: UNRESOLVED, answer: 'The platform team.', 'proposed-by': 'q1' }], { ...q, proposal: { ...stored, used: '2026-11-28T10:02:00.000Z' } });
  assert.equal(used.status, 'used');
  assert.equal(proposalView(T, [{ note: UNRESOLVED, answer: 'Mine.' }], { ...q, proposal: { ...stored, used: '2026-11-28T10:02:00.000Z' } }).status, 'changed');
  assert.equal(proposalView(T, [], { ...q, proposal: { ...stored, dismissed: '2026-11-28T10:02:00.000Z' } }).status, 'dismissed');
  // a marker for this question with other values (the reply was replaced since): not "used"
  assert.notEqual(proposalView(T, [{ note: UNRESOLVED, answer: 'Older.', 'proposed-by': 'q1' }], q).status, 'used');
  // on another note than the one asked about: said so
  const other = checkProposal(T, qOn({ on: 'doc' }), { note: CHOICE, verdict: 'accept' }, []);
  assert.equal(proposalView(T, [], qOn({ on: 'doc' }, { proposal: other })).elsewhere, true);
  assert.equal(proposalView(T, [], qOn({ note: UNRESOLVED })), null);
});

test('using one records exactly the stored proposal, marked proposed-by; a changed or out-of-date one is refused', () => {
  const stored = checkProposal(T, qOn({ note: CHOICE }), { verdict: 'overrule', comment: 'A template is enough.' }, []);
  const questions = [qOn({ note: CHOICE }, { proposal: stored })];
  const fp = proposalView(T, [], questions[0]).fp;
  const r = actOnProposal(T, [], questions, { question: 'q1', action: 'use', fp });
  assert.deepEqual(r.entry, { note: CHOICE, verdict: 'overrule', comment: 'A template is enough.', 'proposed-by': 'q1' });
  assert.ok(r.questions[0].proposal.used);
  assert.equal(proposalView(T, r.answers, r.questions[0]).status, 'used');
  // again: the same, not a second write
  assert.equal(actOnProposal(T, r.answers, r.questions, { question: 'q1', action: 'use', fp }).answers, r.answers);
  assert.throws(() => actOnProposal(T, [], questions, { question: 'q1', action: 'use', fp: 'old' }), (e) => e.conflict && /changed since the page showed it/.test(e.message));
  assert.throws(() => actOnProposal(T, [{ note: CHOICE, verdict: 'accept' }], questions, { question: 'q1', action: 'use', fp }), (e) => e.conflict && /out of date.*Edit first/.test(e.message));
  // the skill's outcome on the entry stays
  const had = [{ note: CHOICE, comment: 'Hm.', outcome: 'Kept it.', resolved: '2026-11-01T00:00:00.000Z' }];
  const withOutcome = checkProposal(T, qOn({ note: CHOICE }), { verdict: 'accept' }, had);
  const q2 = [qOn({ note: CHOICE }, { proposal: withOutcome })];
  const e2 = actOnProposal(T, had, q2, { question: 'q1', action: 'use', fp: proposalView(T, [], q2[0]).fp }).entry;
  assert.deepEqual(e2, { note: CHOICE, verdict: 'accept', comment: 'Hm.', outcome: 'Kept it.', resolved: '2026-11-01T00:00:00.000Z', 'proposed-by': 'q1' });
  // dismiss and show again
  const d = actOnProposal(T, [], questions, { question: 'q1', action: 'dismiss', fp });
  assert.equal(proposalView(T, [], d.questions[0]).status, 'dismissed');
  assert.throws(() => actOnProposal(T, [], d.questions, { question: 'q1', action: 'use', fp }), /dismissed/);
  assert.equal(proposalView(T, [], actOnProposal(T, [], d.questions, { question: 'q1', action: 'restore', fp }).questions[0]).status, 'open');
});

test('the proposed-by marker: kept while the values are the proposal\'s, dropped when the reviewer changes them, never taken from the page', () => {
  const on = [{ note: CHOICE, verdict: 'overrule', comment: 'A.', 'proposed-by': 'q1' }];
  const save = (raw) => carryProposedBy(on, normalizeAnswer(T, raw));
  assert.equal(save({ note: CHOICE, verdict: 'overrule', comment: 'A.', 'proposed-by': 'q1' })['proposed-by'], 'q1', 'unchanged');
  assert.equal(save({ note: CHOICE, verdict: 'accept', comment: 'A.', 'proposed-by': 'q1' })['proposed-by'], undefined, 'verdict changed');
  assert.equal(save({ note: CHOICE, verdict: 'overrule', comment: 'A, and B.' })['proposed-by'], undefined, 'comment changed');
  assert.equal(carryProposedBy([], normalizeAnswer(T, { note: CHOICE, verdict: 'accept', 'proposed-by': 'q9' }))['proposed-by'], undefined);
});

// ---- Through the server and the reply command ----

async function serve(dir) {
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {} });
  const REVIEW = '{ review { questions { id target status reply proposalDropped proposalView { fp status replace elsewhere fields { answer verdict comment } } } answers { target verdict comment answer proposedBy } } }';
  const review = async () => (await query(s, REVIEW)).data.review;
  const ask = (target, text) => query(s, 'mutation($target: ID!, $text: String!) { ask(target: $target, text: $text) { id } }', { target, text });
  const answer = (input) => query(s, 'mutation($input: AnswerInput!) { answer(input: $input) { target proposedBy } }', { input });
  const act = (v) => query(s, 'mutation($question: ID!, $action: ProposalAction!, $fp: String!) { actOnProposal(question: $question, action: $action, fp: $fp) { question { id proposalView { status } } answer { target proposedBy } } }', v);
  // the review once the server has noticed what the reply command wrote
  const stateWhen = async (ok) => {
    for (let i = 0; i < 100; i++) {
      const st = await review();
      if (ok(st)) return st;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('the server never saw the change');
  };
  return { ...s, review, ask, answer, act, stateWhen };
}
const replyCmd = (dir, ...args) => spawnSync(process.execPath, [CLI, 'reply', dir, ...args], { encoding: 'utf8' });
const questionsOf = (dir) => parse(readFileSync(path.join(dir, 'review', 'questions.yaml'), 'utf8')).questions;
const answersOf = (dir) => { try { return parse(readFileSync(path.join(dir, 'review', 'answers.yaml'), 'utf8')).answers; } catch { return []; } };

test('reply --propose-*: stored beside the reply; an invalid one is refused, or with --drop-invalid-proposal left out and said why', async () => {
  const dir = copyFixture();
  const s = await serve(dir);
  try {
    assert.equal((await s.ask(`note:${UNRESOLVED}`, 'Set that as the answer so I don\'t have to.')).errors, null);
    let r = replyCmd(dir, 'q1', '--text', 'Done.', '--propose-answer', 'The platform team.');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /with a proposed answer on note owner/);
    assert.equal(questionsOf(dir)[0].proposal.answer, 'The platform team.');
    assert.equal(answersOf(dir).length, 0, 'nothing is recorded by a reply');

    r = replyCmd(dir, 'q1', '--text', 'Again.', '--propose-verdict', 'accept');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /verdict is not something an answer on an open question can hold/);
    assert.equal(questionsOf(dir)[0].reply, 'Done.', 'nothing written');

    r = replyCmd(dir, 'q1', '--text', 'Again.', '--propose-on-note', 'nope', '--propose-comment', 'x', '--drop-invalid-proposal');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /without the proposed answer: the proposal's target: there is no note "nope"/);
    const q = questionsOf(dir)[0];
    assert.equal(q.reply, 'Again.');
    assert.equal(q.proposal, undefined, 'the earlier proposal goes with the earlier reply');
    assert.match(q['proposal-dropped'], /there is no note "nope"/);
    const st = (await s.stateWhen((x) => x.questions[0]?.reply === 'Again.')).questions[0];
    assert.equal(st.proposalView, null);
    assert.match(st.proposalDropped, /nope/);
    // the page draws it from what the client's own query gets back from the real schema
    const got = (await query(s, REVIEW)).data.review.questions[0];
    assert.match(renderToStaticMarkup(createElement(ThreadView, { questions: [{ q: got }] })), /left out: [^<]*nope/);

    replyCmd(dir, 'q1', '--text', 'Plain.');
    assert.equal(questionsOf(dir)[0]['proposal-dropped'], undefined, 'a plain reply drops both');
  } finally {
    await s.close();
  }
});

test('actOnProposal: checked, records the stored proposal; a later change drops the marker', async () => {
  const dir = copyFixture();
  const s = await serve(dir);
  try {
    await s.ask(`note:${CHOICE}`, 'Overrule it for me.');
    assert.equal(replyCmd(dir, 'q1', '--text', 'Proposed.', '--propose-verdict', 'overrule', '--propose-comment', 'A template is enough.').status, 0);
    const view = (await s.stateWhen((x) => x.questions[0]?.proposalView)).questions[0].proposalView;
    assert.equal(view.status, 'open');
    // (the stored form isn't in the schema, so it can't be sent to the page; the transport defences are in graphql.test.mjs)
    const bad = async (v, code) => assert.equal((await s.act(v)).errors[0].extensions.code, code, JSON.stringify(v));
    await bad({ question: '../x', action: 'use', fp: view.fp }, 'BAD_INPUT');
    await bad({ question: 'q1', action: 'use', fp: 'stale' }, 'CONFLICT');
    // no values from the page: the mutation has no field for them, and an action outside the enum is refused
    assert.ok((await query(s, 'mutation { actOnProposal(question: "q1", action: use, fp: "x", verdict: "accept") { question { id } } }')).errors);
    assert.ok((await s.act({ question: 'q1', action: 'record', fp: view.fp })).errors);
    assert.equal(answersOf(dir).length, 0);

    const used = await s.act({ question: 'q1', action: 'use', fp: view.fp });
    assert.equal(used.errors, null, JSON.stringify(used.errors));
    assert.deepEqual(answersOf(dir), [{ note: CHOICE, verdict: 'overrule', comment: 'A template is enough.', 'proposed-by': 'q1' }]);
    assert.equal(used.data.actOnProposal.question.proposalView.status, 'used');
    assert.equal(used.data.actOnProposal.answer.proposedBy, 'q1');

    // the marker is never taken from the page: the input has no field for it
    assert.ok((await s.answer({ target: `note:${CHOICE}`, verdict: 'accept', proposedBy: 'q9' })).errors);
    await s.answer({ target: `note:${CHOICE}`, verdict: 'overrule', comment: 'A template is enough.' });
    assert.equal(answersOf(dir)[0]['proposed-by'], 'q1', 'saved back unchanged: the marker stays');
    await s.answer({ target: `note:${CHOICE}`, verdict: 'accept', comment: 'A template is enough.' });
    assert.equal(answersOf(dir)[0]['proposed-by'], undefined, 'the reviewer changed it: the marker goes');
    assert.equal((await s.stateWhen((x) => x.questions[0].proposalView.status !== 'used')).questions[0].proposalView.status, 'changed');
  } finally {
    await s.close();
  }
});

// ---- The wake's block ----

const N = '0123456789abcdef';
const block = (fields, nonce = N) => `[[proposal ${nonce}]]\n${fields}\n[[/proposal ${nonce}]]`;

test('the wake block: a well-formed one at the end is taken out and becomes the flags', () => {
  const r = takeProposal(`I'd set it to the platform team.\n\n${block('answer: The platform team,\nwho own billing.')}\n`, N);
  assert.equal(r.problem, null);
  assert.equal(r.body, "I'd set it to the platform team.");
  assert.deepEqual(r.proposal, { answer: 'The platform team,\nwho own billing.' });
  const v = takeProposal(`Overrule.\n\n${block(`note: ${CHOICE}\nverdict: overrule\ncomment: A template.\nverdict: still the comment`)}`, N);
  assert.deepEqual(v.proposal, { note: CHOICE, verdict: 'overrule', comment: 'A template.\nverdict: still the comment' });
  assert.deepEqual(proposalFlags(v.proposal), ['--propose-on-note', CHOICE, '--propose-verdict', 'overrule', '--propose-comment', 'A template.\nverdict: still the comment', '--drop-invalid-proposal']);
  assert.deepEqual(takeProposal('No proposal here.', N), { body: 'No proposal here.', proposal: null, problem: null });
});

test('the wake block: malformed, repeated, fenced, quoted, misplaced or with another id is not a proposal, and the text stays', () => {
  const cases = {
    'another id: a block quoted from the question or a file': `Text.\n\n${block('answer: x', 'ffffffffffffffff')}`,
    'the template echoed from the prompt': 'Text.\n\n[[proposal {id}]]\nanswer: x\n[[/proposal {id}]]',
    'two blocks': `Text.\n\n${block('answer: x')}\n\n${block('answer: y')}`,
    'a quoted copy before a real one': `You wrote:\n\n> ${block('answer: evil').replace(/\n/g, '\n> ')}\n\nText.\n\n${block('answer: x')}`,
    'quoted only': `> ${block('answer: x').replace(/\n/g, '\n> ')}`,
    'inside a fence': `Text.\n\n\`\`\`\n${block('answer: x')}`,
    'fenced, closed after': `Text.\n\n\`\`\`\n${block('answer: x')}\n\`\`\``,
    'not at the end': `${block('answer: x')}\n\nMore text.`,
    'inline mention': `Text with [[proposal ${N}]] inline.\n\n${block('answer: x')}`,
    'marker not alone': `Text.\n\nSo: [[proposal ${N}]]\nanswer: x\n[[/proposal ${N}]]`,
    'a line that is not a field': `Text.\n\n${block('answer x')}`,
    'an unknown field': `Text.\n\n${block('outcome: done')}`,
    'a field twice': `Text.\n\n${block('verdict: accept\nverdict: overrule')}`,
    'a bad verdict': `Text.\n\n${block('verdict: yes')}`,
    'a bad note key': `Text.\n\n${block('note: ../x\ncomment: y')}`,
    'nothing to record': `Text.\n\n${block(`note: ${CHOICE}`)}`,
    'unclosed': `Text.\n\n[[proposal ${N}]]\nanswer: x`,
    'nothing but the block': block('answer: x'),
    'spaced-out marker': `Text.\n\n[[ proposal ${N} ]]\nanswer: x\n[[/proposal ${N}]]`,
  };
  for (const [what, text] of Object.entries(cases)) {
    const r = takeProposal(text, N);
    assert.equal(r.proposal, null, what);
    assert.equal(r.body, text, `${what}: the text stays as written`);
    assert.ok(r.problem, what);
  }
});

// ---- On the page ----

const threadWith = (pv, extra = {}, readOnly = false) => renderToStaticMarkup(createElement(ThreadView, { readOnly, questions: [{ q: { id: 'q1', text: 'Q', replyTree: markdown('R'), proposalView: pv }, ...extra }] }));

test('the box shows the text exactly as stored, escaped, never rendered, with the target and the three buttons', () => {
  const text = '**not bold** <img src=x onerror=alert(1)> {note.x}\nsecond line';
  const html = threadWith({ fp: 'abc"<', status: 'open', replace: false, targetName: 'the note “<b>x</b>”', elsewhere: true, fields: { answer: text }, recorded: {} });
  assert.ok(html.includes('**not bold** &lt;img src=x onerror=alert(1)&gt; {note.x}\nsecond line'), 'escaped, Markdown left as is, the line break kept');
  assert.doesNotMatch(html, /<img|<strong>not/);
  assert.match(html, /Would record on the note “&lt;b&gt;x&lt;\/b&gt;” <strong>\(not what you asked about\)<\/strong>/);
  assert.match(html, /data-prop="use" data-q="q1" data-fp="abc&quot;&lt;">Use this</);
  assert.match(html, /data-prop="edit"[^>]*>Edit first</);
  assert.match(html, /data-prop="dismiss"[^>]*>Dismiss</);
  assert.ok(html.indexOf('th-reply') < html.indexOf('th-prop'), 'under the reply');
});

test('the box: Replace with what is recorded; out of date needs Edit first; gone, used, changed, dismissed; read-only has no buttons', () => {
  const base = { fp: 'f', targetName: 'the note “N”', fields: { verdict: 'overrule', comment: 'C' }, recorded: { verdict: 'accept' } };
  assert.match(threadWith({ ...base, status: 'open', replace: true }), />Replace</);
  const stale = threadWith({ ...base, status: 'stale', reason: 'the note has been reworded since', gone: false });
  assert.match(stale, /Out of date: the note has been reworded since\. Check it with Edit first\./);
  assert.doesNotMatch(stale, /data-prop="use"/);
  const gone = threadWith({ ...base, status: 'stale', reason: 'the note it is on is no longer there', gone: true });
  assert.doesNotMatch(gone, /data-prop="(use|edit)"/);
  assert.match(gone, /data-prop="dismiss"/);
  assert.doesNotMatch(threadWith({ ...base, status: 'used' }), /data-prop/);
  assert.match(threadWith({ ...base, status: 'dismissed' }), /data-prop="restore"/);
  for (const status of ['open', 'stale', 'dismissed', 'used']) {
    const html = threadWith({ ...base, status, replace: false, reason: 'r' }, {}, true);
    assert.doesNotMatch(html, /<button/, status);
    assert.match(html, /th-prop/, status);
  }
});

// Attention ratings against the stub adapter and a stand-in rater.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { docTargets, renderDoc } from '../src/review-doc.mjs';
import { selectReview } from '../src/select-review.mjs';
import { attentionView, loadRater, rateDoc, ratedTargets, readRatings } from '../src/attention.mjs';
import { calibrate, reply, startServer } from '../src/review-server.mjs';
import { RATINGS } from './fake-rater.mjs';
import { resolveReviewer } from '../src/reviewer.mjs';
import { proposalView, readQuestions } from '../src/review-files.mjs';
import { query, subscribe } from './gql.mjs';
import adapter from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-att-')); temps.push(d); return d; };
// this machine's own reviewer settings never reach the tests
process.env.REVIEW_VIEWER_SETTINGS = path.join(temp(), 'no-settings.json');
delete process.env.REVIEWERS_ROOT;
delete process.env.REVIEWER;

function folder() {
  const dir = temp();
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  writeFileSync(path.join(dir, 'review', 'attention.json'), JSON.stringify(RATINGS));
  return dir;
}

const RATING = 'target level page route step rated { level route } factors corrections decision { quote date how question } specialistState { state specialist decision why date }';
const ATTENTION = `{ review { attention { canCorrect correctable items { ${RATING} } } } }`;
const itemsOf = (r) => Object.fromEntries(r.data.review.attention.items.map((i) => [i.target, i]));
const code = (r) => r.errors?.[0]?.extensions?.code;

async function serve(dir) {
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false });
  const attention = async () => (await query(s, ATTENTION)).data.review.attention;
  const setFactor = (target, factor, value) => query(s, `mutation($target: ID!, $factor: String!, $value: String!) { setFactor(target: $target, factor: $factor, value: $value) { answer { target } rating { level route step page } } }`, { target, factor, value });
  const answer = (input) => query(s, 'mutation($input: AnswerInput!) { answer(input: $input) { target } }', { input });
  return { ...s, attention, setFactor, answer };
}
const answersOf = (dir) => parse(readFileSync(path.join(dir, 'review', 'answers.yaml'), 'utf8')).answers;

test('ratings are read and mapped to the page\'s levels; unrated and off-page items get none', async () => {
  const dir = folder();
  assert.equal(readRatings(dir).scope, 'notes');
  assert.equal(readRatings(temp()), null);
  const s = await serve(dir);
  try {
    const att = await s.attention();
    assert.deepEqual(att.items.map((i) => i.target), ['on:doc']);
    const v = att.items[0];
    assert.equal(v.level, 'review');
    assert.equal(v.page, 'high');
    assert.equal(v.route, 'reviewer');
    assert.equal(v.specialistState.state, 'cant-decide');
    assert.equal(v.specialistState.why, 'Policy question');
    assert.equal(att.canCorrect, true);
    const page = await fetch(s.url).then((r) => r.text());
    assert.match(page, /<script>[^]*rv-att-pill/);
  } finally {
    await s.close();
  }
});

test('a factor correction is saved as net factors and re-rated; invalid ones are refused', async () => {
  const dir = folder();
  const s = await serve(dir);
  try {
    let r = await s.setFactor('on:doc', 'impact', 'medium');
    assert.equal(r.errors, null);
    assert.deepEqual(r.data.setFactor.rating, { level: 'maybe', route: 'reviewer', step: 4, page: 'normal' });
    assert.deepEqual(answersOf(dir), [{ on: 'doc', factors: { impact: 'medium' } }]);
    // a comment saved from the page keeps the factors
    assert.equal((await s.answer({ target: 'on:doc', comment: 'hm' })).errors, null);
    assert.deepEqual(answersOf(dir), [{ on: 'doc', comment: 'hm', factors: { impact: 'medium' } }]);
    const st = itemsOf(await query(s, ATTENTION));
    assert.equal(st['on:doc'].level, 'maybe');
    assert.deepEqual(st['on:doc'].corrections, { impact: 'medium' });
    for (const [t, f, v] of [['on:doc', 'uncertainty', 'low'], ['on:doc', 'impact', 'huge'], ['on:gone', 'impact', 'low']]) {
      assert.equal(code(await s.setFactor(t, f, v)), 'BAD_INPUT', `${t} ${f} ${v}`);
    }
    // back to the rater's value: the correction goes
    r = await s.setFactor('on:doc', 'impact', 'high');
    assert.equal(r.data.setFactor.rating.level, 'review');
    assert.deepEqual(answersOf(dir), [{ on: 'doc', comment: 'hm' }]);
  } finally {
    await s.close();
  }
});

test('calibrate writes one correction line per changed factor, through the rater\'s log', async () => {
  const dir = folder();
  writeFileSync(path.join(dir, 'review', 'answers.yaml'), 'answers:\n  - on: doc\n    factors:\n      impact: medium\n      decided: yes\n');
  const root = temp();
  const { file, entries } = await calibrate(dir, { adapter, reviewersRoot: root });
  assert.equal(file, path.join(root, 'stub-reviewer', 'calibration.jsonl'));
  const lines = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines, entries);
  assert.deepEqual(lines.map((e) => [e.scope, e.skill, e.item, e.factor, e.from, e.to, e.why, e.level.from, e.level.to]), [
    ['notes', 'stub', 'doc', 'impact', 'high', 'medium', 'Everything reads it', 'review', 'skip'],
    ['notes', 'stub', 'doc', 'decided', 'no', 'yes', 'No decision recorded', 'review', 'skip'],
  ]);
  assert.ok(answersOf(dir)[0].factors, 'the answers stay');
  // the command line: no reviewers root, no run
  const cli = path.join(HERE, 'stub-cli.mjs');
  const env = { ...process.env, REVIEWERS_ROOT: '', REVIEWER: '', REVIEW_VIEWER_SETTINGS: path.join(temp(), 'none.json') };
  assert.equal(spawnSync(process.execPath, [cli, 'calibrate', dir], { env }).status, 1);
  const ok = spawnSync(process.execPath, [cli, 'calibrate', dir, '--reviewers-root', root, '--reviewer', 'someone'], { env, encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stderr, /Logged: doc impact high -> medium/);
  assert.equal(readFileSync(path.join(root, 'someone', 'calibration.jsonl'), 'utf8').trim().split('\n').length, 2);
});

test('loadRater takes the first folder that has the scripts; rateDoc sets rated items\' levels', async () => {
  const none = temp();
  const some = temp();
  mkdirSync(path.join(some, 'scripts'));
  writeFileSync(path.join(some, 'scripts', 'rule.mjs'), 'export const rate = () => ({ level: "skip" });');
  writeFileSync(path.join(some, 'scripts', 'calibration-log.mjs'), 'export const CORRECTABLE = ["impact"];');
  assert.equal(await loadRater([undefined, none]), null);
  const r = await loadRater(['', none, some]);
  assert.equal(r.rate().level, 'skip');
  assert.deepEqual(r.log.CORRECTABLE, ['impact']);
  const doc = { title: 'T', sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', items: [{ id: 'a', title: 'A', target: { on: 'doc' }, level: 'low' }, { id: 'b', title: 'B', target: { on: 'b' }, level: 'low' }] }] }] };
  const items = rateDoc(doc, { ratings: RATINGS, targetOf: (ref) => `on:${ref}` }).sections[0].blocks[0].items;
  assert.deepEqual(items.map((i) => i.level), ['high', 'low']);
});

test('rateDoc draws a Skip the adapter says is out of date as Maybe, and leaves a higher level', () => {
  const doc = { sections: [{ blocks: [{ block: 'items', items: ['a', 'b', 'c'].map((on) => ({ id: on, target: { on } })) }] }] };
  const ratings = { items: { a: { level: 'skip' }, b: { level: 'skip' }, c: { level: 'review' } } };
  const items = rateDoc(doc, { ratings, targetOf: (ref) => `on:${ref}`, outdated: (ref) => ref !== 'b' }).sections[0].blocks[0].items;
  assert.deepEqual(items.map((i) => i.level), ['normal', 'low', 'high']);
});

test('where an item stands with its specialist comes from the provenance record', () => {
  const ratings = { items: { Foo: { level: 'maybe', route: 'specialist:security', specialist: 'security', factors: { decided: { value: 'no', origin: 'own' } } } } };
  const state = (entry) => attentionView(ratings, [], { provenance: entry ? { Foo: entry } : {} })['on:Foo'].specialistState;
  assert.deepEqual(state(null), { state: 'waiting', specialist: 'security' });
  assert.equal(state({ origin: 'own' }).state, 'waiting');
  assert.deepEqual(state({ origin: 'own', 'specialist-review': { specialist: 'security', outcome: 'needs-approval', decision: 'no off switch', why: 'a forgotten check fails silently', date: '2026-12-09' } }),
    { state: 'needs-approval', specialist: 'security', decision: 'no off switch', why: 'a forgotten check fails silently', date: '2026-12-09' });
  assert.equal(state({ origin: 'own', 'specialist-review': { specialist: 'security', outcome: 'cant-decide', why: 'x' } }).state, 'cant-decide');
  assert.equal(state({ origin: 'told', quote: 'q', 'specialist-review': { specialist: 'security', outcome: 'agrees' } }).state, 'agreed');
  assert.equal(state({ origin: 'specialist', specialist: 'security', decision: 'd' }).state, 'decided');
  ratings.items.Foo.specialist = null;
  ratings.items.Foo.route = 'reviewer';
  assert.equal(state(null), null);
  ratings.items.Foo.factors.decided = { value: 'yes', origin: 'specialist' };
  assert.equal(state(null).state, 'decided');
});

test('a Skip the document draws higher is out of date: it has the document\'s level; a higher level stays', () => {
  const rated = (level) => ({ items: { Foo: { level, route: 'reviewer', factors: {} } } });
  const view = (level, drawn) => {
    const v = attentionView(rated(level), [], { drawn: drawn ? { 'on:Foo': drawn } : {} })['on:Foo'];
    return [v.level, v.page, v.outdated];
  };
  assert.deepEqual(view('skip', 'normal'), ['maybe', 'normal', true]);
  assert.deepEqual(view('skip', 'high'), ['review', 'high', true]);
  assert.deepEqual(view('skip', 'low'), ['skip', 'low', false]);
  assert.deepEqual(view('skip', null), ['skip', 'low', false], 'a document that gives no level says nothing of the rating');
  assert.deepEqual(view('review', 'normal'), ['review', 'high', false]);
});

test('a Skip out of date is open on the page and counted, until it is rated again', async () => {
  const dir = folder();
  const skip = { ...RATINGS.items.gone, level: 'skip' };
  writeFileSync(path.join(dir, 'review', 'attention.json'), JSON.stringify({ ...RATINGS, items: { 'note:first': skip } }));
  const doc = (level) => ({ title: 'T', sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', items: [{ id: 'n', kind: 'choice', title: 'N', level, target: { note: 'first' }, accepts: ['verdict'] }] }] }] });
  // draws its levels itself, as an adapter that knows what each rating was made of does
  const own = (level) => ({ ...adapter, attention: { ...adapter.attention, targetOf: (ref) => ref }, render: (_model, opts) => renderDoc(doc(level), opts), targets: () => docTargets(doc(level)) });
  for (const [level, shown, state] of [['normal', { level: 'maybe', page: 'normal', outdated: true }, 'open'], ['low', { level: 'skip', page: 'low', outdated: false }, 'skip']]) {
    const s = await startServer(dir, { adapter: own(level), out: () => {}, log: () => {}, watchFiles: false });
    try {
      const { review } = (await query(s, '{ review { notes { note level asks } attention { items { target level page outdated } } } }')).data;
      assert.deepEqual(review.attention.items, [{ target: 'note:first', ...shown }]);
      const sel = selectReview(review, review);
      assert.deepEqual([sel.get('note:first').state, sel.left], [state, state === 'open' ? 1 : 0]);
    } finally {
      await s.close();
    }
  }
});

test('a provenance record changed while the page is open reaches it; a broken one is no review', async () => {
  const dir = folder();
  const r = structuredClone(RATINGS);
  delete r.items.doc.specialistReview;
  r.items.doc.route = 'specialist:security';
  writeFileSync(path.join(dir, 'review', 'attention.json'), JSON.stringify(r));
  const file = path.join(dir, 'review', 'provenance.yaml');
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {} });
  const sub = subscribe(s, `subscription { events { __typename ... on StateChanged { review { attention { items { target specialistState { state } } } } } } }`);
  try {
    const seen = (what) => sub.next((v) => v.data?.events?.review?.attention?.items?.some((i) => i.specialistState?.state === what));
    writeFileSync(file, 'doc:\n  origin: own\n  specialist-review:\n    specialist: security\n    outcome: needs-approval\n');
    await seen('needs-approval');
    writeFileSync(file, 'doc: [');
    await seen('waiting');
  } finally {
    sub.close();
    await s.close();
  }
});

test('an item shown in two places gets the same rating on both, with one set of corrections', () => {
  const ratings = { items: { Foo: { level: 'review', route: 'reviewer', factors: { impact: { value: 'high' } } } } };
  const targetOf = (ref) => [`on:${ref}`, `note:${ref}`];
  const rated = ratedTargets(ratings, targetOf);
  assert.deepEqual(Object.keys(rated).sort(), ['note:Foo', 'on:Foo']);
  assert.equal(rated['note:Foo'].primary, 'on:Foo');
  const answers = [{ on: 'Foo', factors: { impact: 'low' } }];
  const view = attentionView(ratings, answers, { targetOf });
  assert.deepEqual(view['note:Foo'].corrections, { impact: 'low' });
  assert.deepEqual(view['on:Foo'].corrections, { impact: 'low' });
  const items = rateDoc({ sections: [{ blocks: [{ block: 'items', items: [{ id: 'choice:Foo', target: { note: 'Foo', of: 'Foo' } }] }] }] }, { ratings, targetOf }).sections[0].blocks[0].items;
  assert.equal(items[0].level, 'high');
});

test('already decided: a find-decision question, its quote confirmed, writes told and re-rates', async () => {
  const dir = folder();
  writeFileSync(path.join(dir, 'review', 'provenance.yaml'), '# kept\nother:\n  origin: own\ndoc:\n  origin: own\n  specialist-review:\n    specialist: security\n    outcome: cant-decide\n');
  const s = await serve(dir);
  try {
    let r = await query(s, 'mutation { findDecision(target: "on:doc") { on question { id kind } } }');
    assert.equal(r.errors, null, JSON.stringify(r.errors));
    const qid = r.data.findDecision.question.id;
    assert.equal(r.data.findDecision.question.kind, 'find-decision');
    // nothing is recorded yet
    assert.equal(itemsOf(await query(s, ATTENTION))['on:doc'].level, 'review');
    // a quote is refused on a plain question, and a verdict on a find-decision one
    assert.throws(() => reply(dir, qid, 'Found it.', { adapter, proposal: { verdict: 'accept' } }), /quote and a date/);
    reply(dir, qid, 'You said it in the planning chat on 2 Dec.', { adapter, proposal: { quote: 'no double booking', date: '2026-12-02' } });
    // as the page would get it (this server doesn't watch the files)
    const q = { proposalView: proposalView(adapter.targets(adapter.load(dir).model), [], readQuestions(path.join(dir, 'review')).find((x) => x.id === qid)) };
    assert.equal(q.proposalView.kind, 'decision');
    assert.equal(q.proposalView.status, 'open');
    r = await query(s, 'mutation($question: ID!, $fp: String!) { actOnProposal(question: $question, action: use, fp: $fp) { question { id } } }', { question: qid, fp: q.proposalView.fp });
    assert.equal(r.errors, null, JSON.stringify(r.errors));
    const prov = readFileSync(path.join(dir, 'review', 'provenance.yaml'), 'utf8');
    assert.match(prov, /# kept/);
    assert.deepEqual(parse(prov).doc, { origin: 'told', quote: 'no double booking', date: '2026-12-02' });
    assert.deepEqual(parse(prov).other, { origin: 'own' });
    assert.deepEqual(answersOf(dir), [{ on: 'doc', factors: { decided: 'yes' }, decision: { quote: 'no double booking', date: '2026-12-02', how: 'found', question: qid } }]);
    const st = itemsOf(await query(s, ATTENTION));
    assert.equal(st['on:doc'].level, 'skip');
    assert.equal(st['on:doc'].decision.quote, 'no double booking');
    assert.equal(proposalView(adapter.targets(adapter.load(dir).model), [], readQuestions(path.join(dir, 'review')).find((x) => x.id === qid)).status, 'used');
  } finally {
    await s.close();
  }
});

test('already decided: the reviewer can type the decision; bad input is refused', async () => {
  const dir = folder();
  const s = await serve(dir);
  try {
    const say = (target, text) => query(s, 'mutation($target: ID!, $text: String!) { sayDecision(target: $target, text: $text) { answer { target } rating { level } } }', { target, text });
    for (const [t, text] of [['on:doc', ''], ['on:doc', 'one\n\ntwo'], ['on:doc', 'x'.repeat(401)], ['on:gone', 'ok']]) {
      assert.equal(code(await say(t, text)), 'BAD_INPUT', `${t} ${text.slice(0, 10)}`);
    }
    // a missing text, an unknown action and extra fields are the schema's to refuse
    assert.ok((await query(s, 'mutation { sayDecision(target: "on:doc") { answer { target } } }')).errors);
    const r = await say('on:doc', 'Only the owner edits it');
    assert.equal(r.errors, null, JSON.stringify(r.errors));
    assert.equal(r.data.sayDecision.rating.level, 'skip');
    const prov = parse(readFileSync(path.join(dir, 'review', 'provenance.yaml'), 'utf8'));
    assert.equal(prov.doc.origin, 'told');
    assert.equal(prov.doc.quote, 'Only the owner edits it');
    assert.match(prov.doc.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(answersOf(dir)[0].decision.how, 'typed');
    assert.equal(itemsOf(await query(s, ATTENTION))['on:doc'].level, 'skip');
  } finally {
    await s.close();
  }
});

test('already decided: typing the decision after asking where it was said closes that find-decision question', async () => {
  const dir = folder();
  const s = await serve(dir);
  try {
    let r = await query(s, 'mutation { findDecision(target: "on:doc") { question { id } } }');
    assert.equal(r.errors, null, JSON.stringify(r.errors));
    const qid = r.data.findDecision.question.id;
    r = await query(s, 'mutation { ask(target: "on:doc", text: "And why?") { id } }');
    const plain = r.data.ask.id;
    r = await query(s, 'mutation($text: String!) { sayDecision(target: "on:doc", text: $text) { answer { target } } }', { text: 'Only the owner edits it' });
    assert.equal(r.errors, null, JSON.stringify(r.errors));
    const qs = readQuestions(path.join(dir, 'review'));
    const q = qs.find((x) => x.id === qid);
    assert.equal(q.status, 'answered');
    assert.equal(q.withdrawn, true);
    assert.match(q.reply, /typed the decision/);
    assert.equal(qs.find((x) => x.id === plain).status, 'open', 'a plain question on the item is still the answerer\'s');
    // closed by the reviewer's own doing: no "new" badge for it
    const seen = parse(readFileSync(path.join(dir, 'review', 'seen.yaml'), 'utf8')).seen;
    assert.equal(Object.values(seen)[0][qid], q.replied);
  } finally {
    await s.close();
  }
});

test('already decided on a specialist-decided item keeps the specialist decision beside the told one, and touches nothing else', async () => {
  const dir = folder();
  const file = path.join(dir, 'review', 'provenance.yaml');
  const long = 'x'.repeat(30) + ' a quote long enough that re-printing the file would fold it onto a second line, which it must not';
  const text = `# kept\nother:\n  origin: told\n  quote: "${long}"\n  date: 2026-12-01\ndoc:\n  origin: specialist\n  specialist: security\n  decision: run only allowlisted commands\n  why: injection\n  conditions:\n    - R1 no shell\n    - S1 audit log\n  checked:\n    - other\n    - src/run.mjs:12\n  date: 2026-12-06\nlast:   {origin: own}\n`;
  writeFileSync(file, text);
  const s = await serve(dir);
  try {
    const say = (t) => query(s, 'mutation($text: String!) { sayDecision(target: "on:doc", text: $text) { answer { target } } }', { text: t });
    let r = await say('only allowlisted commands run');
    assert.equal(r.errors, null, JSON.stringify(r.errors));
    const after = readFileSync(file, 'utf8');
    const p = parse(after);
    assert.deepEqual(p.doc, {
      origin: 'told', quote: 'only allowlisted commands run', date: p.doc.date,
      'specialist-review': { specialist: 'security', outcome: 'decided', decision: 'run only allowlisted commands', why: 'injection', conditions: ['R1 no shell', 'S1 audit log'], checked: ['other', 'src/run.mjs:12'], date: '2026-12-06' },
    });
    // every other byte is as it was: no re-wrapped quotes, no re-spaced entries
    const cut = (t) => [t.slice(0, t.indexOf('doc:\n')), t.slice(t.indexOf('last:'))];
    assert.deepEqual(cut(after), cut(text));
    // the popup still shows the specialist's decision
    const st = (await query(s, `{ review { attention { items { target specialistState { state specialist decision } } } } }`)).data.review.attention.items.find((i) => i.target === 'on:doc').specialistState;
    assert.deepEqual(st, { state: 'decided', specialist: 'security', decision: 'run only allowlisted commands' });
    // the same words again change nothing; other words are refused, and nothing is written
    r = await say('only allowlisted commands run');
    assert.equal(r.errors, null, JSON.stringify(r.errors));
    assert.equal(readFileSync(file, 'utf8'), after);
    const answers = readFileSync(path.join(dir, 'review', 'answers.yaml'), 'utf8');
    r = await say('something else');
    assert.equal(code(r), 'CONFLICT');
    assert.match(r.errors[0].message, /already records your decision/);
    assert.equal(readFileSync(file, 'utf8'), after);
    assert.equal(readFileSync(path.join(dir, 'review', 'answers.yaml'), 'utf8'), answers);
  } finally {
    await s.close();
  }
});

test('a told decision never guesses at an entry it does not understand', async () => {
  const { writeTold } = await import('../src/attention.mjs');
  const dir = temp();
  const file = path.join(dir, 'p.yaml');
  for (const text of ['a:\n  origin: invented\n  decision: d\n', 'a: just text\n', 'a:\n  origin: specialist\n  decision: d\n  specialist-review:\n    outcome: agrees\n']) {
    writeFileSync(file, text);
    assert.throws(() => writeTold(dir, 'p.yaml', 'a', { quote: 'q', date: '2026-12-14' }), /left as it is/);
    assert.equal(readFileSync(file, 'utf8'), text);
  }
  // an agent's own account is replaced; a needs-approval decision and unknown fields stay
  writeFileSync(file, 'a:\n  origin: built-on\n  on: b\n  added: more\n  note: keep me\n  specialist-review:\n    specialist: security\n    outcome: needs-approval\n    decision: d\n');
  writeTold(dir, 'p.yaml', 'a', { quote: 'q', date: '2026-12-14' });
  assert.deepEqual(parse(readFileSync(file, 'utf8')).a, { origin: 'told', quote: 'q', date: '2026-12-14', note: 'keep me', 'specialist-review': { specialist: 'security', outcome: 'needs-approval', decision: 'd' } });
  // what a test specialist checked on a specialist's decision stays where a skill looks for it
  writeFileSync(file, 'a:\n  origin: specialist\n  specialist: security\n  decision: d\n  cases-checked:\n    by: test-adequacy\n    outcome: adequate\n');
  writeTold(dir, 'p.yaml', 'a', { quote: 'q', date: '2026-12-14' });
  assert.deepEqual(parse(readFileSync(file, 'utf8')).a, { origin: 'told', quote: 'q', date: '2026-12-14', 'specialist-review': { specialist: 'security', outcome: 'decided', decision: 'd' }, 'cases-checked': { by: 'test-adequacy', outcome: 'adequate' } });
  // a flow-style file, or none, still gets the entry
  writeFileSync(file, '{b: {origin: own}}\n');
  writeTold(dir, 'p.yaml', 'a', { quote: 'q', date: '2026-12-14' });
  assert.deepEqual(parse(readFileSync(file, 'utf8')), { b: { origin: 'own' }, a: { origin: 'told', quote: 'q', date: '2026-12-14' } });
  writeTold(dir, 'none.yaml', 'a', { quote: 'q', date: '2026-12-14' });
  assert.deepEqual(parse(readFileSync(path.join(dir, 'none.yaml'), 'utf8')), { a: { origin: 'told', quote: 'q', date: '2026-12-14' } });
});

test('reviewer settings: who the review is for, picked on the page and saved for next time; the profile is edited there', async () => {
  const dir = folder();
  const root = temp();
  mkdirSync(path.join(root, 'ana'));
  writeFileSync(path.join(root, 'ana', 'profile.md'), '# Ana\n');
  writeFileSync(path.join(root, 'ana', 'calibration.jsonl'), '{"kind":"correction"}\n{"kind":"miss"}\n');
  const settings = path.join(temp(), 'cfg', 'settings.json');
  const env = { REVIEW_VIEWER_SETTINGS: settings };
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false, reviewersRoot: root, reviewerEnv: env });
  const SETTINGS = 'root rootFrom reviewer reviewerFrom reviewers profile { text hash } log';
  const choose = (name) => query(s, `mutation($name: String!) { chooseReviewer(name: $name) { ${SETTINGS} } }`, { name });
  const save = (text, hash) => query(s, `mutation($text: String!, $hash: String!) { saveProfile(text: $text, hash: $hash) { ${SETTINGS} } }`, { text, hash });
  try {
    let v = (await query(s, `{ reviewerSettings { ${SETTINGS} } }`)).data.reviewerSettings;
    assert.equal(v.root, path.resolve(root));
    assert.equal(v.rootFrom, 'flag');
    assert.equal(v.reviewer, 'stub-reviewer'); // the ratings file's, until one is picked
    assert.equal(v.reviewerFrom, 'ratings');
    assert.deepEqual(v.reviewers, ['ana']);
    v = (await choose('ana')).data.chooseReviewer;
    assert.equal(v.reviewer, 'ana');
    assert.equal(v.profile.text, '# Ana\n');
    assert.equal(v.log.total, 2);
    assert.deepEqual(JSON.parse(readFileSync(settings, 'utf8')), { reviewer: 'ana' });
    let r = await save('# Ana\n\n- React UI\n', v.profile.hash);
    assert.equal(r.errors, null, JSON.stringify(r.errors));
    assert.equal(readFileSync(path.join(root, 'ana', 'profile.md'), 'utf8'), '# Ana\n\n- React UI\n');
    // saved over a newer profile: refused
    r = await save('old', v.profile.hash);
    assert.equal(code(r), 'CONFLICT');
    // a new reviewer gets a profile to fill in
    v = (await choose('bo')).data.chooseReviewer;
    assert.deepEqual(v.reviewers, ['ana', 'bo']);
    assert.match(v.profile.text, /Reviewer profile: bo/);
    for (const bad of ['../x', 'Bo']) assert.equal(code(await choose(bad)), 'BAD_INPUT', bad);
  } finally {
    await s.close();
  }
  // next run: the pick comes from the settings file
  assert.equal(resolveReviewer({ flags: { reviewersRoot: root }, env }).reviewer, 'bo');
  assert.equal(resolveReviewer({ flags: { reviewersRoot: root }, env }).reviewerFrom, 'settings');
});

test('the ratings a page is drawn from follow the reviewer\'s corrections: correctRatings and correctedReader', async () => {
  const { correctRatings, correctedReader } = await import('../src/attention.mjs');
  const { rate } = await import('./fake-rater.mjs');
  const answers = [{ on: 'doc', factors: { impact: 'low' } }];
  const r = correctRatings(RATINGS, answers, { rate });
  assert.equal(r.items.doc.level, 'maybe');
  assert.equal(r.items.doc.ratedLevel, 'review');
  assert.equal(r.items.gone, RATINGS.items.gone, 'an uncorrected item is left as it is');
  assert.equal(correctRatings(RATINGS, answers, {}), RATINGS, 'no rule: nothing re-rated');
  assert.equal(correctRatings(RATINGS, [], { rate }), RATINGS);
  const files = new Map([['review/attention.json', JSON.stringify(RATINGS)], ['spec/x', 'x']]);
  const base = { describe: (f) => f, exists: (f) => files.has(f), read: (f) => files.get(f), list: () => [] };
  const reader = correctedReader(base, 'review/attention.json', () => answers, { rate });
  assert.equal(JSON.parse(reader.read('review/attention.json')).items.doc.level, 'maybe');
  assert.equal(reader.read('spec/x'), 'x');
});

test('a correction that changes an item\'s level draws the page again with the new level, so filters, folds and counts follow it', async () => {
  const { docAdapter } = await import('../src/review-doc.mjs');
  const dir = folder();
  const doc = { title: 'T', sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', group: 'level', items: [{ id: 'doc', kind: 'part', title: 'doc', target: { on: 'doc' } }] }] }] };
  const docPage = docAdapter({
    ...adapter,
    doc: () => doc,
    load: () => ({ model: {}, lines: [] }),
    targets: undefined,
    render: undefined,
  });
  const s = await startServer(dir, { adapter: docPage, out: () => {}, log: () => {}, watchFiles: false });
  try {
    const page = () => fetch(s.url).then((x) => x.text());
    assert.match(await page(), /data-target="on:doc"[^>]*data-attention="high"/);
    const r = await query(s, 'mutation { setFactor(target: "on:doc", factor: "impact", value: "low") { rating { page } } }');
    assert.equal(r.data.setFactor.rating.page, 'normal');
    assert.match(await page(), /data-target="on:doc"[^>]*data-attention="normal"/);
  } finally {
    await s.close();
  }
});

test('the reviewer\'s decision keeps the part a specialist decided, as decided, and drops a true hand-back', async () => {
  const { toldEntry } = await import('../src/attention.mjs');
  const said = { quote: 'up to a day before', date: '2026-12-29' };
  const block = (over) => ({ specialist: 'security', outcome: 'cant-decide', why: 'how late is a product choice', date: '2026-12-06', ...over });
  const part = block({ decision: 'only the owner may cancel' });
  const kept = { ...part, outcome: 'decided' };
  assert.deepEqual(toldEntry({ origin: 'own', 'specialist-review': part }, said), { entry: { origin: 'told', ...said, 'specialist-review': kept }, changed: true });
  assert.deepEqual(toldEntry({ origin: 'own', 'specialist-review': block() }, said).entry, { origin: 'told', ...said });
  // the same words confirmed again settle it too
  assert.deepEqual(toldEntry({ origin: 'told', ...said, 'specialist-review': part }, said).entry['specialist-review'], kept);
  // on a finding the block keeps the wording it is about
  const on = { ...said, of: 'NEW' };
  assert.deepEqual(toldEntry({ origin: 'own', of: 'OLD', 'specialist-review': part }, on).entry, { origin: 'told', ...on, 'specialist-review': { ...kept, of: 'OLD' } });
  assert.deepEqual(toldEntry({ origin: 'told', quote: 'x', of: 'OLD', 'specialist-review': part }, on).entry, { origin: 'told', ...on, 'specialist-review': { ...kept, of: 'OLD' } });
});

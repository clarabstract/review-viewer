// Attention ratings against the stub adapter and a stand-in rater.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { attentionView, loadRater, rateDoc, ratedTargets, readRatings } from '../src/attention.mjs';
import { calibrate, reply, startServer } from '../src/review-server.mjs';
import { RATINGS } from './fake-rater.mjs';
import { resolveReviewer } from '../src/reviewer.mjs';
import { proposalView, readQuestions } from '../src/review-files.mjs';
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

async function serve(dir) {
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false });
  const api = async (method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${s.port}${p}`, { method, headers: { 'X-Review-Token': s.token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return { ...s, api };
}
const answersOf = (dir) => parse(readFileSync(path.join(dir, 'review', 'answers.yaml'), 'utf8')).answers;

test('ratings are read and mapped to the page\'s levels; unrated and off-page items get none', async () => {
  const dir = folder();
  assert.equal(readRatings(dir).scope, 'notes');
  assert.equal(readRatings(temp()), null);
  const s = await serve(dir);
  try {
    const { body } = await s.api('GET', '/api/state');
    assert.deepEqual(Object.keys(body.attention.items), ['on:doc']);
    const v = body.attention.items['on:doc'];
    assert.equal(v.level, 'review');
    assert.equal(v.page, 'high');
    assert.equal(v.route, 'reviewer');
    assert.equal(v.specialistState.state, 'cant-decide');
    assert.equal(v.specialistState.why, 'Policy question');
    assert.equal(body.attention.canCorrect, true);
    const page = await fetch(`http://127.0.0.1:${s.port}/?token=${s.token}`).then((r) => r.text());
    assert.match(page, /<script>[^]*rv-att-pill/);
  } finally {
    await s.close();
  }
});

test('a factor correction is saved as net factors and re-rated; invalid ones are refused', async () => {
  const dir = folder();
  const s = await serve(dir);
  try {
    let r = await s.api('POST', '/api/factors', { target: 'on:doc', factor: 'impact', value: 'medium' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.attention, { level: 'maybe', route: 'reviewer', step: 4, page: 'normal' });
    assert.deepEqual(answersOf(dir), [{ on: 'doc', factors: { impact: 'medium' } }]);
    // a comment saved from the page keeps the factors
    assert.equal((await s.api('POST', '/api/answer', { on: 'doc', comment: 'hm' })).status, 200);
    assert.deepEqual(answersOf(dir), [{ on: 'doc', comment: 'hm', factors: { impact: 'medium' } }]);
    const st = (await s.api('GET', '/api/state')).body;
    assert.equal(st.attention.items['on:doc'].level, 'maybe');
    assert.deepEqual(st.attention.items['on:doc'].corrections, { impact: 'medium' });
    for (const bad of [
      { target: 'on:doc', factor: 'uncertainty', value: 'low' },
      { target: 'on:doc', factor: 'impact', value: 'huge' },
      { target: 'on:gone', factor: 'impact', value: 'low' },
      { target: 'on:doc', factor: 'impact', value: 'low', extra: 1 },
    ]) assert.equal((await s.api('POST', '/api/factors', bad)).status, 400, JSON.stringify(bad));
    // back to the rater's value: the correction goes
    r = await s.api('POST', '/api/factors', { target: 'on:doc', factor: 'impact', value: 'high' });
    assert.equal(r.body.attention.level, 'review');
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

test('a provenance record changed while the page is open reaches it; a broken one is no review', async () => {
  const dir = folder();
  const r = structuredClone(RATINGS);
  delete r.items.doc.specialistReview;
  r.items.doc.route = 'specialist:security';
  writeFileSync(path.join(dir, 'review', 'attention.json'), JSON.stringify(r));
  const file = path.join(dir, 'review', 'provenance.yaml');
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {} });
  const ctl = new AbortController();
  try {
    const res = await fetch(`http://127.0.0.1:${s.port}/api/events?token=${s.token}`, { headers: { 'X-Review-Token': s.token }, signal: ctl.signal });
    assert.equal(res.status, 200);
    const reader = res.body.getReader();
    const seen = async (what) => {
      for (let text = ''; !text.includes(what);) {
        const { value, done } = await reader.read();
        assert.ok(!done, `the stream ended before ${what}`);
        text += Buffer.from(value).toString('utf8');
      }
    };
    writeFileSync(file, 'doc:\n  origin: own\n  specialist-review:\n    specialist: security\n    outcome: needs-approval\n');
    await seen('"state":"needs-approval"');
    writeFileSync(file, 'doc: [');
    await seen('"state":"waiting"');
  } finally {
    ctl.abort();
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
    let r = await s.api('POST', '/api/decided', { target: 'on:doc', action: 'find' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const qid = r.body.question.id;
    assert.equal(r.body.question.kind, 'find-decision');
    // nothing is recorded yet
    assert.equal((await s.api('GET', '/api/state')).body.attention.items['on:doc'].level, 'review');
    // a quote is refused on a plain question, and a verdict on a find-decision one
    assert.throws(() => reply(dir, qid, 'Found it.', { adapter, proposal: { verdict: 'accept' } }), /quote and a date/);
    reply(dir, qid, 'You said it in the planning chat on 2 Dec.', { adapter, proposal: { quote: 'no double booking', date: '2026-12-02' } });
    // as the page would get it (this server doesn't watch the files)
    const q = { proposalView: proposalView(adapter.targets(adapter.load(dir).model), [], readQuestions(path.join(dir, 'review')).find((x) => x.id === qid)) };
    assert.equal(q.proposalView.kind, 'decision');
    assert.equal(q.proposalView.status, 'open');
    r = await s.api('POST', '/api/proposal', { question: qid, action: 'use', fp: q.proposalView.fp });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const prov = readFileSync(path.join(dir, 'review', 'provenance.yaml'), 'utf8');
    assert.match(prov, /# kept/);
    assert.deepEqual(parse(prov).doc, { origin: 'told', quote: 'no double booking', date: '2026-12-02' });
    assert.deepEqual(parse(prov).other, { origin: 'own' });
    assert.deepEqual(answersOf(dir), [{ on: 'doc', factors: { decided: 'yes' }, decision: { quote: 'no double booking', date: '2026-12-02', how: 'found', question: qid } }]);
    const st = (await s.api('GET', '/api/state')).body;
    assert.equal(st.attention.items['on:doc'].level, 'skip');
    assert.equal(st.attention.items['on:doc'].decision.quote, 'no double booking');
    assert.equal(proposalView(adapter.targets(adapter.load(dir).model), [], readQuestions(path.join(dir, 'review')).find((x) => x.id === qid)).status, 'used');
  } finally {
    await s.close();
  }
});

test('already decided: the reviewer can type the decision; bad input is refused', async () => {
  const dir = folder();
  const s = await serve(dir);
  try {
    for (const bad of [
      { target: 'on:doc', action: 'say' },
      { target: 'on:doc', action: 'say', text: 'one\n\ntwo' },
      { target: 'on:doc', action: 'say', text: 'x'.repeat(401) },
      { target: 'on:gone', action: 'say', text: 'ok' },
      { target: 'on:doc', action: 'guess' },
      { target: 'on:doc', action: 'find', extra: 1 },
    ]) assert.equal((await s.api('POST', '/api/decided', bad)).status, 400, JSON.stringify(bad));
    const r = await s.api('POST', '/api/decided', { target: 'on:doc', action: 'say', text: 'Only the owner edits it' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const prov = parse(readFileSync(path.join(dir, 'review', 'provenance.yaml'), 'utf8'));
    assert.equal(prov.doc.origin, 'told');
    assert.equal(prov.doc.quote, 'Only the owner edits it');
    assert.match(prov.doc.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(answersOf(dir)[0].decision.how, 'typed');
    assert.equal((await s.api('GET', '/api/state')).body.attention.items['on:doc'].level, 'skip');
  } finally {
    await s.close();
  }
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
  const api = async (method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${s.port}${p}`, { method, headers: { 'X-Review-Token': s.token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  try {
    let v = (await api('GET', '/api/reviewer')).body;
    assert.equal(v.root, path.resolve(root));
    assert.equal(v.rootFrom, 'flag');
    assert.equal(v.reviewer, 'stub-reviewer'); // the ratings file's, until one is picked
    assert.equal(v.reviewerFrom, 'ratings');
    assert.deepEqual(v.reviewers, ['ana']);
    v = (await api('POST', '/api/reviewer', { action: 'choose', reviewer: 'ana' })).body;
    assert.equal(v.reviewer, 'ana');
    assert.equal(v.profile.text, '# Ana\n');
    assert.equal(v.log.total, 2);
    assert.deepEqual(JSON.parse(readFileSync(settings, 'utf8')), { reviewer: 'ana' });
    let r = await api('POST', '/api/reviewer', { action: 'profile', text: '# Ana\n\n- React UI\n', hash: v.profile.hash });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(readFileSync(path.join(root, 'ana', 'profile.md'), 'utf8'), '# Ana\n\n- React UI\n');
    // saved over a newer profile: refused
    r = await api('POST', '/api/reviewer', { action: 'profile', text: 'old', hash: v.profile.hash });
    assert.equal(r.status, 409);
    // a new reviewer gets a profile to fill in
    v = (await api('POST', '/api/reviewer', { action: 'choose', reviewer: 'bo' })).body;
    assert.deepEqual(v.reviewers, ['ana', 'bo']);
    assert.match(v.profile.text, /Reviewer profile: bo/);
    for (const bad of [{ action: 'choose', reviewer: '../x' }, { action: 'choose', reviewer: 'Bo' }, { action: 'other' }, { action: 'choose', reviewer: 'x', extra: 1 }]) {
      assert.equal((await api('POST', '/api/reviewer', bad)).status, 400, JSON.stringify(bad));
    }
  } finally {
    await s.close();
  }
  // next run: the pick comes from the settings file
  assert.equal(resolveReviewer({ flags: { reviewersRoot: root }, env }).reviewer, 'bo');
  assert.equal(resolveReviewer({ flags: { reviewersRoot: root }, env }).reviewerFrom, 'settings');
});

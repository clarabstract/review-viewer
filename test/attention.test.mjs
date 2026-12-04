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
import { calibrate, startServer } from '../src/review-server.mjs';
import { RATINGS } from './fake-rater.mjs';
import adapter from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-att-')); temps.push(d); return d; };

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
    assert.equal(v.specialistReview.outcome, 'cant-decide');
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
  const env = { ...process.env, REVIEWERS_ROOT: '', REVIEWER: '' };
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

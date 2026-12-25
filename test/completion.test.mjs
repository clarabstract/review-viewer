// "The review is complete": said on the page, kept in the folder, heard by a
// waiting thread, acknowledged by it, and taken back when it no longer holds.
// `wait` and `received` run as the processes a skill runs.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { HEARD_MS, justHeard } from '../src/review-completion.mjs';
import { startServer } from '../src/review-server.mjs';
import { watchServer } from '../src/review-watch.mjs';
import { query } from './gql.mjs';
import adapter from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, 'stub-cli.mjs');
const temps = [];
const open = [];
after(async () => {
  for (const c of open) await c();
  for (const d of temps) rmSync(d, { recursive: true, force: true });
});
function folder() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-complete-'));
  temps.push(dir);
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  return dir;
}
async function serve(dir = folder(), opts = {}) {
  const out = [];
  const s = await startServer(dir, { adapter, out: (l) => out.push(l), log: () => {}, watchFiles: false, revisionPollMs: 50, ...opts });
  open.push(s.close);
  return { ...s, dir, out };
}
const until = async (f, what, ms = 8000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > end) throw new Error(`never: ${what}`);
    await new Promise((r) => { setTimeout(r, 40); });
  }
};
const now = async (s) => (await query(s, '{ review { version completion { at received listening } } }')).data.review;
const accept = (s, note) => query(s, 'mutation($i: AnswerInput!) { answer(input: $i) { target } }', { i: { target: `note:${note}`, verdict: 'accept' } });
const complete = async (s, seenVersion) => query(s, 'mutation($v: String) { completeReview(seenVersion: $v) { at received listening } }', { v: seenVersion ?? (await now(s)).version });
const received = (dir) => spawnSync(process.execPath, [CLI, 'received', dir], { encoding: 'utf8' });
function wait(dir) {
  const child = spawn(process.execPath, [CLI, 'wait', dir], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  child.stdout.on('data', (c) => { stdout += c; });
  open.push(() => { child.kill(); });
  return { child, done: new Promise((r) => { child.on('close', (code) => r({ code, stdout })); }) };
}

test('refused while something is left to decide, or from a page that is out of date', async () => {
  const s = await serve();
  await accept(s, 'first');
  let r = await complete(s);
  assert.match(r.errors[0].message, /^Not sent: 1 still left to decide$/);
  assert.equal(r.errors[0].extensions.code, 'CONFLICT');
  await accept(s, 'second');
  r = await complete(s, 'another-version');
  assert.match(r.errors[0].message, /Reload/);
  assert.equal(r.errors[0].extensions.reload, true);
  assert.deepEqual((await now(s)).completion, { at: null, received: null, listening: false });
  assert.equal(received(s.dir).status, 1, 'nothing to acknowledge');
});

test('a waiting thread is woken by it, across a restart of the server, and its acknowledgement reaches the page', async () => {
  let s = await serve();
  const { dir } = s;
  const w = wait(dir);
  await until(async () => (await now(s)).completion.listening, 'the page says a thread is listening');
  await accept(s, 'first');
  await accept(s, 'second');
  await s.close();
  s = await serve(dir);
  const sent = (await complete(s)).data.completeReview;
  assert.ok(sent.at);
  assert.equal(sent.received, null);
  assert.deepEqual(s.out.filter((l) => l.startsWith('COMPLETE ')).length, 1);
  const { code, stdout } = await w.done;
  assert.equal(code, 0);
  assert.equal(JSON.parse(/^COMPLETE (.*)$/m.exec(stdout)[1]).at, sent.at);
  assert.equal((await now(s)).completion.listening, true, 'the thread has heard it, and is on its way');
  assert.equal((await now(s)).completion.received, null, 'hearing it is not acknowledging it');
  const r = received(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^COMPLETE /);
  await until(async () => (await now(s)).completion.received, 'the acknowledgement on the page');
  assert.match(received(dir).stderr, /Already acknowledged/);
  assert.equal(readFileSync(path.join(dir, 'review', 'completion', '.gitignore'), 'utf8'), '*\n');
  assert.deepEqual(readdirSync(path.join(dir, 'review', 'completion')).filter((f) => f.startsWith('waiting-')), []);
});

test('said while nobody listens, it is there for the next wait; said twice, it is one', async () => {
  const s = await serve();
  await accept(s, 'first');
  await accept(s, 'second');
  const first = (await complete(s)).data.completeReview;
  assert.equal(first.listening, false);
  assert.equal((await complete(s)).data.completeReview.at, first.at);
  assert.equal(s.out.filter((l) => l.startsWith('COMPLETE ')).length, 1);
  const { code, stdout } = await wait(s.dir).done;
  assert.equal(code, 0);
  assert.match(stdout, new RegExp(first.at));
});

test('it goes when something is left to decide again, and, once acknowledged, when an answer changes', async () => {
  const s = await serve();
  await accept(s, 'first');
  await accept(s, 'second');
  await complete(s);
  // still not picked up: another answer leaves it, since the thread reads them only then
  await query(s, 'mutation($i: AnswerInput!) { answer(input: $i) { target } }', { i: { target: 'on:doc', comment: 'One more thing.' } });
  assert.ok((await now(s)).completion.at);
  await query(s, 'mutation($i: AnswerInput!) { answer(input: $i) { target } }', { i: { target: 'note:first' } });
  assert.equal((await now(s)).completion.at, null, 'one is open again');
  assert.equal(received(s.dir).status, 1);
  await accept(s, 'first');
  await complete(s);
  assert.equal(received(s.dir).status, 0);
  await until(async () => (await now(s)).completion.received, 'acknowledged');
  // a question is answered on its own, so it changes nothing here
  await query(s, 'mutation { ask(target: "note:first", text: "Why?") { id } }');
  assert.ok((await now(s)).completion.received);
  await query(s, 'mutation($i: AnswerInput!) { answer(input: $i) { target } }', { i: { target: 'on:doc', comment: 'And another.' } });
  assert.deepEqual((await now(s)).completion.at, null, 'the thread has not seen this one');
});

test('a new item in the files takes it back, also when they changed while no server ran', async () => {
  let s = await serve();
  const { dir } = s;
  await accept(s, 'first');
  await accept(s, 'second');
  await complete(s);
  await s.close();
  writeFileSync(path.join(dir, 'doc', 'notes.txt'), `${readFileSync(path.join(dir, 'doc', 'notes.txt'), 'utf8')}third: A new one.\n`);
  s = await serve(dir);
  assert.equal((await now(s)).completion.at, null);
  assert.equal(received(dir).status, 1);
});

test('watch prints it too, at once or when it comes; a damaged file is as if nothing was said', async () => {
  const s = await serve(folder(), { serverFile: true });
  await accept(s, 'first');
  await accept(s, 'second');
  const lines = [];
  const stop = new AbortController();
  const watching = watchServer(s.dir, { out: (l) => lines.push(l), log: () => {}, signal: stop.signal });
  await until(async () => (await now(s)).completion.listening, 'a watcher listens');
  await complete(s);
  await until(() => lines.some((l) => l.startsWith('COMPLETE ')), 'the watcher hears it');
  const again = [];
  const second = watchServer(s.dir, { out: (l) => again.push(l), log: () => {}, signal: stop.signal });
  await until(() => again.some((l) => l.startsWith('COMPLETE ')), 'one that connects later hears it');
  stop.abort();
  await Promise.allSettled([watching, second]);
  const file = path.join(s.dir, 'review', 'completion', 'completion.json');
  assert.ok(existsSync(file));
  writeFileSync(file, '{"at": "20');
  await until(async () => (await now(s)).completion.at === null, 'a damaged file counts for nothing');
  assert.ok((await complete(s)).data.completeReview.at, 'and it can be said again');
});

test('wait and received say what is wrong with the folder', () => {
  for (const cmd of ['wait', 'received']) {
    assert.equal(spawnSync(process.execPath, [CLI, cmd], { encoding: 'utf8' }).status, 2);
    const r = spawnSync(process.execPath, [CLI, cmd, path.join(os.tmpdir(), 'no-such-folder-here')], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /doesn't exist/);
  }
});

const both = async (s) => {
  await accept(s, 'first');
  await accept(s, 'second');
};
const say = (s, input) => query(s, 'mutation($i: AnswerInput!) { answer(input: $i) { target } }', { i: input });

test('an answer changed right after the acknowledgement takes it back, before the server has looked', async () => {
  const s = await serve(folder(), { revisionPollMs: 60 * 1000 });
  await both(s);
  await complete(s);
  assert.equal(received(s.dir).status, 0);
  await say(s, { target: 'on:doc', comment: 'Just now.' });
  assert.equal((await now(s)).completion.at, null);
  assert.equal(received(s.dir).status, 1);
});

test('an item the reviewer opens again takes it back during a revision too', async () => {
  const s = await serve();
  await both(s);
  await complete(s);
  assert.equal(spawnSync(process.execPath, [CLI, 'revising', s.dir], { encoding: 'utf8' }).status, 0);
  await say(s, { target: 'note:first' });
  assert.equal((await now(s)).completion.at, null);
  assert.equal(received(s.dir).status, 1);
});

test('a new wait asks again: one acknowledged before is over', async () => {
  const s = await serve();
  await both(s);
  const first = (await complete(s)).data.completeReview;
  assert.equal(received(s.dir).status, 0);
  await until(async () => (await now(s)).completion.received, 'acknowledged');
  const w = wait(s.dir);
  await until(async () => { const c = (await now(s)).completion; return c.listening && !c.at; }, 'the page can say it again');
  const second = (await complete(s)).data.completeReview;
  assert.notEqual(second.at, first.at);
  const { code, stdout } = await w.done;
  assert.equal(code, 0);
  assert.match(stdout, new RegExp(second.at));
});

test('a thread that heard it long ago and never acknowledged it counts as gone', () => {
  const c = { at: 'x', heard: new Date(1000).toISOString(), received: null };
  assert.equal(justHeard(c, 1000 + HEARD_MS - 1), true);
  assert.equal(justHeard(c, 1000 + HEARD_MS), false);
  assert.equal(justHeard({ ...c, received: 'y' }, 1001), false);
  assert.equal(justHeard(null), false);
});

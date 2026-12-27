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
import { HEARD_MS, TOLD_MS, justHeard, justTold, overdue, someoneWaits, attend, whoAsked } from '../src/review-completion.mjs';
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
function wait(dir, env = {}) {
  const child = spawn(process.execPath, [CLI, 'wait', dir], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CLAUDE_PID: '', REVIEW_VIEWER_NO_TELL: '1', ...env } });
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
  const c = { at: new Date(1000).toISOString(), heard: { at: new Date(1000).toISOString(), pid: null }, received: null };
  assert.equal(justHeard(c, 1000 + HEARD_MS - 1), true);
  assert.equal(justHeard(c, 1000 + HEARD_MS), false);
  assert.equal(justHeard({ ...c, received: 'y' }, 1001), false);
  assert.equal(justHeard(null), false);
  assert.equal(justHeard({ ...c, heard: { ...c.heard, pid: gonePid() } }, 1001), false, 'its session has gone');
  assert.equal(overdue(c, 1000 + HEARD_MS - 1), false);
  assert.equal(overdue(c, 1000 + HEARD_MS), true);
  assert.equal(overdue({ ...c, received: 'y' }, 1000 + HEARD_MS), false);
  const told = { ...c, told: { at: new Date(1000).toISOString(), problem: null } };
  assert.equal(justTold(told, 1000 + TOLD_MS - 1), true);
  assert.equal(justTold(told, 1000 + TOLD_MS), false);
  assert.equal(justTold({ ...told, told: { ...told.told, problem: 'no' } }, 1001), false);
});

// ---- A session whose process has gone ----

const gonePid = () => spawnSync(process.execPath, ['-e', '']).pid;
// a stand-in for a session's process, with the file Claude Code keeps for it
function session(address = 'session_0123456789abcdef') {
  const config = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-config-'));
  temps.push(config);
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  open.push(() => { child.kill(); });
  mkdirSync(path.join(config, 'sessions'));
  writeFileSync(path.join(config, 'sessions', `${child.pid}.json`), JSON.stringify({ pid: child.pid, sessionId: 'me', bridgeSessionId: address }));
  return { child, env: { CLAUDE_PID: String(child.pid), CLAUDE_CODE_SESSION_ID: 'me', CLAUDE_CONFIG_DIR: config } };
}
const FULL = '{ review { completion { at received listening telling link } } }';
const full = async (s) => (await query(s, FULL)).data.review.completion;

test('a wait ends with the session it was started from, and the session is sent a message instead', async () => {
  const told = [];
  let answer;
  const s = await serve(folder(), { tell: (who, text) => { told.push({ who, text }); return new Promise((r) => { answer = r; }); } });
  const { child, env } = session();
  const w = wait(s.dir, env);
  await until(async () => (await full(s)).listening, 'it listens');
  child.kill();
  const { code, stdout } = await w.done;
  assert.equal(code, 1);
  assert.equal(stdout, '', 'nothing is told to nobody');
  await until(async () => !(await full(s)).listening, 'the page knows');
  assert.equal(told.length, 0, 'nothing to tell yet');
  await both(s);
  await complete(s);
  await until(() => told.length, 'the session is told');
  assert.equal(told[0].who.address, 'session_0123456789abcdef');
  assert.match(told[0].text, /stub-cli\.mjs"? received /);
  const c = await until(async () => { const x = await full(s); return x.telling && x; }, 'the page says so');
  assert.equal(c.listening, false);
  assert.equal(c.received, null, 'telling it is not hearing from it');
  assert.equal(c.link, 'https://claude.ai/code/session_0123456789abcdef');
  answer(null);
  await new Promise((r) => { setTimeout(r, 300); });
  assert.equal(told.length, 1, 'once');
  assert.equal(received(s.dir).status, 0);
  await until(async () => (await full(s)).received, 'acknowledged');
});

test('a message that could not be sent leaves the page saying that nobody has it, and is not sent again', async () => {
  let n = 0;
  const s = await serve(folder(), { tell: async () => { n += 1; return 'no network'; } });
  const { child, env } = session();
  const w = wait(s.dir, env);
  await until(async () => (await full(s)).listening, 'it listens');
  child.kill();
  await w.done;
  await both(s);
  await complete(s);
  await until(async () => n && !(await full(s)).telling, 'given up');
  await new Promise((r) => { setTimeout(r, 300); });
  const c = await full(s);
  assert.deepEqual([n, c.listening, c.telling, c.received], [1, false, false, null]);
  assert.ok(c.at && c.link);
});

test('a session that is there hears it as before and is sent nothing; one without an address can not be', async () => {
  let n = 0;
  const s = await serve(folder(), { tell: async () => { n += 1; return null; } });
  const { env } = session(null);
  const w = wait(s.dir, env);
  await until(async () => (await full(s)).listening, 'it listens');
  await both(s);
  await complete(s);
  assert.equal((await w.done).code, 0);
  assert.equal((await full(s)).listening, true);
  assert.equal((await full(s)).link, null);
  await new Promise((r) => { setTimeout(r, 300); });
  assert.equal(n, 0);
});

test('a waiting file left by a version that did not note the session counts for nothing', () => {
  const dir = path.join(folder(), 'review');
  mkdirSync(path.join(dir, 'completion'), { recursive: true });
  const file = path.join(dir, 'completion', `waiting-${process.pid}.json`);
  writeFileSync(file, JSON.stringify({ pid: process.pid }));
  assert.equal(someoneWaits(dir), false);
  writeFileSync(file, JSON.stringify({ pid: process.pid, owner: null }));
  assert.equal(someoneWaits(dir), true);
  writeFileSync(file, JSON.stringify({ pid: process.pid, owner: gonePid() }));
  assert.equal(someoneWaits(dir), false);
});

test('who is told: the session last there, a wait outside any session changing nothing, and what it already heard is not sent', async () => {
  let n = 0;
  const s = await serve(folder(), { tell: async () => { n += 1; return null; } });
  const dir = path.join(s.dir, 'review');
  const at = (address) => ({ pid: process.pid, started: null, address });
  attend(dir, at('session_aaaaaaaaaaaa'));
  attend(dir, at('session_bbbbbbbbbbbb'));
  attend(dir, null);
  assert.equal(whoAsked(dir).address, 'session_bbbbbbbbbbbb');
  await both(s);
  // said long ago, when there was no one to tell
  mkdirSync(path.join(dir, 'completion'), { recursive: true });
  writeFileSync(path.join(dir, 'completion', 'asked.json'), 'null');
  writeFileSync(path.join(dir, 'completion', 'completion.json'), JSON.stringify({ at: new Date(Date.now() - 2 * HEARD_MS).toISOString(), reviewer: null }));
  await until(async () => (await full(s)).at, 'the server sees it');
  attend(dir, at('session_bbbbbbbbbbbb'));
  await until(async () => (await full(s)).listening, 'it has just heard it');
  await new Promise((r) => { setTimeout(r, 300); });
  assert.equal(n, 0);
});

test('a folder whose name could run something in a shell is not put in a message', async () => {
  let n = 0;
  const dir = folder();
  const odd = path.join(dir, 'a$(x)');
  cpSync(path.join(HERE, 'fixture'), odd, { recursive: true });
  const s = await serve(odd, { tell: async () => { n += 1; return null; }, name: 'odd' });
  attend(path.join(odd, 'review'), { pid: process.pid, started: null, address: 'session_aaaaaaaaaaaa' });
  await both(s);
  await complete(s);
  await until(() => JSON.parse(readFileSync(path.join(odd, 'review', 'completion', 'completion.json'), 'utf8')).told?.problem, 'refused');
  assert.equal(n, 0);
  assert.equal((await full(s)).telling, false);
});

test('a watch ends with its session too', async () => {
  const s = await serve(folder(), { serverFile: true });
  const { child } = session();
  const watching = watchServer(s.dir, { out: () => {}, log: () => {}, heartbeatMs: 50, session: { pid: child.pid } });
  await until(async () => (await full(s)).listening, 'it listens');
  child.kill();
  await watching;
  await until(async () => !(await full(s)).listening, 'the page knows');
});

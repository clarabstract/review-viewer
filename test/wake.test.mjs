// Waking a session when nobody watches: the argv splitter, watcher presence,
// the wake queue (with a fake wake command) and the watch subcommand. Ported
// from the solution planner's tests, against the stub adapter.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { startServer as viewerStart } from '../src/review-server.mjs';
import { splitCommandLine } from '../src/review-wake.mjs';
import adapter from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'fixture');
const SCRIPT = path.join(HERE, 'stub-cli.mjs');
const FAKE = path.join(HERE, 'fake-wake.mjs');
const ON = 'doc';
const startServer = (dir, opts) => viewerStart(dir, { adapter, ...opts });
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

function tempDir(prefix) {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  temps.push(dir);
  return dir;
}
function copyFixture() {
  const dir = tempDir('review-viewer-wake-');
  cpSync(FIXTURE, dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  return dir;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(50);
  }
}

// A server with the fake wake command in `mode`; `log` lists the runs.
async function serve({ mode = null, delay = 0, ...opts } = {}) {
  const dir = copyFixture();
  const logFile = path.join(tempDir('wake-log-'), 'runs.log');
  const log = [];
  const wakeCommand = mode ? `"${process.execPath}" "${FAKE}" ${mode} ${delay} "${logFile}"` : null;
  const s = await startServer(dir, { out: () => {}, log: (l) => log.push(l), watchFiles: false, wakeCommand, ...opts });
  const api = async (method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${s.port}${p}`, {
      method,
      headers: { 'X-Review-Token': s.token, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const ask = async (text) => {
    const r = await api('POST', '/api/question', { on: ON, text });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.question.id;
  };
  const state = async () => (await api('GET', '/api/state')).body;
  const question = async (id) => (await state()).questions.find((q) => q.id === id);
  const onDisk = (id) => parse(readFileSync(path.join(dir, 'review', 'questions.yaml'), 'utf8')).questions.find((q) => q.id === id);
  const runs = () => (existsSync(logFile) ? readFileSync(logFile, 'utf8').trim().split('\n') : []);
  const beat = () => api('POST', '/api/watch/heartbeat', {});
  return { ...s, dir, log, api, ask, state, question, onDisk, runs, beat };
}

// ---- The splitter --------------------------------------------------------------

test('splitCommandLine: whitespace, both quotes, Windows paths, and what it refuses', () => {
  assert.deepEqual(splitCommandLine('node  wake.mjs --session abc'), ['node', 'wake.mjs', '--session', 'abc']);
  assert.deepEqual(splitCommandLine('"C:\\Program Files\\node.exe" C:\\x\\y.mjs'), ['C:\\Program Files\\node.exe', 'C:\\x\\y.mjs']);
  assert.deepEqual(splitCommandLine(`a 'b "c" d' "e 'f'" g"h i"j ""`), ['a', 'b "c" d', "e 'f'", 'gh ij', '']);
  assert.deepEqual(splitCommandLine('say "a \\"quoted\\" word" \\n'), ['say', 'a "quoted" word', '\\n']);
  assert.deepEqual(splitCommandLine('x; rm -rf / | y && z'), ['x;', 'rm', '-rf', '/', '|', 'y', '&&', 'z'], 'no shell: operators are plain arguments');
  assert.throws(() => splitCommandLine('a "b'), /unclosed "/);
  assert.throws(() => splitCommandLine("a 'b"), /unclosed '/);
  assert.throws(() => splitCommandLine('   '), /empty/);
});

test('a bad --wake-command stops the server from starting', async () => {
  await assert.rejects(startServer(copyFixture(), { out: () => {}, log: () => {}, watchFiles: false, wakeCommand: 'node "x' }), /--wake-command: .*unclosed/);
});

// ---- Waking ----------------------------------------------------------------------

test('no watcher: the wake command runs with the question, and its reply reaches the page', async () => {
  const s = await serve({ mode: 'reply', delay: 300 });
  try {
    const id = await s.ask('Why a skill?');
    assert.equal((await s.question(id)).answering, 'waking');
    await until(async () => (await s.question(id)).status === 'answered', 'the reply');
    const q = await s.question(id);
    assert.equal(q.reply, 'Answer to q1.');
    assert.equal(q.answering, null);
    assert.deepEqual(s.runs(), ['q1 true', 'q1 end'], 'stdin, env and cwd carried the question');
  } finally {
    await s.close();
  }
});

test('a watcher present: no wake, and the page says the agent is answering', async () => {
  const s = await serve({ mode: 'reply' });
  try {
    assert.equal((await s.beat()).status, 200);
    const id = await s.ask('Why a skill?');
    assert.equal((await s.question(id)).answering, 'watcher');
    await sleep(600);
    assert.deepEqual(s.runs(), []);
    assert.equal(s.onDisk(id).status, 'open');
  } finally {
    await s.close();
  }
});

test('no wake command and no watcher: the question just waits, as before', async () => {
  const s = await serve();
  try {
    const q = await s.question(await s.ask('Why?'));
    assert.equal(q.answering, null);
    assert.equal(q.wakeFailed, false);
  } finally {
    await s.close();
  }
});

test('timeout: the run is killed and the question stays open for the next session', async () => {
  const s = await serve({ mode: 'hang', wakeTimeoutMs: 500 });
  try {
    const id = await s.ask('Why?');
    await until(() => s.onDisk(id).wake, 'the failure record');
    assert.match(s.onDisk(id).wake.reason, /longer than 1s|longer than 0s/);
    const q = await s.question(id);
    assert.equal(q.status, 'open');
    assert.equal(q.answering, null);
    assert.equal(q.wakeFailed, true);
  } finally {
    await s.close();
  }
});

test('failure: a non-zero exit keeps the tail of stderr in questions.yaml, and the page gets none of it', async () => {
  const s = await serve({ mode: 'fail' });
  try {
    const id = await s.ask('Why?');
    await until(() => s.onDisk(id).wake, 'the failure record');
    const wake = s.onDisk(id).wake;
    assert.equal(wake.reason, 'it exited with code 3');
    assert.match(wake.failed, /^\d{4}-\d\d-\d\dT/);
    assert.match(wake.stderr, /SECRET-DETAIL/);
    assert.equal(wake.stderr.split('\n').length, 20, 'the last 20 lines');
    assert.doesNotMatch(wake.stderr, /trace line 1\n/);
    const st = await s.state();
    assert.doesNotMatch(JSON.stringify(st), /SECRET-DETAIL|trace line|exited with code/);
    assert.equal(st.questions[0].wakeFailed, true);
    assert.ok(s.log.some((l) => /Wake for q1 failed/.test(l)));
  } finally {
    await s.close();
  }
});

test('failure: a run that exits 0 without writing a reply counts as one', async () => {
  const s = await serve({ mode: 'noreply' });
  try {
    const id = await s.ask('Why?');
    await until(() => s.onDisk(id).wake, 'the failure record');
    assert.equal(s.onDisk(id).wake.reason, 'it finished without writing a reply');
  } finally {
    await s.close();
  }
});

test('several questions: one run at a time, in the order asked', async () => {
  const s = await serve({ mode: 'reply', delay: 150 });
  try {
    const ids = [await s.ask('One?'), await s.ask('Two?'), await s.ask('Three?')];
    const st = await s.state();
    assert.deepEqual(st.questions.map((q) => q.answering), ['waking', 'waking', 'waking'], 'queued ones are waking too');
    await until(async () => (await s.state()).questions.every((q) => q.status === 'answered'), 'all three replies');
    assert.deepEqual(s.runs(), ids.flatMap((id) => [`${id} true`, `${id} end`]), 'never two at once');
  } finally {
    await s.close();
  }
});

test('a heartbeat mid-wake: the run finishes, the queued question is left to the watcher', async () => {
  const s = await serve({ mode: 'reply', delay: 800 });
  try {
    const q1 = await s.ask('One?');
    const q2 = await s.ask('Two?');
    assert.equal((await s.question(q2)).answering, 'waking');
    await s.beat();
    assert.equal((await s.question(q2)).answering, 'watcher');
    await until(async () => (await s.question(q1)).status === 'answered', 'the first reply');
    await sleep(500);
    assert.deepEqual(s.runs(), ['q1 true', 'q1 end']);
    assert.equal(s.onDisk(q2).status, 'open');
    // and no wake starts while the watcher stays
    const q3 = await s.ask('Three?');
    await sleep(300);
    assert.equal((await s.question(q3)).answering, 'watcher');
    assert.deepEqual(s.runs(), ['q1 true', 'q1 end']);
  } finally {
    await s.close();
  }
});

test('heartbeats that stop: presence ends after the window, and the unanswered questions are woken', async () => {
  const s = await serve({ mode: 'reply', presenceMs: 400 });
  try {
    await s.beat();
    const id = await s.ask('Why?');
    assert.equal((await s.question(id)).answering, 'watcher');
    await until(async () => (await s.question(id)).status === 'answered', 'the wake after presence lapsed');
    assert.deepEqual(s.runs(), ['q1 true', 'q1 end']);
  } finally {
    await s.close();
  }
});

// ---- The watch subcommand -------------------------------------------------------------

function startWatch(dir) {
  const child = spawn(process.execPath, [SCRIPT, 'watch', dir], { stdio: ['ignore', 'pipe', 'pipe'] });
  const lines = [];
  let buf = '';
  child.stdout.on('data', (c) => {
    buf += c;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      lines.push(buf.slice(0, i).replace(/\r$/, ''));
      buf = buf.slice(i + 1);
    }
  });
  let stderr = '';
  child.stderr.on('data', (c) => (stderr += c));
  const exited = new Promise((r) => child.on('exit', (code) => r(code)));
  return { child, lines, exited, stderr: () => stderr };
}

test('watch: finds the server by review/server.json, prints open and new questions, counts as a watcher', async () => {
  const s = await serve({ mode: 'reply', serverFile: true });
  let w;
  try {
    const file = path.join(s.dir, 'review', 'server.json');
    const info = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual([info.port, info.token, info.pid], [s.port, s.token, process.pid]);
    await s.beat(); // keeps the first question from being woken before the watch connects
    const q1 = await s.ask('Asked before the watch?');
    w = startWatch(s.dir);
    await until(() => w.lines.length >= 1, 'the open question');
    const first = JSON.parse(w.lines[0].replace(/^QUESTION /, ''));
    assert.deepEqual([first.id, first.on, first.text], [q1, ON, 'Asked before the watch?']);
    const q2 = await s.ask('And after?');
    await until(() => w.lines.length >= 2, 'the new question');
    assert.match(w.lines[1], /^QUESTION \{"id":"q2"/);
    assert.equal((await s.question(q2)).answering, 'watcher');
    assert.ok(w.lines.every((l) => l.startsWith('QUESTION ')), 'nothing else on stdout');
    await sleep(300);
    assert.deepEqual(s.runs(), [], 'no wake while watched');
    // the watch stops: presence ends at once, and the questions asked while it watched are woken
    w.child.kill();
    await w.exited;
    await until(async () => (await s.state()).questions.every((q) => q.status === 'answered'), 'the wakes after the watch went');
    assert.deepEqual(s.runs(), ['q1 true', 'q1 end', 'q2 true', 'q2 end']);
    await s.close();
    assert.equal(existsSync(file), false, 'removed on close');
  } finally {
    w?.child.kill();
    await s.close();
  }
});

test('watch: exits 0 when the server stops, and 1 when there is no server', async () => {
  const s = await serve({ serverFile: true });
  const w = startWatch(s.dir);
  await until(() => /Watching/.test(w.stderr()), 'the watch to connect');
  await s.close();
  assert.equal(await w.exited, 0);
  const none = spawnSync(process.execPath, [SCRIPT, 'watch', copyFixture()], { encoding: 'utf8' });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /no longer running|No review server is running/);
  const dir = copyFixture();
  writeFileSync(path.join(dir, 'review', 'server.json'), JSON.stringify({ port: 1, token: 'x', pid: 2 ** 30 }));
  const stale = spawnSync(process.execPath, [SCRIPT, 'watch', dir], { encoding: 'utf8' });
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /no longer running/);
});

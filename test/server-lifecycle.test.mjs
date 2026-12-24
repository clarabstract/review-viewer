// The server over time, against the stub adapter: answers kept across restarts
// and when their targets go, a damaged answers file, reload and state events
// while the files change, and the server run as a process. Ported from the
// solution planner's review-server tests.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { startServer } from '../src/review-server.mjs';
import { query, subscribe } from './gql.mjs';
import adapter from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'fixture');
const CLI = path.join(HERE, 'stub-cli.mjs');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

function copyFixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-life-'));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  return dir;
}

async function serve(dir = copyFixture(), opts = {}) {
  const out = [];
  const log = [];
  const s = await startServer(dir, { adapter, out: (l) => out.push(l), log: (l) => log.push(l), watchFiles: false, ...opts });
  return { ...s, dir, out, log };
}

const REVIEW = '{ review { version answers { target note on at verdict comment } stale { answers { entry reason } } } }';
const state = async (s) => {
  const r = await query(s, REVIEW);
  assert.equal(r.errors, null, JSON.stringify(r.errors));
  return r.data.review;
};
const answer = (s, input) => query(s, 'mutation($input: AnswerInput!) { answer(input: $input) { target } }', { input });
// the answers as the file holds them: { note|on|at, verdict, comment }, without nulls
const entries = (r) => r.answers.map((a) => Object.fromEntries(['note', 'on', 'at', 'verdict', 'comment'].filter((k) => a[k] != null).map((k) => [k, a[k]])));

// The events subscription until `until` matches one or the time runs out;
// resolves with every event seen, as { event: 'state' | 'reload', data }
// ('reload' is FilesChanged).
function events(s, until, ms = 4000) {
  const sub = subscribe(s, 'subscription { events { __typename ... on StateChanged { review { version answers { note verdict } } } ... on FilesChanged { unreadable } } }');
  events.ready = (async () => { while (!sub.received.length) await new Promise((r) => setTimeout(r, 10)); })();
  const shaped = (v) => {
    const e = v.data?.events;
    return e?.__typename === 'StateChanged' ? { event: 'state', data: { ...e.review, answers: e.review.answers.map((a) => Object.fromEntries(Object.entries(a).filter(([, x]) => x != null))) } }
      : e?.__typename === 'FilesChanged' ? { event: 'reload', data: e } : { event: 'heartbeat', data: e };
  };
  const seen = [];
  return sub
    .next((v) => {
      seen.push(shaped(v));
      return until(seen.at(-1));
    }, ms)
    .then(() => seen)
    .finally(() => sub.close());
}
const connected = async () => {
  await events.ready;
  await new Promise((r) => setTimeout(r, 100));
};

const answersFile = (dir) => path.join(dir, 'review', 'answers.yaml');
const notesFile = (dir) => path.join(dir, 'doc', 'notes.txt');
const yamlOf = (f) => parse(readFileSync(f, 'utf8'));

test('answers: every kind of target round-trips through the file and survives a restart', async () => {
  const dir = copyFixture();
  let s = await serve(dir);
  try {
    const ok = async (input) => {
      const r = await answer(s, input);
      assert.equal(r.errors, null, JSON.stringify(r.errors));
    };
    await ok({ target: 'note:first', verdict: 'overrule', comment: '  Say it plainly.  ' });
    await ok({ target: 'note:second', verdict: 'accept' });
    await ok({ target: 'on:doc', comment: 'Fine.' });
    await ok({ target: 'at:summary', comment: 'Too long.' });
    // the same target again replaces the entry; an empty one removes it
    await ok({ target: 'note:first', verdict: 'accept' });
    await ok({ target: 'at:summary', comment: '' });
    const expected = [{ note: 'first', verdict: 'accept', 'verdict-of': 'ZKTWaG-Fyb0pw-0S' }, { note: 'second', verdict: 'accept', 'verdict-of': 'zoLi0x_A5sYErzZE' }, { on: 'doc', comment: 'Fine.' }];
    assert.deepEqual(yamlOf(answersFile(dir)).answers, expected);
    assert.deepEqual(entries(await state(s)), expected.map(({ 'verdict-of': _, ...said }) => said));
    await s.close();
    s = await serve(dir);
    assert.deepEqual(entries(await state(s)), expected.map(({ 'verdict-of': _, ...said }) => said), 'loaded on start');
  } finally {
    await s.close();
  }
});

test('answers: entries for things that no longer exist are kept and reported', async () => {
  const dir = copyFixture();
  writeFileSync(answersFile(dir), 'answers:\n  - note: gone-note\n    verdict: accept\n  - on: doc\n    verdict: accept\n');
  const s = await serve(dir);
  try {
    const st = await state(s);
    assert.equal(st.stale.answers.length, 2);
    assert.match(st.stale.answers[0].reason, /there is no note "gone-note"/);
    assert.match(st.stale.answers[1].reason, /verdict is not something an answer on a file can hold/);
    assert.ok(s.log.some((l) => /answers\.yaml: kept an entry .*gone-note/.test(l)));
    await answer(s, { target: 'note:first', verdict: 'accept' });
    const kept = yamlOf(answersFile(dir)).answers;
    assert.equal(kept.length, 3);
    assert.deepEqual(kept[0], { note: 'gone-note', verdict: 'accept' });
    // a new valid answer on the same target replaces the misfit
    await answer(s, { target: 'on:doc', comment: 'ok' });
    assert.deepEqual(yamlOf(answersFile(dir)).answers[1], { on: 'doc', comment: 'ok' });
  } finally {
    await s.close();
  }
});

test('answers: a file that is not YAML stops the server from starting rather than being overwritten', async () => {
  const dir = copyFixture();
  writeFileSync(answersFile(dir), 'answers: [unclosed\n');
  await assert.rejects(() => startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false }), /Cannot parse .*answers\.yaml/);
  assert.equal(readFileSync(answersFile(dir), 'utf8'), 'answers: [unclosed\n');
});

test('reload: a change to a watched file sends one reload event, however many saves', async () => {
  const s = await serve(copyFixture(), { watchFiles: true });
  try {
    const f = notesFile(s.dir);
    const got = events(s, (e) => e.event === 'reload');
    await connected();
    writeFileSync(f, readFileSync(f, 'utf8') + 'third: A third note.\n');
    await got;
    assert.match(await (await fetch(s.url)).text(), /data-target="note:third"/, 'drawn fresh, no restart');
    const burst = [];
    const stop = events(s, (e) => { burst.push(e); return false; }, 900).catch(() => {});
    await connected();
    for (let i = 0; i < 5; i++) writeFileSync(f, readFileSync(f, 'utf8') + '\n');
    await stop;
    assert.equal(burst.filter((e) => e.event === 'reload').length, 1);
  } finally {
    await s.close();
  }
});

test('reload: a load error shows an error page that also reloads, and fixing it reloads again', async () => {
  const s = await serve(copyFixture(), { watchFiles: true });
  try {
    const f = notesFile(s.dir);
    const good = readFileSync(f, 'utf8');
    let got = events(s, (e) => e.event === 'reload');
    await connected();
    writeFileSync(f, 'not a note line\n');
    await got;
    const r = await fetch(s.url);
    assert.equal(r.status, 500);
    const page = await r.text();
    assert.match(page, /not (&quot;|")key: text(&quot;|")/);
    assert.match(page, /window\.REVIEW_SERVER = \{"error":true,/);
    assert.equal((await query(s, REVIEW)).errors[0].extensions.code, 'UNAVAILABLE');
    assert.equal((await answer(s, { target: 'note:first', verdict: 'accept' })).errors[0].extensions.code, 'UNAVAILABLE');
    // the stream starts with FilesChanged while the files can't be read; the fix is the one that says they can
    got = events(s, (e) => e.event === 'reload' && e.data.unreadable == null);
    await connected();
    writeFileSync(f, good);
    await got;
    assert.equal((await fetch(s.url)).status, 200);
  } finally {
    await s.close();
  }
});

test('state events: an answer from one browser reaches another; the version moves only with the files', async () => {
  const s = await serve(copyFixture(), { watchFiles: true });
  try {
    const got = events(s, (e) => e.event === 'state' && e.data.answers.length === 1);
    await connected();
    await answer(s, { target: 'note:first', verdict: 'accept' });
    const st = (await got).at(-1).data;
    assert.deepEqual(st.answers, [{ note: 'first', verdict: 'accept' }]);
    assert.match(st.version, /^[\w-]{16}$/);
    assert.equal((await state(s)).version, st.version, 'an answer does not change it');
    const f = notesFile(s.dir);
    const got2 = events(s, (e) => e.event === 'reload');
    await connected();
    writeFileSync(f, readFileSync(f, 'utf8').replace('The second note.', 'The second note, reworded.'));
    await got2;
    assert.notEqual((await state(s)).version, st.version);
  } finally {
    await s.close();
  }
});

function startProcess(dir) {
  const child = spawn(process.execPath, [CLI, dir], { stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '';
  const lines = [];
  const waiters = [];
  child.stdout.on('data', (c) => {
    stdout += c;
    let i;
    while ((i = stdout.indexOf('\n')) >= 0) {
      lines.push(stdout.slice(0, i).replace(/\r$/, ''));
      stdout = stdout.slice(i + 1);
      for (const w of waiters.splice(0)) w();
    }
  });
  child.stderr.resume();
  const line = async (re) => {
    for (let t = 0; t < 100; t++) {
      const l = lines.find((x) => re.test(x));
      if (l) return l;
      await new Promise((r) => { waiters.push(r); setTimeout(r, 100); });
    }
    throw new Error(`no line like ${re}; got ${JSON.stringify(lines)}`);
  };
  const exited = new Promise((r) => child.on('exit', (code) => r(code)));
  return { child, lines, line, exited };
}

test('as a process: prints the URL, then a QUESTION line, and stops when stdin closes', async () => {
  const p = startProcess(copyFixture());
  try {
    const first = await p.line(/^SERVING /);
    assert.equal(p.lines[0], first, 'the URL is the first line');
    const url = new URL(first.slice('SERVING '.length));
    assert.match(url.pathname, /^\/[a-z0-9-]+\/$/, 'the folder by its path');
    const r = await query({ url: url.href }, 'mutation { ask(target: "on:doc", text: "Why?") { id } }');
    assert.equal(r.errors, null);
    const q = await p.line(/^QUESTION /);
    assert.equal(JSON.parse(q.slice(9)).text, 'Why?');
    assert.deepEqual(p.lines.filter((l) => l).map((l) => l.split(' ')[0]), ['SERVING', 'QUESTION'], 'nothing else on stdout');
    p.child.stdin.end();
    assert.equal(await p.exited, 0);
  } finally {
    p.child.kill();
  }
});

test('a review folder that appears after the server started is watched: an answer written into it reaches the page', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-life-'));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true }); // no review/ folder yet
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: true });
  const sub = subscribe(s, 'subscription { events { __typename ... on StateChanged { review { answers { target verdict } questions { id } } } } }');
  try {
    await sub.next((v) => v.data?.events?.__typename === 'StateChanged');
    mkdirSync(path.join(dir, 'review'));
    writeFileSync(path.join(dir, 'review', 'answers.yaml'), 'answers:\n  - note: first\n    verdict: accept\n');
    const pushed = await sub.next((v) => v.data?.events?.review?.answers?.length === 1, 5000);
    assert.deepEqual(pushed.data.events.review.answers, [{ target: 'note:first', verdict: 'accept' }]);
    // and the folder is watched from then on
    writeFileSync(path.join(dir, 'review', 'questions.yaml'), 'questions:\n  - id: q1\n    note: second\n    text: Why?\n    status: open\n');
    await sub.next((v) => v.data?.events?.review?.questions?.length === 1, 5000);
  } finally {
    sub.close();
    await s.close();
  }
});

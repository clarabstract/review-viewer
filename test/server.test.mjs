// The server against the stub adapter (stub-adapter.mjs): a real server on
// port 0 and a temp copy of the fixture, so nothing here knows the planner.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { markRevised, markRevising, reply, startServer } from '../src/review-server.mjs';
import adapter from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'fixture');
const CLI = path.join(HERE, 'stub-cli.mjs');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

function copyFixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-'));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}

async function serve(dir = copyFixture()) {
  const out = [];
  const log = [];
  const s = await startServer(dir, { adapter, out: (l) => out.push(l), log: (l) => log.push(l), watchFiles: false });
  const base = `http://127.0.0.1:${s.port}`;
  const api = async (method, p, body) => {
    const r = await fetch(base + p, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return { ...s, dir, out, log, base, api };
}

const yamlIn = (dir, name) => parse(readFileSync(path.join(dir, 'review', name), 'utf8'));
const quiet = () => {};

test('the page is the adapter\'s, with the viewer\'s scripts before </body>, at the folder\'s path', async () => {
  const s = await serve();
  try {
    assert.equal(s.out[0], `SERVING http://127.0.0.1:${s.port}/${s.name}/`);
    const html = await (await fetch(s.url)).text();
    assert.match(html, /<div data-target="note:first" data-accepts="verdict comment" data-attention="normal">/);
    assert.match(html, /<script>[\s\S]*<\/script>[\s\S]*<\/body>/, 'the client is inlined');
    assert.equal((await fetch(s.base + '/')).status, 200, 'and at / on a server of its own');
    const state = await s.api('GET', '/api/state');
    assert.equal(state.status, 200);
    assert.deepEqual(state.body.notes.map((n) => n.note), ['first', 'second']);
    assert.deepEqual(state.body.walkthrough.map((w) => w.at), ['summary']);
  } finally {
    await s.close();
  }
});

test('answers: what a target accepts is what it can hold; the rest is refused', async () => {
  const s = await serve();
  try {
    assert.equal((await s.api('POST', '/api/answer', { note: 'first', verdict: 'accept' })).status, 200);
    assert.equal((await s.api('POST', '/api/answer', { on: 'doc', comment: 'Tidy.' })).status, 200);
    assert.equal((await s.api('POST', '/api/answer', { at: 'summary', comment: 'Short.' })).status, 200);
    const bad = await s.api('POST', '/api/answer', { on: 'doc', verdict: 'accept' });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /verdict is not something an answer on a file/);
    assert.equal((await s.api('POST', '/api/answer', { note: 'nope', verdict: 'accept' })).status, 400);
    assert.equal((await s.api('POST', '/api/answer', { on: 'elsewhere', comment: 'x' })).status, 400);
    const entries = yamlIn(s.dir, 'answers.yaml').answers;
    assert.deepEqual(entries.map((e) => e.note ?? e.on ?? e.at), ['first', 'doc', 'summary']);
  } finally {
    await s.close();
  }
});

test('questions: one QUESTION line each, answered with reply()', async () => {
  const s = await serve();
  try {
    assert.equal((await s.api('POST', '/api/question', { note: 'second', text: 'Why?' })).status, 200);
    const q = JSON.parse(s.out.at(-1).replace(/^QUESTION /, ''));
    assert.deepEqual(q, { id: 'q1', note: 'second', kind: 'choice', name: 'The second note.', text: 'Why?' });
    reply(s.dir, 'q1', 'Because.', { adapter });
    const saved = yamlIn(s.dir, 'questions.yaml').questions[0];
    assert.equal(saved.status, 'answered');
    assert.equal(saved.reply, 'Because.');
  } finally {
    await s.close();
  }
});

test('a revision in progress: the page keeps the files as they were until revised', async () => {
  const dir = copyFixture();
  assert.equal(markRevising(dir, undefined, { adapter, err: quiet }), 0);
  assert.ok(existsSync(path.join(dir, 'review', 'revising-snapshot', 'doc', 'notes.txt')));
  writeFileSync(path.join(dir, 'doc', 'notes.txt'), 'third: A note added mid-revision.\n');
  const s = await serve(dir);
  try {
    assert.match(await (await fetch(s.url)).text(), /data-target="note:first"/, 'still the old version');
    assert.equal(markRevised(dir, { adapter, err: quiet }), 0);
    assert.match(await (await fetch(s.url)).text(), /data-target="note:third"/);
  } finally {
    await s.close();
  }
});

test('the command line: the folder is named as the adapter says, and a skill\'s own command runs with its flags', () => {
  const dir = copyFixture();
  const usage = spawnSync(process.execPath, [CLI], { encoding: 'utf8' });
  assert.equal(usage.status, 2);
  assert.match(usage.stderr, /node review-server\.mjs watch <notes folder>/);
  assert.match(usage.stderr, /node review-server\.mjs count <notes folder> \[--min n\] \[--loud\]/);
  const count = spawnSync(process.execPath, [CLI, 'count', dir, '--min', '2', '--loud'], { encoding: 'utf8' });
  assert.equal(count.status, 0, count.stderr);
  assert.match(count.stderr, /2 notes!/);
  assert.equal(spawnSync(process.execPath, [CLI, 'count', dir, '--min', '3']).status, 1);
  assert.equal(spawnSync(process.execPath, [CLI, 'serve-me', dir, '--nope']).status, 2, 'an unknown option');
  const revising = spawnSync(process.execPath, [CLI, 'revising', dir], { encoding: 'utf8' });
  assert.equal(revising.status, 0, revising.stderr);
  assert.equal(spawnSync(process.execPath, [CLI, 'revised', dir]).status, 0);
});

test('a folder the adapter can\'t review is refused at start', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-empty-'));
  temps.push(dir);
  await assert.rejects(startServer(dir, { adapter, out: quiet, log: quiet, watchFiles: false }), /has no doc\/ folder/);
});

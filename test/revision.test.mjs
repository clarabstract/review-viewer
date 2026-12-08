// A revision in progress: the server keeps showing the files as they were when
// `revising` ran, until `revised`, or until the mark expires. Ported from the
// solution planner's tests, against the stub adapter.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { markRevised as viewerRevised, markRevising as viewerRevising, outcome as viewerOutcome, reply as viewerReply, startServer } from '../src/review-server.mjs';
import { MARK, SNAPSHOT, endRevision, revisionNote, revisionStatus, startRevision } from '../src/review-revision.mjs';
import { turnMessage } from '../src/warm-claude-code.mjs';
import adapter from './stub-adapter.mjs';

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const markRevised = (dir, opts) => viewerRevised(dir, { adapter, ...opts });
const markRevising = (dir, m, opts) => viewerRevising(dir, m, { adapter, ...opts });

function copyFixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-rev-'));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  return dir;
}

async function serve(dir = copyFixture(), opts = {}) {
  const log = [];
  const s = await startServer(dir, { adapter, out: () => {}, log: (l) => log.push(l), revisionPollMs: 50, ...opts });
  const base = `http://127.0.0.1:${s.port}`;
  const api = async (method, p, body) => {
    const r = await fetch(base + p, {
      method,
      headers: { 'X-Review-Token': s.token, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const page = async () => (await fetch(s.url)).text();
  return { ...s, dir, log, api, page };
}

// Collects server-sent events until `until` matches one.
function events(s, until, ms = 4000) {
  let ready;
  const opened = new Promise((r) => { ready = r; });
  const done = new Promise((resolve, reject) => {
    const seen = [];
    const req = http.get({ host: '127.0.0.1', port: s.port, path: '/api/events', headers: { 'X-Review-Token': s.token } }, (res) => {
      ready();
      let buf = '';
      res.on('data', (c) => {
        buf += c;
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const ev = /^event: (.*)$/m.exec(chunk)?.[1];
          if (!ev) continue;
          const data = /^data: (.*)$/m.exec(chunk)?.[1];
          seen.push({ event: ev, data: data ? JSON.parse(data) : null });
          if (until(seen.at(-1))) {
            clearTimeout(timer);
            req.destroy();
            resolve(seen);
          }
        }
      });
    });
    req.on('error', () => {});
    const timer = setTimeout(() => { req.destroy(); reject(new Error(`timed out; saw ${JSON.stringify(seen.map((e) => e.event))}`)); }, ms);
  });
  return { opened, done };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const notes = (dir) => path.join(dir, 'doc', 'notes.txt');
const edit = (dir, from, to) => writeFileSync(notes(dir), readFileSync(notes(dir), 'utf8').replace(from, to));
const hasNote = (st, key) => st.notes.some((n) => n.note === key);

test('hold: the page and its state stay at the version from before the revision, with the banner', async () => {
  const s = await serve();
  try {
    const before = (await s.api('GET', '/api/state')).body;
    assert.equal(before.revision, null);
    const { opened, done } = events(s, (e) => e.event === 'state' && e.data.revision?.status === 'holding');
    await opened;
    startRevision(s.dir, adapter);
    await done; // the open page learns of it without a reload
    edit(s.dir, 'The second note.', 'A half-edited note.');
    await wait(400);
    const held = (await s.api('GET', '/api/state')).body;
    assert.equal(held.version, before.version);
    assert.equal(held.revision.status, 'holding');
    const html = await s.page();
    assert.match(html, /The second note\./);
    assert.doesNotMatch(html, /half-edited/);
    // the copy holds the adapter's files and nothing private
    assert.deepEqual(readdirSync(path.join(s.dir, 'review', SNAPSHOT)), ['doc']);
    assert.equal(existsSync(path.join(s.dir, 'review', SNAPSHOT, 'review', 'server-token')), false);
  } finally {
    await s.close();
  }
});

test('save during hold: checked against the held version, so a target the files have just lost still takes it', async () => {
  const s = await serve();
  try {
    startRevision(s.dir, adapter);
    edit(s.dir, 'second:', 'second-renamed:');
    await wait(300);
    const a = await s.api('POST', '/api/answer', { note: 'second', verdict: 'overrule', comment: 'keep it' });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.equal((await s.api('POST', '/api/question', { note: 'second', text: 'Still needed?' })).status, 200);
    assert.equal((await s.api('POST', '/api/answer', { note: 'second-renamed', verdict: 'accept' })).status, 400, 'only in the half-edited files');
    assert.deepEqual((await s.api('GET', '/api/state')).body.stale.answers, []);
    // outcomes written meanwhile show up at once
    viewerOutcome(s.dir, { note: 'second' }, 'Kept, as you asked.', { adapter });
    await wait(400);
    const st = (await s.api('GET', '/api/state')).body;
    assert.match(st.answers.find((x) => x.note === 'second').outcomeHtml, /Kept, as you asked/);
  } finally {
    await s.close();
  }
});

test('restart during hold: a new server, and a page loaded then, still show the held version', async () => {
  const dir = copyFixture();
  const s1 = await serve(dir);
  const v0 = (await s1.api('GET', '/api/state')).body.version;
  startRevision(dir, adapter);
  edit(dir, 'The second note.', 'A half-edited note.');
  await s1.close();
  const s2 = await serve(dir);
  try {
    const st = (await s2.api('GET', '/api/state')).body;
    assert.equal(st.version, v0);
    assert.equal(st.revision.status, 'holding');
    assert.doesNotMatch(await s2.page(), /half-edited/);
    assert.ok(s2.log.some((l) => /Revision in progress/.test(l)));
  } finally {
    await s2.close();
  }
});

test('added and removed targets during hold show only once it ends; the end sends the usual reload', async () => {
  const s = await serve();
  try {
    const v0 = (await s.api('GET', '/api/state')).body.version;
    startRevision(s.dir, adapter);
    writeFileSync(notes(s.dir), 'first: The first note, about the shape of things.\nthird: A new note.\n');
    await wait(300);
    const held = (await s.api('GET', '/api/state')).body;
    assert.ok(hasNote(held, 'second'));
    assert.ok(!hasNote(held, 'third'));
    assert.doesNotMatch(await s.page(), /A new note/);

    const { opened, done } = events(s, (e) => e.event === 'reload');
    await opened;
    assert.equal(markRevised(s.dir, { err: () => {} }), 0);
    await done;
    const now = (await s.api('GET', '/api/state')).body;
    assert.notEqual(now.version, v0);
    assert.ok(!hasNote(now, 'second'));
    assert.ok(hasNote(now, 'third'));
    assert.equal(now.revision.status, 'finished');
    assert.deepEqual(now.revision.newChecks, []);
    assert.equal(existsSync(path.join(s.dir, 'review', MARK)), false);
    assert.equal(existsSync(path.join(s.dir, 'review', SNAPSHOT)), false);
  } finally {
    await s.close();
  }
});

test('end with new check results: the state lists only the ones the held version did not have', async () => {
  const dir = copyFixture();
  writeFileSync(notes(dir), 'first: TODO say it plainly.\nsecond: The second note.\n');
  const s = await serve(dir);
  try {
    startRevision(dir, adapter);
    await s.api('GET', '/api/state');
    edit(dir, 'The second note.', 'TODO the second note.');
    endRevision(dir);
    await wait(400);
    const st = (await s.api('GET', '/api/state')).body;
    assert.equal(st.revision.status, 'finished');
    assert.deepEqual(st.revision.newChecks, ['second still says TODO']);
  } finally {
    await s.close();
  }
});

test('broken files at end: the state says why the files can\'t be read, and revised exits 1', async () => {
  const s = await serve();
  try {
    startRevision(s.dir, adapter);
    writeFileSync(notes(s.dir), 'not a note line\n');
    await wait(300);
    assert.equal((await s.api('GET', '/api/state')).status, 200, 'still held');
    const lines = [];
    assert.equal(markRevised(s.dir, { err: (l) => lines.push(l) }), 1);
    assert.ok(lines.some((l) => /can't be read/.test(l)), lines.join('\n'));
    await wait(300);
    const r = await s.api('GET', '/api/state');
    assert.equal(r.status, 503);
    assert.match(r.body.error, /can't be read/);
  } finally {
    await s.close();
  }
});

test('expiry: a forgotten mark stops holding; the page says the revision did not finish cleanly', async () => {
  const s = await serve();
  try {
    startRevision(s.dir, adapter, { minutes: 0.02 }); // 1.2 seconds
    edit(s.dir, 'The second note.', 'A half-edited note.');
    await wait(300);
    assert.equal((await s.api('GET', '/api/state')).body.revision.status, 'holding');
    const { opened, done } = events(s, (e) => e.event === 'reload', 5000);
    await opened;
    await done;
    const st = (await s.api('GET', '/api/state')).body;
    assert.equal(st.revision.status, 'unfinished');
    assert.match(st.revision.reason, /nothing renewed it/);
    assert.match(await s.page(), /half-edited/);
    // revising again after expiry takes a new copy, of the files as they are now
    startRevision(s.dir, adapter);
    await wait(300);
    assert.equal((await s.api('GET', '/api/state')).body.revision.status, 'holding');
    assert.match(await s.page(), /half-edited/);
  } finally {
    await s.close();
  }
});

test('revising again renews the mark and keeps the copy', () => {
  const dir = copyFixture();
  const t0 = new Date(Date.now() - 20 * 60000);
  assert.equal(startRevision(dir, adapter, { now: t0 }).how, 'started');
  edit(dir, 'The second note.', 'A half-edited note.');
  const r = startRevision(dir, adapter);
  assert.equal(r.how, 'renewed');
  assert.equal(r.status.started, t0.toISOString());
  assert.ok(Date.parse(r.status.expires) > Date.now() + 29 * 60000);
  assert.match(readFileSync(path.join(dir, 'review', SNAPSHOT, 'doc', 'notes.txt'), 'utf8'), /The second note\./);
  // a mark 31 minutes old has expired
  endRevision(dir);
  startRevision(dir, adapter, { now: new Date(Date.now() - 31 * 60000) });
  assert.equal(revisionStatus(dir).status, 'unfinished');
  endRevision(dir);
  assert.equal(revisionStatus(dir).status, 'none');
});

test('revising refuses files that can\'t be read, since there is no complete version to hold', () => {
  const dir = copyFixture();
  writeFileSync(notes(dir), 'not a note line\n');
  const lines = [];
  assert.equal(markRevising(dir, undefined, { err: (l) => lines.push(l) }), 1);
  assert.match(lines[0], /^Not marked/);
  assert.equal(revisionStatus(dir).status, 'none');
});

test('answerers are pointed at the held version while it holds', () => {
  const dir = copyFixture();
  assert.equal(revisionNote(dir, adapter), null);
  startRevision(dir, adapter);
  assert.match(revisionNote(dir, adapter), /revising-snapshot/);
  assert.match(turnMessage({ question: '{}', nonce: 'n', first: false, dir, adapter }), /revising-snapshot/);
  // a proposal with a reply is checked against the held version too
  edit(dir, 'second:', 'second-renamed:');
  writeFileSync(path.join(dir, 'review', 'questions.yaml'), 'questions:\n  - id: q1\n    note: second\n    text: Why?\n    asked: 2026-11-28T00:00:00.000Z\n    status: open\n');
  const { question } = viewerReply(dir, 'q1', 'Because.', { adapter, proposal: { verdict: 'accept' } });
  assert.equal(question.proposal.note, 'second');
  assert.equal(parse(readFileSync(path.join(dir, 'review', 'questions.yaml'), 'utf8')).questions[0].status, 'answered');
  endRevision(dir);
  assert.equal(revisionNote(dir, adapter), null);
});

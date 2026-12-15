// A revision in progress: the server keeps showing the files as they were when
// `revising` ran, until `revised`, or until the mark expires. Ported from the
// solution planner's tests, against the stub adapter.
import assert from 'node:assert/strict';
import { treeHtml } from './tree-html.mjs';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { markRevised as viewerRevised, markRevising as viewerRevising, outcome as viewerOutcome, reply as viewerReply, startServer } from '../src/review-server.mjs';
import { MARK, SNAPSHOT, endRevision, revisionNote, revisionStatus, startRevision } from '../src/review-revision.mjs';
import { turnMessage } from '../src/warm-claude-code.mjs';
import { query, subscribe } from './gql.mjs';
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
  const page = async () => (await fetch(s.url)).text();
  return { ...s, dir, log, page };
}

const REVIEW = `{ review {
  version
  revision { status started reason newChecks }
  notes { note }
  answers { target note outcomeTree }
  stale { answers { entry reason } questions { id reason } }
} }`;
const state = async (s) => {
  const r = await query(s, REVIEW);
  assert.equal(r.errors, null, JSON.stringify(r.errors));
  return r.data.review;
};
const answer = (s, input) => query(s, 'mutation($input: AnswerInput!) { answer(input: $input) { target } }', { input });
const ask = (s, target, text) => query(s, 'mutation($target: ID!, $text: String!) { ask(target: $target, text: $text) { id } }', { target, text });

// The events subscription: `opened` once the first event has come; `done`
// resolves with the first event that `until` matches, as { event, data }
// ('state' with the review, 'reload' for FilesChanged).
function events(s, until, ms = 4000) {
  const sub = subscribe(s, 'subscription { events { __typename ... on StateChanged { review { version revision { status reason newChecks } } } ... on FilesChanged { unreadable } } }');
  const opened = (async () => {
    const stop = Date.now() + ms;
    while (!sub.received.length && Date.now() < stop) await new Promise((r) => setTimeout(r, 10));
  })();
  const shaped = (v) => {
    const e = v.data?.events;
    return e?.__typename === 'StateChanged' ? { event: 'state', data: e.review } : { event: 'reload', data: e };
  };
  const done = sub.next((v) => until(shaped(v)), ms).then(shaped).finally(() => sub.close());
  return { opened, done };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const notes = (dir) => path.join(dir, 'doc', 'notes.txt');
const edit = (dir, from, to) => writeFileSync(notes(dir), readFileSync(notes(dir), 'utf8').replace(from, to));
const hasNote = (st, key) => st.notes.some((n) => n.note === key);

test('hold: the page and its state stay at the version from before the revision, with the banner', async () => {
  const s = await serve();
  try {
    const before = await state(s);
    assert.equal(before.revision, null);
    const { opened, done } = events(s, (e) => e.event === 'state' && e.data.revision?.status === 'holding');
    await opened;
    startRevision(s.dir, adapter);
    await done; // the open page learns of it without a reload
    edit(s.dir, 'The second note.', 'A half-edited note.');
    await wait(400);
    const held = await state(s);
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
    const a = await answer(s, { target: 'note:second', verdict: 'overrule', comment: 'keep it' });
    assert.equal(a.errors, null, JSON.stringify(a.errors));
    assert.equal((await ask(s, 'note:second', 'Still needed?')).errors, null);
    assert.equal((await answer(s, { target: 'note:second-renamed', verdict: 'accept' })).errors[0].extensions.code, 'BAD_INPUT', 'only in the half-edited files');
    assert.deepEqual((await state(s)).stale.answers, []);
    // outcomes written meanwhile show up at once
    viewerOutcome(s.dir, { note: 'second' }, 'Kept, as you asked.', { adapter });
    await wait(400);
    const st = await state(s);
    assert.match(treeHtml(st.answers.find((x) => x.target === 'note:second').outcomeTree), /Kept, as you asked/);
  } finally {
    await s.close();
  }
});

test('restart during hold: a new server, and a page loaded then, still show the held version', async () => {
  const dir = copyFixture();
  const s1 = await serve(dir);
  const v0 = (await state(s1)).version;
  startRevision(dir, adapter);
  edit(dir, 'The second note.', 'A half-edited note.');
  await s1.close();
  const s2 = await serve(dir);
  try {
    const st = await state(s2);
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
    const v0 = (await state(s)).version;
    startRevision(s.dir, adapter);
    writeFileSync(notes(s.dir), 'first: The first note, about the shape of things.\nthird: A new note.\n');
    await wait(300);
    const held = await state(s);
    assert.ok(hasNote(held, 'second'));
    assert.ok(!hasNote(held, 'third'));
    assert.doesNotMatch(await s.page(), /A new note/);

    const { opened, done } = events(s, (e) => e.event === 'reload');
    await opened;
    assert.equal(markRevised(s.dir, { err: () => {} }), 0);
    await done;
    const now = await state(s);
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
    await state(s);
    edit(dir, 'The second note.', 'TODO the second note.');
    endRevision(dir);
    await wait(400);
    const st = await state(s);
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
    assert.equal((await query(s, REVIEW)).errors, null, 'still held');
    const lines = [];
    assert.equal(markRevised(s.dir, { err: (l) => lines.push(l) }), 1);
    assert.ok(lines.some((l) => /can't be read/.test(l)), lines.join('\n'));
    await wait(300);
    const r = await query(s, REVIEW);
    assert.equal(r.errors[0].extensions.code, 'UNAVAILABLE');
    assert.match(r.errors[0].message, /can't be read/);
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
    assert.equal((await state(s)).revision.status, 'holding');
    const { opened, done } = events(s, (e) => e.event === 'reload', 5000);
    await opened;
    await done;
    const st = await state(s);
    assert.equal(st.revision.status, 'unfinished');
    assert.match(st.revision.reason, /nothing renewed it/);
    assert.match(await s.page(), /half-edited/);
    // revising again after expiry takes a new copy, of the files as they are now
    startRevision(s.dir, adapter);
    await wait(300);
    assert.equal((await state(s)).revision.status, 'holding');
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

test('after revised, what changed compares the version from before the revision with the files now, whatever git holds', async () => {
  const { resolveSides } = await import('../src/diff-sources.mjs');
  const s = await serve();
  try {
    const sources = async () => (await query(s, '{ changeSources { sources { id } } }')).data.changeSources.sources.map((x) => x.id);
    assert.ok(!(await sources()).includes('revision'));
    const before = readFileSync(notes(s.dir), 'utf8');
    startRevision(s.dir, adapter);
    await wait(200);
    writeFileSync(notes(s.dir), `${before.trimEnd()}\nadded: One new note.\n`);
    const { opened, done } = events(s, (e) => e.event === 'reload');
    await opened;
    assert.equal(markRevised(s.dir, { err: () => {} }), 0);
    await done;
    assert.equal((await sources())[0], 'revision');
    // the two sides: the held copy, from memory now that the copy is gone, and the files
    const r = await query(s, '{ changeSources { sources { id label detail } } }');
    assert.match(r.data.changeSources.sources[0].label, /last revision/);
    await assert.rejects(resolveSides(s.dir, 'revision', adapter.files), /no revision to compare with/);
    const { heldInMemory } = await import('../src/review-revision.mjs');
    const { folderReader } = await import('../src/readers.mjs');
    assert.equal(heldInMemory(s.dir), null);
    const copy = new Map([['doc/notes.txt', before]]);
    const { filesReader } = await import('../src/readers.mjs');
    const sides = await resolveSides(s.dir, 'revision', adapter.files, Object.assign(folderReader(s.dir), { before: { reader: filesReader(copy), label: 'x' } }));
    assert.equal(sides.old.reader.read('doc/notes.txt'), before);
    assert.match(sides.new.reader.read('doc/notes.txt'), /One new note/);
  } finally {
    await s.close();
  }
});

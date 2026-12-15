// What the reviewer has read (the page's "new" badges) is kept by the server for
// the reviewer, not by each browser: the markSeen mutation, review.reviewer.seen, and two
// devices (jsdom windows running the browser bundle's item actions and progress widget
// against a real server) that agree.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { faultyFetch } from './fault-fetch.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';
import { parse } from 'yaml';
import { reply, startServer } from '../src/review-server.mjs';
import { query } from './gql.mjs';
import adapter from './stub-doc-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

function copyFixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-seen-'));
  temps.push(dir);
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  return dir;
}
async function serve(dir = copyFixture(), opts = {}) {
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: true, ...opts });
  return { ...s, dir };
}
const REVIEW = '{ review { solution reviewer { id name seen { id value } } questions { id replied } } }';
const review = async (s) => (await query(s, REVIEW)).data.review;
// the reviewer's marks as an id -> value map
const seenOf = (r) => Object.fromEntries(r.reviewer.seen.map((m) => [m.id, m.value]));
const toMarks = (o) => Object.entries(o).map(([id, value]) => ({ id, value }));
const MARK = 'mutation($marks: [SeenMarkInput!]!) { markSeen(marks: $marks) { id name seen { id value } } }';
const markSeen = (s, o) => query(s, MARK, { marks: toMarks(o) });
const ask = (s, target, text) => query(s, 'mutation($target: ID!, $text: String!) { ask(target: $target, text: $text) { id } }', { target, text });
const seenFile = (dir) => parse(readFileSync(path.join(dir, 'review', 'seen.yaml'), 'utf8')).seen;
// a reviewer: the reviewers folder and name the server is started with
function reviewers(...names) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-reviewers-'));
  temps.push(root);
  for (const n of names) mkdirSync(path.join(root, n), { recursive: true });
  return root;
}
const withReviewer = (name) => ({ reviewersRoot: reviewers(name), reviewer: name, reviewerEnv: { REVIEW_VIEWER_SETTINGS: path.join(os.tmpdir(), 'nope-settings.json') } });

test('marks are kept per reviewer in review/seen.yaml, and the state carries them', async () => {
  const s = await serve(copyFixture(), withReviewer('clara'));
  try {
    assert.deepEqual(seenOf(await review(s)), {});
    const r = await markSeen(s, { q1: '2026-12-11T01:00:00.000Z', 'o:on:doc': 'yes' });
    assert.equal(r.errors, null);
    assert.deepEqual(r.data.markSeen, { id: 'clara', name: 'clara', seen: toMarks({ q1: '2026-12-11T01:00:00.000Z', 'o:on:doc': 'yes' }) });
    // marks add up; the latest for an id wins
    await markSeen(s, { q2: 'yes', q1: '2026-12-11T02:00:00.000Z' });
    const state = await review(s);
    assert.equal(state.reviewer.name, 'clara');
    assert.deepEqual(seenOf(state), { q1: '2026-12-11T02:00:00.000Z', 'o:on:doc': 'yes', q2: 'yes' });
    assert.deepEqual(seenFile(s.dir), { clara: seenOf(state) });
  } finally {
    await s.close();
  }
});

test('another reviewer has their own marks, and marks survive a restart', async () => {
  const dir = copyFixture();
  let s = await serve(dir, withReviewer('clara'));
  await markSeen(s, { q1: 'yes' });
  await s.close();
  s = await serve(dir, withReviewer('rook'));
  try {
    assert.deepEqual(seenOf(await review(s)), {}, 'rook has read nothing');
    await markSeen(s, { q9: 'yes' });
  } finally {
    await s.close();
  }
  s = await serve(dir, withReviewer('clara'));
  try {
    assert.deepEqual(seenOf(await review(s)), { q1: 'yes' });
    assert.deepEqual(seenFile(dir), { clara: { q1: 'yes' }, rook: { q9: 'yes' } });
  } finally {
    await s.close();
  }
});

test('with no reviewer chosen the marks still keep, under one shared name', async () => {
  const s = await serve(copyFixture(), { reviewerEnv: { REVIEW_VIEWER_SETTINGS: path.join(os.tmpdir(), 'nope-settings.json') } });
  try {
    await markSeen(s, { q1: 'yes' });
    const state = await review(s);
    assert.equal(state.reviewer.name, null);
    assert.deepEqual(seenOf(state), { q1: 'yes' });
  } finally {
    await s.close();
  }
});

test('a bad mark is refused and nothing is written', async () => {
  const s = await serve();
  try {
    // the schema refuses a value that is not a string or an id that is missing; the command refuses the rest
    for (const marks of [[{ id: 'q1', value: '' }], [{ id: 'bad key!', value: 'yes' }], [{ id: '', value: 'yes' }]]) {
      const r = await markSeen(s, Object.fromEntries(marks.map((m) => [m.id, m.value])));
      assert.equal(r.errors[0].extensions.code, 'BAD_INPUT', JSON.stringify(marks));
    }
    for (const doc of ['mutation { markSeen(marks: [{ id: "q1", value: 5 }]) { id } }', 'mutation { markSeen(marks: [{ id: "q1" }]) { id } }', 'mutation { markSeen { id } }']) {
      const r = await query(s, doc);
      assert.ok(r.errors, doc);
      assert.equal(r.data, null);
    }
    assert.equal(existsSync(path.join(s.dir, 'review', 'seen.yaml')), false);
  } finally {
    await s.close();
  }
});

test('a file that is not read is never overwritten', async () => {
  const dir = copyFixture();
  writeFileSync(path.join(dir, 'review', 'seen.yaml'), 'seen: [1, 2\n');
  const logs = [];
  const s = await serve(dir, { log: (l) => logs.push(l) });
  try {
    const r = await markSeen(s, { q1: 'yes' });
    assert.equal(r.errors[0].extensions.code, 'BAD_INPUT');
    assert.match(r.errors[0].message, /Cannot parse/);
    assert.equal(readFileSync(path.join(dir, 'review', 'seen.yaml'), 'utf8'), 'seen: [1, 2\n');
  } finally {
    await s.close();
  }
});

// ---- Two devices -----------------------------------------------------------

const windows = [];
after(() => { for (const w of windows) w.close(); });

// A browser running the page the server serves, at its URL, with its real
// bundle (the item actions and the progress widget) and its requests going
// to the server through a fault injector (fault-fetch.mjs).
function device(s, { local = {} } = {}) {
  const f = faultyFetch();
  let busy = 0; // saves not yet answered
  const fetch = async (url, opts = {}) => {
    if ((opts.method || 'GET') !== 'POST' || /event-stream/.test(new Headers(opts.headers || {}).get('accept') || '')) return f.fetch(url, opts);
    busy++;
    try {
      return await f.fetch(url, opts);
    } finally {
      busy--;
    }
  };
  const doc = () => window.document;
  let window;
  const ready = (async () => {
    const html = await (await globalThis.fetch(s.url)).text();
    ({ w: window } = loadPage(html, {
      url: s.url,
      fetch,
      before(w) {
        for (const [k, v] of Object.entries(local)) w.localStorage.setItem(k, JSON.stringify(v));
      },
    }));
    windows.push(window);
    await waitFor(() => doc().querySelector('.pw') && !doc().querySelector('.pw').hidden && doc().querySelector('.ia-acts'), { message: 'the page never drew its review' });
  })();
  const d = {
    get window() { return window; },
    f,
    setOffline: (v) => { f.offline = v; },
    // the page as the server's pushes leave it: `until` is what it shows then
    async sync(until) {
      await ready;
      if (until) await waitFor(until, { timeout: 5000, message: 'the state never showed' });
      else await settle(40);
    },
    pillNew: () => { const n = doc().querySelector('.pw-new'); return n && !n.hidden ? n.textContent : ''; },
    mark: () => doc().querySelector('[data-target="on:doc"] .ia-mark'),
    menuItem: () => doc().querySelector('.pw-allread'),
    more: () => doc().querySelector('.pw-more'),
    // every save answered, and the page has drawn what came back
    flush: async () => {
      await settle(0);
      await waitFor(() => busy === 0, { timeout: 5000, message: 'a save was never answered' });
      await settle(20);
    },
  };
  return d;
}

// a question on the notes file, answered, so its reply is new to whoever has not read it
async function answered(s) {
  const q = (await ask(s, 'on:doc', 'Why?')).data.ask;
  reply(s.dir, q.id, 'Because.', { adapter });
  await new Promise((r) => setTimeout(r, 500)); // the server's file watcher picks the reply up
  return q.id;
}

test('a reply is new on both devices; opening it on one clears it on the other', async () => {
  const s = await serve(copyFixture(), withReviewer('clara'));
  try {
    const id = await answered(s);
    const pc = device(s);
    const phone = device(s);
    await pc.sync(() => pc.pillNew() === '1 new');
    await phone.sync(() => phone.pillNew() === '1 new');
    assert.equal(pc.pillNew(), '1 new');
    assert.equal(phone.pillNew(), '1 new');
    // the PC opens the thread
    pc.mark().click();
    await pc.flush();
    assert.deepEqual(seenFile(s.dir).clara[id] !== undefined, true, 'the server holds the mark');
    assert.equal(pc.pillNew(), '');
    // the phone hears of it with the next state
    await phone.sync(() => phone.pillNew() === '');
    assert.equal(phone.pillNew(), '', 'cleared on the phone too');
    assert.equal(phone.mark().classList.contains('ia-new'), false);
  } finally {
    await s.close();
  }
});

test('"Mark all as read" is under the menu, shows how many, and clears every device', async () => {
  const s = await serve(copyFixture(), withReviewer('clara'));
  try {
    await answered(s);
    const pc = device(s);
    const phone = device(s);
    await pc.sync(() => !pc.more().hidden);
    await phone.sync(() => phone.pillNew() === '1 new');
    assert.equal(pc.more().hidden, false);
    assert.equal(pc.window.document.querySelector('.pw-menu').hidden, true, 'the menu starts closed');
    pc.more().click();
    assert.equal(pc.window.document.querySelector('.pw-menu').hidden, false);
    assert.equal(pc.more().getAttribute('aria-expanded'), 'true');
    assert.equal(pc.menuItem().textContent, 'Mark all as read (1)');
    pc.menuItem().click();
    await pc.flush();
    assert.equal(pc.window.document.querySelector('.pw-menu').hidden, true, 'the menu closes');
    assert.equal(pc.more().hidden, true, 'nothing to clear now');
    await phone.sync(() => phone.pillNew() === '' && phone.more().hidden);
    assert.equal(phone.pillNew(), '');
    assert.equal(phone.more().hidden, true);
  } finally {
    await s.close();
  }
});

test('"Mark all as read" also clears the "new" an open thread panel holds on to', async () => {
  const s = await serve(copyFixture(), withReviewer('clara'));
  try {
    await answered(s);
    const q2 = (await ask(s, 'at:summary', 'And this?')).data.ask;
    reply(s.dir, q2.id, 'That too.', { adapter });
    await new Promise((r) => setTimeout(r, 500));
    const pc = device(s);
    await pc.sync(() => pc.pillNew() === '2 new');
    // open the file's thread: its reply is read, but shows as new while the panel shows it
    pc.mark().click();
    await pc.flush();
    const panel = () => pc.window.document.querySelector('.ia-panel');
    await waitFor(() => !panel().hidden && panel().querySelector('.th-new'), { message: 'the panel never showed the reply as new' });
    assert.equal(pc.pillNew(), '1 new', 'the summary reply is still unread');
    pc.more().click();
    pc.menuItem().click();
    await pc.flush();
    await waitFor(() => !panel().querySelector('.th-new'), { message: 'the open panel still shows "new"' });
    assert.equal(panel().hidden, false, 'the panel stays open');
    assert.equal(pc.pillNew(), '');
  } finally {
    await s.close();
  }
});

test('marks made while the server cannot be reached wait, and go when it can', async () => {
  const s = await serve(copyFixture(), withReviewer('clara'));
  try {
    const id = await answered(s);
    const pc = device(s);
    await pc.sync();
    await pc.sync(() => pc.pillNew() === '1 new');
    pc.setOffline(true);
    pc.mark().click();
    await waitFor(() => pc.f.count('POST', new URL('graphql', s.url).pathname, 'MarkSeen'), { message: 'the mark was never tried' });
    await pc.sync(() => pc.pillNew() === '');
    assert.equal(pc.pillNew(), '', 'read here at once');
    assert.equal(existsSync(path.join(s.dir, 'review', 'seen.yaml')), false, 'not on the server yet');
    pc.setOffline(false);
    // the client tries it again
    await waitFor(() => existsSync(path.join(s.dir, 'review', 'seen.yaml')) && seenFile(s.dir).clara?.[id], { timeout: 8000, message: 'the mark never reached the server' });
    assert.ok(seenFile(s.dir).clara[id]);
  } finally {
    await s.close();
  }
});

test('what this browser kept before is handed to the server once, then dropped', async () => {
  const s = await serve(copyFixture(), withReviewer('clara'));
  try {
    const id = await answered(s);
    const state = await review(s);
    const replied = state.questions.find((q) => q.id === id).replied;
    const key = `review-ia-seen:${state.solution}`;
    const phone = device(s, { local: { [key]: { [id]: replied, 'o:on:gone': 'yes' } } });
    await phone.sync();
    await phone.flush();
    assert.equal(phone.pillNew(), '', 'it was read on this phone already');
    assert.deepEqual(seenFile(s.dir).clara, { [id]: replied, 'o:on:gone': 'yes' });
    assert.equal(phone.window.localStorage.getItem(key), null, 'the local record is gone');
    // a second browser with no record of its own sees the same
    const pc = device(s);
    await pc.sync();
    assert.equal(pc.pillNew(), '');
  } finally {
    await s.close();
  }
});

test('an old local mark does not override what the server already has', async () => {
  const s = await serve(copyFixture(), withReviewer('clara'));
  try {
    const id = await answered(s);
    const state = await review(s);
    const key = `review-ia-seen:${state.solution}`;
    await markSeen(s, { [id]: 'newer' });
    const pc = device(s, { local: { [key]: { [id]: 'older' } } });
    await pc.sync();
    await pc.flush();
    assert.equal(seenFile(s.dir).clara[id], 'newer');
    assert.equal(pc.window.localStorage.getItem(key), null);
  } finally {
    await s.close();
  }
});

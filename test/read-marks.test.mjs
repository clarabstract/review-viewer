// What the reviewer has read (the page's "new" badges) is kept by the server for
// the reviewer, not by each browser: POST /api/seen, state.seen, and two
// devices (jsdom windows running the browser bundle's item actions and progress widget
// against a real server) that agree.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { clientBundleTag } from '../src/client-tag.mjs';
import { standInGraphql } from './stand-in-graphql.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';
import { parse } from 'yaml';
import { reply, startServer } from '../src/review-server.mjs';
import adapter from './stub-adapter.mjs';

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
  const base = `http://127.0.0.1:${s.port}`;
  const api = async (method, p, body) => {
    const r = await fetch(base + p, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return { ...s, dir, base, api };
}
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
    assert.deepEqual((await s.api('GET', '/api/state')).body.seen, {});
    const r = await s.api('POST', '/api/seen', { marks: { q1: '2026-12-11T01:00:00.000Z', 'o:on:doc': 'yes' } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.seen, { q1: '2026-12-11T01:00:00.000Z', 'o:on:doc': 'yes' });
    // marks add up; the latest for an id wins
    await s.api('POST', '/api/seen', { marks: { q2: 'yes', q1: '2026-12-11T02:00:00.000Z' } });
    const state = (await s.api('GET', '/api/state')).body;
    assert.equal(state.reviewer, 'clara');
    assert.deepEqual(state.seen, { q1: '2026-12-11T02:00:00.000Z', 'o:on:doc': 'yes', q2: 'yes' });
    assert.deepEqual(seenFile(s.dir), { clara: state.seen });
  } finally {
    await s.close();
  }
});

test('another reviewer has their own marks, and marks survive a restart', async () => {
  const dir = copyFixture();
  let s = await serve(dir, withReviewer('clara'));
  await s.api('POST', '/api/seen', { marks: { q1: 'yes' } });
  await s.close();
  s = await serve(dir, withReviewer('rook'));
  try {
    assert.deepEqual((await s.api('GET', '/api/state')).body.seen, {}, 'rook has read nothing');
    await s.api('POST', '/api/seen', { marks: { q9: 'yes' } });
  } finally {
    await s.close();
  }
  s = await serve(dir, withReviewer('clara'));
  try {
    assert.deepEqual((await s.api('GET', '/api/state')).body.seen, { q1: 'yes' });
    assert.deepEqual(seenFile(dir), { clara: { q1: 'yes' }, rook: { q9: 'yes' } });
  } finally {
    await s.close();
  }
});

test('with no reviewer chosen the marks still keep, under one shared name', async () => {
  const s = await serve(copyFixture(), { reviewerEnv: { REVIEW_VIEWER_SETTINGS: path.join(os.tmpdir(), 'nope-settings.json') } });
  try {
    await s.api('POST', '/api/seen', { marks: { q1: 'yes' } });
    const state = (await s.api('GET', '/api/state')).body;
    assert.equal(state.reviewer, null);
    assert.deepEqual(state.seen, { q1: 'yes' });
  } finally {
    await s.close();
  }
});

test('a bad mark is refused and nothing is written; a request that is not JSON is refused', async () => {
  const s = await serve();
  try {
    for (const body of [{}, { marks: [] }, { marks: { q1: 5 } }, { marks: { q1: '' } }, { marks: { 'bad key!': 'yes' } }, { marks: { q1: 'yes' }, extra: 1 }, [1]]) {
      const r = await s.api('POST', '/api/seen', body);
      assert.equal(r.status, 400, JSON.stringify(body));
    }
    assert.equal(existsSync(path.join(s.dir, 'review', 'seen.yaml')), false);
    const bare = await fetch(s.base + '/api/seen', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ marks: { q1: 'yes' } }) });
    assert.equal(bare.status, 415);
    assert.equal((await s.api('GET', '/api/seen')).status, 405);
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
    const r = await s.api('POST', '/api/seen', { marks: { q1: 'yes' } });
    assert.equal(r.status, 400);
    assert.match(r.body.error, /Cannot parse/);
    assert.equal(readFileSync(path.join(dir, 'review', 'seen.yaml'), 'utf8'), 'seen: [1, 2\n');
  } finally {
    await s.close();
  }
});

// ---- Two devices -----------------------------------------------------------

const BODY = '<div data-target="on:doc" data-accepts="comment"><p data-target-head>The notes file</p></div>';
const windows = [];
after(() => { for (const w of windows) w.close(); });

// A browser running the page's real bundle (the item actions and the progress
// widget) against the server s; the event
// stream is the test's, which sends the state when told to
function device(s, { local = {}, body = BODY } = {}) {
  const calls = [];
  let offline = false;
  let latest = null; // the state the stand-in's event stream sends: the server's, when first asked and at each sync
  const gql = standInGraphql(() => latest);
  let ready = false; // the bundle puts the reader's place back once the first state is drawn
  let busy = 0; // saves not yet answered
  const fetch = async (url, opts = {}) => {
    const p = new URL(url, 'http://127.0.0.1/').pathname;
    const method = opts.method || 'GET';
    if (method === 'POST') {
      busy++;
      try {
        return await answer(p, method, opts);
      } finally {
        busy--;
      }
    }
    return answer(p, method, opts);
  };
  const answer = async (p, method, opts) => {
    if (p === '/graphql') {
      if (!latest) latest = (await s.api('GET', '/api/state')).body;
      return gql.answer(opts);
    }
    const body = opts.body === undefined ? undefined : JSON.parse(opts.body);
    if (method !== 'GET') {
      calls.push([method, p, body]);
      if (offline) throw new TypeError('Failed to fetch');
    }
    const r = await s.api(method, p, body);
    return { ok: r.status < 300, status: r.status, json: async () => r.body };
  };
  const cfg = JSON.stringify({ error: false, words: { agent: 'planner', work: 'notes' } });
  const html = `<!doctype html><body>${body}<script>window.REVIEW_SERVER = ${cfg};</script>${clientBundleTag()}</body>`;
  const { w: window } = loadPage(html, {
    url: 'http://127.0.0.1/',
    fetch,
    before(w) {
      for (const [k, v] of Object.entries(local)) w.localStorage.setItem(k, JSON.stringify(v));
      w.reviewPage = { savePlace() {}, restoreScroll() { ready = true; }, jumpTo() {} };
    },
  });
  windows.push(window);
  const d = {
    window, calls,
    setOffline: (v) => { offline = v; },
    // the server pushes its state, as it does when something changes
    // `until`: what the page shows once it has the state; without it, a short wait
    async sync(until) {
      await waitFor(() => ready, { message: 'the first state was never drawn' });
      latest = (await s.api('GET', '/api/state')).body;
      gql.push();
      if (until) await waitFor(until, { message: 'the state never showed' });
      else await settle(40);
    },
    fresh: () => window.document.querySelector('.pw-new'),
    pillNew: () => { const n = window.document.querySelector('.pw-new'); return n && !n.hidden ? n.textContent : ''; },
    mark: () => window.document.querySelector('.ia-mark'),
    menuItem: () => window.document.querySelector('.pw-allread'),
    more: () => window.document.querySelector('.pw-more'),
    // every save answered, and the page has drawn what came back
    flush: async () => {
      await settle(0);
      await waitFor(() => busy === 0, { message: 'a save was never answered' });
      await settle(0);
    },
  };
  return d;
}

// a question on the notes file, answered, so its reply is new to whoever has not read it
async function answered(s) {
  const q = (await s.api('POST', '/api/question', { on: 'doc', text: 'Why?' })).body.question;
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
    pc.window.document.querySelector('.ia-mark').click();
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
    const q2 = (await s.api('POST', '/api/question', { at: 'summary', text: 'And this?' })).body.question;
    reply(s.dir, q2.id, 'That too.', { adapter });
    await new Promise((r) => setTimeout(r, 500));
    const pc = device(s, { body: `${BODY}<div data-target="at:summary" data-accepts="comment"><p data-target-head>Summary</p></div>` });
    await pc.sync(() => pc.pillNew() === '2 new');
    // open the file's thread: its reply is read, but shows as new while the panel shows it
    pc.window.document.querySelector('[data-target="on:doc"] .ia-mark').click();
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
    pc.setOffline(true);
    pc.window.document.querySelector('.ia-mark').click();
    await pc.flush();
    assert.equal(pc.pillNew(), '', 'read here at once');
    assert.equal(existsSync(path.join(s.dir, 'review', 'seen.yaml')), false, 'not on the server yet');
    pc.setOffline(false);
    await pc.sync(); // the next state tries again
    await pc.flush();
    assert.ok(seenFile(s.dir).clara[id]);
  } finally {
    await s.close();
  }
});

test('what this browser kept before is handed to the server once, then dropped', async () => {
  const s = await serve(copyFixture(), withReviewer('clara'));
  try {
    const id = await answered(s);
    const state = (await s.api('GET', '/api/state')).body;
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
    const state = (await s.api('GET', '/api/state')).body;
    const key = `review-ia-seen:${state.solution}`;
    await s.api('POST', '/api/seen', { marks: { [id]: 'newer' } });
    const pc = device(s, { local: { [key]: { [id]: 'older' } } });
    await pc.sync();
    await pc.flush();
    assert.equal(seenFile(s.dir).clara[id], 'newer');
    assert.equal(pc.window.localStorage.getItem(key), null);
  } finally {
    await s.close();
  }
});

// The store behind a served page (src/live/store.mjs), running in the page:
// the stub adapter's page, served once for its markup and first state, then
// loaded in jsdom against a stand-in server whose event stream is a
// ReadableStream the test writes to, drops or refuses.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startServer } from '../src/review-server.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';
import adapter from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const temps = [];
const windows = []; // closed at the end, which stops their timers and streams
after(() => {
  for (const w of windows) w.close();
  for (const d of temps) rmSync(d, { recursive: true, force: true });
});

let served; // { html, state }
before(async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-live-'));
  temps.push(dir);
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false });
  try {
    const html = await (await fetch(s.url)).text();
    const state = await (await fetch(new URL('/api/state', s.url), { headers: {} })).json();
    served = { html, state };
  } finally {
    await s.close();
  }
});

const enc = new TextEncoder();
// the page as the shared server serves it, at its folder's path
const PAGE = 'http://127.0.0.1:1/plan/';
const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });

// A stand-in server: `state` is what /api/state answers; `refuse` the status
// /api/events answers instead of a stream; `offline` makes saves fail at the
// network. Every request is in `calls`; the streams opened are in `streams`.
function stage() {
  const server = { state: structuredClone(served.state), refuse: 0, offline: false, sources: [], calls: [], streams: [] };
  server.fetch = async (url, opts = {}) => {
    const full = new URL(url, PAGE).pathname;
    const method = opts.method || 'GET';
    // every request goes under the page's own path, and carries no token
    assert.ok(full.startsWith('/plan/'), `${method} ${full} is under the page's path`);
    assert.equal(opts.headers?.['X-Review-Token'], undefined, `${method} ${full} carries no token`);
    const p = full.slice('/plan'.length);
    server.calls.push([method, p]);
    if (p === '/api/events') {
      if (server.refuse) return reply(server.refuse, {});
      let ctl;
      const body = new ReadableStream({ start(c) { ctl = c; } });
      server.streams.push({
        send: (event, data) => ctl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)),
        drop: () => ctl.error(new Error('gone')),
      });
      return { ok: true, status: 200, body };
    }
    if (p === '/api/state') return reply(200, structuredClone(server.state));
    if (p === '/api/changes/sources') return reply(200, { sources: server.sources });
    if (method === 'POST') {
      if (server.offline) throw new TypeError('Failed to fetch');
      return reply(200, { ok: true });
    }
    return reply(404, { error: 'Not found' });
  };
  return server;
}

// jsdom lays nothing out: here each bar is 30px high, anything else 0
function heights(w) {
  Object.defineProperty(w.HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return /\brv-(conn|update)\b/.test(this.className) ? 30 : 0; } });
}

async function open(server = stage()) {
  const page = loadPage(served.html, { url: PAGE, fetch: server.fetch, before: heights });
  windows.push(page.w);
  await waitFor(() => server.streams.length && page.d.querySelector('[data-rv="note:first"]'), { message: 'the page never connected and drew its controls' });
  const { d } = page;
  return {
    ...page,
    server,
    stream: () => server.streams.at(-1),
    banner: () => { const b = d.querySelector('.rv-conn'); return b && !b.hidden ? b : null; },
    notice: () => { const n = d.querySelector('.rv-update'); return n && !n.hidden ? n : null; },
    count: (method, p) => server.calls.filter(([m, x]) => m === method && x === p).length,
    navigations: () => page.errors.filter((e) => /navigation/i.test(String(e.message))).length,
  };
}

test('the page connects under its own path with no token, fetches the state once, and draws the controls from it', async () => {
  const p = await open();
  assert.equal(p.count('GET', '/api/events'), 1);
  assert.equal(p.count('GET', '/api/state'), 1);
  assert.equal(p.banner(), null);
  assert.ok(p.d.querySelector('[data-rv="note:first"]'), 'the note has its controls');
  assert.deepEqual(p.errors.filter((e) => !/navigation|getComputedStyle/i.test(String(e.message))), []);
});

test('a dropped stream shows the banner; back online it reconnects, fetches the state again and the banner goes', async () => {
  const p = await open();
  p.stream().drop();
  await waitFor(() => p.banner(), { message: 'the banner never showed' });
  assert.match(p.banner().textContent, /^Lost contact with the review server\. Nothing you enter is being saved\. Reconnecting…/);
  assert.equal(p.banner().getAttribute('role'), 'status');
  assert.ok(p.d.querySelector('[data-rv="note:first"] [data-verdict]').disabled, 'senders are off while offline');
  p.w.dispatchEvent(new p.w.Event('online'));
  await waitFor(() => p.count('GET', '/api/state') === 2 && !p.banner(), { message: 'it never reconnected' });
  assert.equal(p.count('GET', '/api/events'), 2);
  assert.equal(p.count('GET', '/api/state'), 2, 'never assumes it missed nothing');
  // "Reconnected" lasts until the next request that succeeds, here the state fetched again
  assert.equal(p.banner(), null);
  assert.equal(p.d.querySelector('[data-rv="note:first"] [data-verdict]').disabled, false);
});

test('a refused link (403) is final: an alert, and no more tries', async () => {
  const p = await open();
  p.server.refuse = 403;
  p.stream().drop();
  await waitFor(() => p.banner()?.getAttribute('role') === 'alert', { timeout: 5000, message: 'the refusal was never said' }); // the first retry, a second later, is refused
  assert.equal(p.banner().getAttribute('role'), 'alert');
  assert.equal(p.banner().textContent, 'This link no longer works: the review server now uses a new one. Ask the planner for it.');
  const tries = p.count('GET', '/api/events');
  p.w.dispatchEvent(new p.w.Event('online'));
  p.w.dispatchEvent(new p.w.Event('focus'));
  await settle(1200);
  assert.equal(p.count('GET', '/api/events'), tries, 'retrying is pointless');
});

test('a new version shows the notice and never reloads by itself; only its Reload button does', async () => {
  const p = await open();
  p.stream().send('state', { ...p.server.state, version: 'v-next' });
  await waitFor(() => p.notice(), { message: 'the notice never showed' });
  assert.equal(p.notice().querySelector('.rv-update-msg').textContent, 'The plan has changed.');
  assert.equal(p.navigations(), 0);
  // new code alone says so in its own words; the plan's wording wins when both
  const q = await open();
  q.stream().send('state', { ...q.server.state, build: 'other-build' });
  await waitFor(() => q.notice(), { message: 'the notice never showed' });
  assert.equal(q.notice().querySelector('.rv-update-msg').textContent, 'The page has been updated. What you have typed is kept when you reload.');
  [...p.notice().querySelectorAll('button')].find((b) => b.textContent === 'Reload').click();
  assert.equal(p.navigations(), 1, 'the button reloads');
});

test('a reload event asks for the state, and a version the server cannot read says why', async () => {
  const p = await open();
  p.stream().send('reload', {});
  await waitFor(() => p.count('GET', '/api/state') === 2, { message: 'the state was never asked for' });
  assert.equal(p.count('GET', '/api/state'), 2);
  assert.equal(p.notice(), null, 'the same version: nothing to say');
  const realFetch = p.server.fetch;
  p.w.fetch = async (url, opts) => (new URL(url, 'http://x/').pathname === '/plan/api/state' ? reply(503, { error: 'notes.txt: line 2 is wrong\nmore' }) : realFetch(url, opts));
  p.stream().send('reload', {});
  await waitFor(() => p.notice(), { message: 'the notice never showed' });
  assert.equal(p.notice().querySelector('.rv-update-msg').textContent, "The plan has changed. The new version can't be shown. notes.txt: line 2 is wrong");
  assert.equal(p.navigations(), 0);
});

test('a save that fails keeps what was typed, in the box and in the tab\'s drafts, and offers Retry', async () => {
  const p = await open();
  const acts = [...p.d.querySelectorAll('.ia-acts')].find((a) => a.getAttribute('data-target') === 'note:first');
  acts.querySelector('[data-ia="comment"]').click();
  const box = p.d.querySelector('.ia-panel .ia-text');
  Object.getOwnPropertyDescriptor(p.w.HTMLTextAreaElement.prototype, 'value').set.call(box, 'my long comment');
  box.dispatchEvent(new p.w.Event('input', { bubbles: true }));
  assert.equal(p.w.sessionStorage.getItem('review-draft:/plan/|ia:note:first|comment'), 'my long comment', 'kept per tab under the key open tabs use');
  p.server.offline = true;
  p.d.querySelector('.ia-panel .ia-submit').click();
  await waitFor(() => p.d.querySelector('.ia-panel .ia-status').textContent.startsWith('Not saved'), { message: 'the failure was never said' });
  assert.equal(p.d.querySelector('.ia-panel .ia-status').textContent, "Not saved: Can't reach the review server. What you typed is kept.");
  assert.equal(box.value, 'my long comment');
  assert.equal(p.w.sessionStorage.getItem('review-draft:/plan/|ia:note:first|comment'), 'my long comment');
  assert.match(p.banner().textContent, /^Lost contact/, 'a network failure is a connection problem');
});

test('a verdict that fails goes back to what is saved, and says so on the note with Retry', async () => {
  const p = await open();
  const accept = () => p.d.querySelector('[data-rv="note:first"] [data-verdict="accept"]');
  p.server.offline = true;
  accept().click();
  await waitFor(() => p.d.querySelector('[data-rv="note:first"] > .rv-fail'), { message: 'the failure was never said' });
  assert.equal(accept().getAttribute('aria-pressed'), 'false', 'not taken');
  const fail = p.d.querySelector('[data-rv="note:first"] > .rv-fail');
  assert.equal(fail.getAttribute('role'), 'alert');
  assert.equal(fail.querySelector('span').textContent, "Not saved: Can't reach the review server. What you entered is kept. ");
  assert.equal(fail.querySelector('button').textContent, 'Retry');
  assert.equal(accept().disabled, true, 'off while the server is out of reach');
  assert.equal(fail.querySelector('button').disabled, false, 'but Retry is not');
  p.server.offline = false;
  fail.querySelector('button').click();
  await waitFor(() => !p.d.querySelector('[data-rv="note:first"] > .rv-fail'), { message: 'the failure never went' });
  assert.equal(p.d.querySelector('[data-rv="note:first"] > .rv-fail'), null);
  assert.equal(accept().getAttribute('aria-pressed'), 'true');
});

test('a save sent from a stale page brings back the notice that was dismissed', async () => {
  const p = await open();
  p.stream().send('state', { ...p.server.state, version: 'v-next' });
  await waitFor(() => p.notice(), { message: 'the notice never showed' });
  [...p.notice().querySelectorAll('button')].find((b) => b.textContent === 'Dismiss').click();
  await waitFor(() => !p.notice(), { message: 'the notice never went' });
  p.d.querySelector('[data-rv="note:first"] [data-verdict="accept"]').click();
  await waitFor(() => p.notice(), { message: 'the notice never came back' });
  assert.equal(p.count('POST', '/api/answer'), 1);
  assert.equal(p.notice().querySelector('.rv-update-msg').textContent, 'The plan has changed.');
});

test('each bar makes room at the top while it shows: --conn-h for both, --banner-h for the banner', async () => {
  const p = await open();
  const root = p.d.documentElement;
  const vars = () => [root.classList.contains('rv-conn-on'), root.style.getPropertyValue('--banner-h'), root.style.getPropertyValue('--conn-h')];
  assert.deepEqual(vars(), [false, '', '']);
  p.stream().send('state', { ...p.server.state, version: 'v-next' });
  await waitFor(() => vars()[2] === '30px', { message: 'the notice never made room' });
  assert.deepEqual(vars(), [true, '0px', '30px'], 'the notice alone');
  p.stream().drop();
  await waitFor(() => vars()[2] === '60px', { message: 'the banner never made room' });
  assert.deepEqual(vars(), [true, '30px', '60px'], 'the banner over the notice');
  [...p.notice().querySelectorAll('button')].find((b) => b.textContent === 'Dismiss').click();
  await waitFor(() => vars()[2] === '30px', { message: 'the notice never gave its room back' });
  assert.deepEqual(vars(), [true, '30px', '30px']);
  p.w.dispatchEvent(new p.w.Event('online'));
  await waitFor(() => !p.banner() && !vars()[0], { message: 'the banner never went' });
  assert.equal(p.banner(), null);
  assert.deepEqual(vars(), [false, '', ''], 'and gives it back');
});

test('with something to compare with, the notice offers "Reload and show changes", which opens the page on it', async () => {
  const server = stage();
  server.sources = [{ id: 'git:HEAD', label: 'Last commit' }];
  const p = await open(server);
  const changes = () => p.d.querySelector('.rv-update-changes');
  p.stream().send('state', { ...server.state, build: 'other-build' });
  await waitFor(() => p.notice(), { message: 'the notice never showed' });
  assert.equal(changes().hidden, true, 'not for new code alone');
  assert.equal(p.count('GET', '/api/changes/sources'), 0);
  p.stream().send('state', { ...server.state, build: 'other-build', version: 'v-next' });
  await waitFor(() => !changes().hidden, { message: 'the offer never showed' });
  assert.equal(p.count('GET', '/api/changes/sources'), 1);
  assert.equal(changes().hidden, false);
  changes().click();
  assert.equal(p.navigations(), 1);
});

test('the revision shows in the banner while the agent holds the work, beside the connection', async () => {
  const p = await open();
  p.stream().send('state', { ...p.server.state, revision: { status: 'holding' } });
  await waitFor(() => p.banner(), { message: 'the banner never showed' });
  assert.equal(p.banner().textContent, 'The planner is revising the plan. You are seeing the version from before the revision.');
  assert.equal(p.banner().className, 'rv-conn rv-conn-info');
  p.stream().send('state', { ...p.server.state, revision: null });
  await waitFor(() => !p.banner(), { message: 'the banner never went' });
  assert.equal(p.banner(), null);
});

test('the bars watch their sizes with one observer, however often the page redraws', async () => {
  let made = 0;
  const server = stage();
  const page = loadPage(served.html, {
    url: PAGE,
    fetch: server.fetch,
    before(w) {
      heights(w);
      w.ResizeObserver = class { constructor() { made++; } observe() {} disconnect() {} };
    },
  });
  windows.push(page.w);
  await waitFor(() => server.streams.length && page.d.querySelector('[data-rv="note:first"]'), { message: 'the page never connected' });
  server.streams.at(-1).send('state', { ...server.state, version: 'v-next' });
  await waitFor(() => page.d.querySelector('.rv-update:not([hidden])'), { message: 'the notice never showed' });
  server.streams.at(-1).drop();
  await waitFor(() => page.d.querySelector('.rv-conn:not([hidden])'), { message: 'the banner never showed' });
  assert.equal(made, 1);
});

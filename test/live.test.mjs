// A served page's live link to its server (src/ui/LiveRoot.jsx, the Apollo
// client in src/client/apollo.mjs and the controls under it),
// running in jsdom against a real server on a fixture folder: the page is the
// one the server serves, at its readable URL, and its requests go through a
// fault-injecting fetch (fault-fetch.mjs) that can take the network away,
// refuse with a status, drop the event stream or silence it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { endRevision, startRevision } from '../src/review-revision.mjs';
import { startServer } from '../src/review-server.mjs';
import { faultyFetch } from './fault-fetch.mjs';
import { keptDraft, loadPage, settle, waitFor } from './jsdom-page.mjs';
import adapter from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const temps = [];
let windows = []; // this test's, closed after it, which stops their timers and streams
let servers = [];
afterEach(async () => {
  for (const w of windows) w.close();
  for (const s of servers) await s.close();
  windows = [];
  servers = [];
});
after(() => {
  for (const d of temps) rmSync(d, { recursive: true, force: true, maxRetries: 10 });
});

const notes = (dir) => path.join(dir, 'doc', 'notes.txt');
const edit = (dir, from, to) => writeFileSync(notes(dir), readFileSync(notes(dir), 'utf8').replace(from, to));

// A server on a fresh copy of the fixture. `git`: the folder is a repository with one commit.
async function serve({ git = false, ...opts } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-live-'));
  temps.push(dir);
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  if (git) {
    const run = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, stdio: 'ignore' });
    run('init', '-q');
    run('add', '.');
    run('commit', '-q', '-m', 'first');
  }
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, revisionPollMs: 50, ...opts });
  servers.push(s);
  return { ...s, dir };
}

// jsdom lays nothing out: here each bar is 30px high, anything else 0
function heights(w) {
  Object.defineProperty(w.HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.className === 'rv-bars' ? 30 * [...this.children].filter((bar) => !bar.hidden).length : 0; } });
}
// the page's settings as the server wrote them, with `extra` over them
const settings = (w, extra) => {
  let v;
  Object.defineProperty(w, 'REVIEW_SERVER', { configurable: true, get: () => v, set: (x) => { v = { ...x, ...extra }; } });
};

// The page the server serves, loaded at its URL, once it has subscribed and drawn its controls.
async function load(s, { before, settings: extra, ready = true } = {}) {
  const f = faultyFetch();
  const html = await (await fetch(s.url)).text();
  const base = new URL(s.url).pathname; // /<name>/
  const page = loadPage(html, {
    url: s.url,
    fetch: f.fetch,
    before(w) {
      heights(w);
      if (extra) settings(w, extra);
      if (before) before(w);
    },
  });
  windows.push(page.w);
  const { d } = page;
  const p = {
    ...page,
    f,
    base,
    subscriptions: () => f.calls.filter((c) => c.sse && c.path === `${base}graphql`).length,
    banner: () => { const b = d.querySelector('.rv-conn'); return b && !b.hidden ? b : null; },
    notice: () => { const n = d.querySelector('.rv-update'); return n && !n.hidden ? n : null; },
    noticeText: () => p.notice().querySelector('.rv-update-msg').textContent,
    button: (label) => [...p.notice().querySelectorAll('button')].find((b) => b.textContent === label),
    verdict: (v) => d.querySelector(`[data-rv="note:first"] [data-verdict="${v}"]`),
    navigations: () => page.errors.filter((e) => /navigation/i.test(String(e.message))).length,
  };
  if (ready) await waitFor(() => p.subscriptions() && d.querySelector('[data-rv="note:first"]'), { message: 'the page never subscribed and drew its controls' });
  // what the page asks and saves as it loads is answered too, and nothing more is asked: an answer in the middle of a test says the server is there
  if (ready) {
    let quiet = 0; // since when
    await waitFor(() => {
      const asked = f.calls.filter((c) => !c.sse);
      const still = asked.some((c) => c.operation === 'Visit') && asked.every((c) => c.answered);
      quiet = still ? quiet || Date.now() : 0;
      return still && Date.now() - quiet > 150;
    }, { timeout: 8000, message: 'what the page asks as it loads was never answered' });
  }
  return p;
}

test('the page subscribes under its own path with no token, and draws the controls from the review the subscription starts with', async () => {
  const s = await serve();
  const p = await load(s);
  assert.match(p.base, /^\/[a-z0-9-]+\/$/);
  assert.equal(p.subscriptions(), 1);
  assert.deepEqual(p.f.calls.filter((c) => c.path !== `${p.base}graphql`), [], 'nothing but GraphQL');
  for (const c of p.f.calls) {
    assert.ok(c.path.startsWith(p.base), `${c.method} ${c.path} is under the page's path`);
    assert.equal(c.headers.get('x-review-token'), null, `${c.method} ${c.path} carries no token`);
  }
  const sub = p.f.calls.find((c) => c.sse);
  assert.equal(sub.method, 'POST');
  assert.equal(sub.operation, 'ReviewEvents');
  assert.equal(p.banner(), null);
  assert.equal(p.notice(), null);
  assert.ok(p.verdict('accept'), 'the note has its controls');
  assert.deepEqual(p.errors.filter((e) => !/navigation|getComputedStyle/i.test(String(e.message))), []);
});

test('a dropped stream shows the banner; back online it subscribes again (starting with the review as it is) and the banner goes', async () => {
  const s = await serve();
  const p = await load(s);
  p.f.stream().drop();
  await waitFor(() => p.banner(), { message: 'the banner never showed' });
  assert.match(p.banner().textContent, /^Lost contact with the review server\. Nothing you enter is being saved\. Reconnecting…/);
  assert.equal(p.banner().getAttribute('role'), 'status');
  assert.ok(p.verdict('accept').disabled, 'senders are off while offline');
  p.w.dispatchEvent(new p.w.Event('online'));
  await waitFor(() => p.subscriptions() === 2 && p.banner() && p.banner().textContent.startsWith('Reconnected'), { message: 'it never reconnected' });
  await waitFor(() => !p.banner(), { timeout: 5000, message: '"Reconnected" never went' });
  assert.equal(p.subscriptions(), 2, 'never assumes it missed nothing');
  assert.equal(p.verdict('accept').disabled, false);
});

test('a dropped stream comes back by itself, after a second', async () => {
  const s = await serve();
  const p = await load(s);
  p.f.stream().drop();
  await waitFor(() => p.banner(), { message: 'the banner never showed' });
  await waitFor(() => p.subscriptions() === 2 && !p.banner(), { timeout: 7000, message: 'it never tried again' });
});

for (const status of [403, 421]) {
  test(`a refused page (${status}) is final: an alert that says the address no longer works, and no more tries`, async () => {
    const s = await serve();
    const p = await load(s);
    p.f.refuse = status;
    p.f.stream().drop();
    await waitFor(() => p.banner()?.getAttribute('role') === 'alert', { timeout: 5000, message: 'the refusal was never said' }); // the first retry, a second later, is refused
    assert.equal(p.banner().textContent, "This page's address no longer works; the review server was probably restarted elsewhere. Ask the planner for the new address.");
    assert.equal(p.verdict('accept').title, "This page's address no longer works; the review server was probably restarted elsewhere");
    const tries = p.subscriptions();
    p.w.dispatchEvent(new p.w.Event('online'));
    p.w.dispatchEvent(new p.w.Event('focus'));
    p.d.dispatchEvent(new p.w.Event('visibilitychange', { bubbles: true }));
    await settle(1500);
    assert.equal(p.subscriptions(), tries, 'retrying is pointless');
  });
}

test('a 404 (the folder not on the server now, as while the shared server changes hands) is reconnecting, not refused', async () => {
  const s = await serve();
  const p = await load(s);
  p.f.refuse = 404;
  p.f.stream().drop();
  await waitFor(() => p.subscriptions() === 2, { timeout: 3000, message: 'it never tried again' });
  await settle(50);
  assert.equal(p.banner().getAttribute('role'), 'status');
  assert.match(p.banner().textContent, /^Lost contact/);
  p.f.refuse = 0;
  await waitFor(() => !p.banner(), { timeout: 9000, message: 'it never came back' });
});

test('a stream that goes silent is dropped after the watchdog\'s time, and opened again', async () => {
  const s = await serve({ heartbeatMs: 60000 });
  const p = await load(s, { settings: { silentMs: 1000 } });
  p.f.stream().silent = true;
  await waitFor(() => p.banner(), { timeout: 4000, message: 'the silence was never noticed' });
  assert.match(p.banner().textContent, /^Lost contact/);
  // with no heartbeats every stream goes silent: what matters is that a new one was opened and came in
  await waitFor(() => p.subscriptions() >= 2 && p.banner() && p.banner().textContent.startsWith('Reconnected'), { timeout: 6000, message: 'it never subscribed again' });
});

test('heartbeats keep a quiet stream alive', async () => {
  const s = await serve({ heartbeatMs: 100 });
  const p = await load(s, { settings: { silentMs: 400 } });
  await settle(1500);
  assert.equal(p.subscriptions(), 1);
  assert.equal(p.banner(), null);
});

test('coming back into view subscribes again at once, starting with the review as it is', async () => {
  const s = await serve();
  const p = await load(s);
  p.d.dispatchEvent(new p.w.Event('visibilitychange', { bubbles: true }));
  await waitFor(() => p.subscriptions() === 2, { message: 'it never subscribed again' });
  assert.equal(p.banner(), null);
});

test('a new version shows the notice and never reloads by itself; only its Reload button does', async () => {
  const s = await serve();
  const p = await load(s);
  edit(s.dir, 'The first note', 'The first note, changed');
  await waitFor(() => p.notice(), { timeout: 5000, message: 'the notice never showed' });
  assert.equal(p.noticeText(), 'The plan has changed.');
  assert.equal(p.navigations(), 0);
  p.button('Reload').click();
  assert.equal(p.navigations(), 1, 'the button reloads');
});

test('code newer than the page says so in its own words', async () => {
  const s = await serve();
  const p = await load(s, { settings: { build: 'an-older-build' } });
  await waitFor(() => p.notice(), { message: 'the notice never showed' });
  assert.equal(p.noticeText(), 'The page has been updated. What you have typed is kept when you reload.');
  assert.equal(p.navigations(), 0);
});

test('a version the server cannot read says why in the notice', async () => {
  const s = await serve();
  const p = await load(s);
  writeFileSync(notes(s.dir), 'not a note line\n');
  await waitFor(() => p.notice(), { timeout: 5000, message: 'the notice never showed' });
  assert.match(p.noticeText(), /^The plan has changed\. The new version can't be shown\. ./);
  assert.equal(p.navigations(), 0);
});

test('the error page reloads by itself as soon as the review can be drawn', async () => {
  const s = await serve();
  writeFileSync(notes(s.dir), 'not a note line\n');
  await settle(300);
  const p = await load(s, { ready: false });
  await waitFor(() => p.subscriptions(), { message: 'the error page never subscribed' });
  assert.equal(p.w.REVIEW_SERVER.error, true);
  await settle(200);
  assert.equal(p.navigations(), 0, 'not while it still can\'t be drawn');
  writeFileSync(notes(s.dir), 'first: Fixed.\n');
  await waitFor(() => p.navigations() === 1, { timeout: 5000, message: 'the error page never reloaded' });
});

test('a save that fails keeps what was typed, in the box and in the tab\'s drafts, and offers Retry', async () => {
  const s = await serve();
  const p = await load(s);
  const kept = () => keptDraft(p.w, 'ia:note:first|comment', p.base);
  const acts = [...p.d.querySelectorAll('.ia-acts')].find((a) => a.getAttribute('data-target') === 'note:first');
  acts.querySelector('button').click();
  p.d.querySelector('.ia-p-acts [data-mode="comment"]').click();
  const box = p.d.querySelector('.ia-panel .ia-text');
  Object.getOwnPropertyDescriptor(p.w.HTMLTextAreaElement.prototype, 'value').set.call(box, 'my long comment');
  box.dispatchEvent(new p.w.Event('input', { bubbles: true }));
  assert.equal(kept(), 'my long comment', 'kept per tab');
  p.f.offline = true;
  p.d.querySelector('.ia-panel .ia-submit').click();
  await waitFor(() => p.d.querySelector('.ia-panel .ia-status').textContent.startsWith('Not saved'), { message: 'the failure was never said' });
  assert.equal(p.d.querySelector('.ia-panel .ia-status').textContent, "Not saved: Can't reach the review server. What you typed is kept.");
  assert.equal(box.value, 'my long comment');
  assert.equal(kept(), 'my long comment');
  assert.match(p.banner().textContent, /^Lost contact/, 'a network failure is a connection problem');
});

test('a verdict that fails goes back to what is saved, and says so on the note with Retry', async () => {
  const s = await serve();
  const p = await load(s);
  p.f.stream().silent = true; // nothing comes on the stream it has either
  p.f.offline = true;
  p.verdict('accept').click();
  await waitFor(() => p.d.querySelector('[data-rv="note:first"] > .rv-fail'), { message: 'the failure was never said' });
  assert.equal(p.verdict('accept').getAttribute('aria-pressed'), 'false', 'not taken');
  const fail = p.d.querySelector('[data-rv="note:first"] > .rv-fail');
  assert.equal(fail.getAttribute('role'), 'alert');
  assert.equal(fail.querySelector('span').textContent, "Not saved: Can't reach the review server. What you entered is kept. ");
  assert.equal(fail.querySelector('button').textContent, 'Retry');
  assert.equal(p.verdict('accept').disabled, true, 'off while the server is out of reach');
  assert.equal(fail.querySelector('button').disabled, false, 'but Retry is not');
  p.f.offline = false;
  fail.querySelector('button').click();
  await waitFor(() => !p.d.querySelector('[data-rv="note:first"] > .rv-fail') && p.verdict('accept').getAttribute('aria-pressed') === 'true', { message: 'the retry never took' });
});

test('a save sent from a stale page brings back the notice that was dismissed', async () => {
  const s = await serve();
  const p = await load(s);
  edit(s.dir, 'The first note', 'The first note, changed');
  await waitFor(() => p.notice(), { timeout: 5000, message: 'the notice never showed' });
  p.button('Dismiss').click();
  await waitFor(() => !p.notice(), { message: 'the notice never went' });
  p.verdict('accept').click();
  await waitFor(() => p.notice(), { message: 'the notice never came back' });
  assert.equal(p.f.count('POST', `${p.base}graphql`, 'Answer'), 1);
  assert.equal(p.noticeText(), 'The plan has changed.');
});

test('the bars make room at the top while they show: --conn-h is how high they are', async () => {
  const s = await serve();
  const p = await load(s);
  const room = () => p.w.getComputedStyle(p.d.documentElement).getPropertyValue('--conn-h').trim();
  assert.equal(room(), '');
  edit(s.dir, 'The first note', 'The first note, changed');
  await waitFor(() => room() === '30px', { timeout: 5000, message: 'the notice never made room' });
  p.f.stream().drop();
  await waitFor(() => room() === '60px', { message: 'the banner never made room' });
  assert.deepEqual([...p.d.querySelector('.rv-bars').children].map((bar) => bar.className.split(' ')[0]), ['rv-conn', 'rv-update'], 'the banner over the notice');
  p.button('Dismiss').click();
  await waitFor(() => room() === '30px', { message: 'the notice never gave its room back' });
  p.w.dispatchEvent(new p.w.Event('online'));
  await waitFor(() => !p.banner() && room() === '', { message: 'the banner never gave its room back' });
});

test('with something to compare with, the notice offers "Reload and show changes", which opens the page on it', async () => {
  const s = await serve({ git: true });
  const p = await load(s, { settings: { build: 'an-older-build' } });
  const changes = () => p.d.querySelector('.rv-update-changes');
  await waitFor(() => p.notice(), { message: 'the notice never showed' });
  assert.equal(changes().hidden, true, 'not for new code alone');
  assert.equal(p.f.count('POST', `${p.base}graphql`, 'ChangeSources'), 1, 'the control at load, and nothing since');
  edit(s.dir, 'The first note', 'The first note, changed');
  await waitFor(() => !changes().hidden, { timeout: 5000, message: 'the offer never showed' });
  assert.equal(p.f.count('POST', `${p.base}graphql`, 'ChangeSources'), 2);
  changes().click();
  assert.equal(p.navigations(), 1);
});

test('a page whose "what changed" control listed nothing at load still offers "Reload and show changes" once there is something', async () => {
  // the control asks for the sources at load, when the work is all committed; the notice asks again, of the server
  const withControl = {
    ...adapter,
    render: (m, o) => adapter.render(m, o).replace('<main>', '<header class="top"></header><main>'),
  };
  const s = await serve({ git: true, adapter: withControl });
  const p = await load(s);
  await waitFor(() => /^No/.test(p.d.querySelector('.chg-opt input[value="last-update"] + span small')?.textContent ?? ''), { timeout: 15000, message: 'the control never listed its sources' });
  assert.equal(p.f.count('POST', `${p.base}graphql`, 'ChangeSources'), 1);
  edit(s.dir, 'The first note', 'The first note, changed');
  await waitFor(() => p.notice(), { timeout: 5000, message: 'the notice never showed' });
  const changes = () => p.d.querySelector('.rv-update-changes');
  await waitFor(() => !changes().hidden, { timeout: 5000, message: 'the offer never showed' });
  assert.equal(p.f.count('POST', `${p.base}graphql`, 'ChangeSources'), 2, 'asked again, not taken from the cache');
});

test('the revision shows in the banner while the agent holds the work, beside the connection', async () => {
  const s = await serve();
  const p = await load(s);
  startRevision(s.dir, adapter);
  await waitFor(() => p.banner(), { timeout: 5000, message: 'the banner never showed' });
  assert.equal(p.banner().textContent, 'The planner is revising the plan. You are seeing the version from before the revision.');
  assert.equal(p.banner().className, 'rv-conn rv-conn-info');
  endRevision(s.dir);
  await waitFor(() => !p.banner(), { timeout: 5000, message: 'the banner never went' });
});

test('the bars watch their sizes with one observer, however often the page redraws', async () => {
  let made = 0;
  const s = await serve();
  const p = await load(s, { before: (w) => { w.ResizeObserver = class { constructor() { made++; } observe() {} disconnect() {} }; } });
  edit(s.dir, 'The first note', 'The first note, changed');
  await waitFor(() => p.notice(), { timeout: 5000, message: 'the notice never showed' });
  p.f.stream().drop();
  await waitFor(() => p.banner(), { message: 'the banner never showed' });
  assert.equal(made, 1);
});

// The review page's connection state machine (src/live/connection.mjs):
// events in, state out, and the banner text (src/ui/words.mjs); plus a save
// that fails keeping its text, and the build id the page and the state carry.
// Ported from the solution planner's tests, against the stub adapter.
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildOf, modulesHash, readClient } from '../src/build-id.mjs';
import * as live from '../src/live/connection.mjs';
import * as words from '../src/ui/words.mjs';
import { startServer as viewerStart } from '../src/review-server.mjs';
import { query } from './gql.mjs';
import adapter from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src');
const FIXTURE = path.join(HERE, 'fixture');
const scriptUrl = (name) => path.join(SRC, name);
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const temp = (p, under = os.tmpdir()) => { const d = mkdtempSync(path.join(under, p)); temps.push(d); return d; };
const startServer = (dir, opts) => viewerStart(dir, { adapter, ...opts });
const folder = () => { const d = temp('review-viewer-conn-'); cpSync(FIXTURE, d, { recursive: true }); return d; };

// the rules and the wording together, in the page's default words (planner, plan)
const W = words.wordsOf(null);
const cs = {
  ...live,
  whyNot: words.whyNot,
  banner: (s, now) => words.banner(s, now, W),
  bannerWith: (s, now, r) => words.bannerWith(s, now, r, W),
  noticeText: (n) => words.noticeText(n, W),
  revisionBanner: (r) => words.revisionBanner(r, W),
  revisionDetail: words.revisionDetail,
};
const run = (events, from = cs.initial) => events.reduce((s, [ev, now]) => cs.reduce(s, ev, now), from);

test('connection: a dropped stream is reconnecting, and keeps the time contact was lost', () => {
  const s = run([[{ type: 'drop' }, 1000], [{ type: 'fail', network: true }, 5000], [{ type: 'drop' }, 9000]]);
  assert.deepEqual({ status: s.status, since: s.since }, { status: 'reconnecting', since: 1000 });
  assert.equal(cs.canSave(s), false);
  assert.match(cs.whyNot(s), /Not connected/);
  const b = cs.banner(s, 13000);
  assert.equal(b.role, 'status');
  assert.match(b.text, /^Lost contact with the review server\. Nothing you enter is being saved\. Reconnecting… \(lost 12 s ago\)$/);
});

test('connection: it recovers, shows "Reconnected" once, then nothing', () => {
  const lost = run([[{ type: 'fail', network: true }, 1000]]);
  const back = cs.reduce(lost, { type: 'ok' }, 2000);
  assert.deepEqual({ ...back }, { status: 'connected', since: null, recovered: true });
  assert.equal(cs.canSave(back), true);
  assert.equal(cs.banner(back, 2000).text, 'Reconnected');
  const quiet = cs.reduce(back, { type: 'ok' }, 5000);
  assert.equal(cs.banner(quiet, 5000), null);
  assert.equal(cs.reduce(quiet, { type: 'ok' }, 6000), quiet, 'nothing changes while connected');
});

test('connection: 403 and 421 are final: expired, an alert, no recovery', () => {
  for (const status of [403, 421]) {
    const s = run([[{ type: 'fail', status }, 1000]]);
    assert.equal(s.status, 'expired');
    assert.equal(cs.banner(s, 2000).role, 'alert');
    assert.match(cs.banner(s, 2000).text, /^This page's address no longer works; the review server was probably restarted elsewhere\. Ask the planner for the new address\.$/);
    assert.equal(cs.canSave(s), false);
    assert.equal(cs.reduce(s, { type: 'ok' }, 3000), s, 'an ok does not undo it');
    assert.equal(cs.reduce(s, { type: 'drop' }, 3000), s);
  }
  // after a drop too
  assert.equal(run([[{ type: 'drop' }, 1], [{ type: 'fail', status: 403 }, 2]]).status, 'expired');
});

test('connection: 5xx is an error state; a 4xx about the request itself is not a connection problem', () => {
  const e = run([[{ type: 'fail', status: 503 }, 1000]]);
  assert.equal(e.status, 'error');
  assert.equal(cs.canSave(e), false);
  assert.match(cs.banner(e, 1000).text, /reports an error/);
  assert.equal(cs.reduce(e, { type: 'ok' }, 2000).status, 'connected');
  for (const status of [400, 409, 413]) assert.equal(cs.reduce(cs.initial, { type: 'fail', status }, 1), cs.initial);
  // 404: the folder isn't on the server now (the shared server is changing hands), so it is tried again
  assert.equal(cs.reduce(cs.initial, { type: 'fail', status: 404 }, 1).status, 'reconnecting');
});

test('a failed save keeps its text and says why; only a success clears it', () => {
  let s = cs.saveReduce(undefined, { type: 'edit', text: 'my long comment' });
  s = cs.saveReduce(s, { type: 'submit' });
  assert.equal(s.phase, 'saving');
  s = cs.saveReduce(s, { type: 'fail', message: "Can't reach the review server" });
  assert.deepEqual({ ...s }, { text: 'my long comment', phase: 'failed', error: "Can't reach the review server" });
  s = cs.saveReduce(s, { type: 'submit' });
  assert.equal(s.text, 'my long comment');
  assert.equal(cs.saveReduce(s, { type: 'ok', clear: false }).text, 'my long comment');
  assert.deepEqual({ ...cs.saveReduce(s, { type: 'ok', clear: true }) }, { text: '', phase: 'saved', error: '' });
});

test('the served page carries the bundle once, then the server\'s settings, and no other script; the pinned offsets and banner styles are there', async () => {
  const s = await startServer(folder(), { out: () => {}, log: () => {}, watchFiles: false });
  try {
    const html = await (await fetch(s.url)).text();
    assert.equal(html.split('<script data-review-client').length, 2);
    const after = html.slice(html.lastIndexOf('</script>', html.lastIndexOf('window.REVIEW_SERVER')));
    assert.match(after, /^<\/script>\s*<script>window\.REVIEW_SERVER = /);
    assert.equal(after.split('<script').length, 2, 'nothing runs after the settings');
    assert.ok(html.indexOf('data-review-client') < html.lastIndexOf('window.REVIEW_SERVER'));
    assert.match(html, /\.rv-conn \{ position: fixed; z-index: 60; top: 0/);
  } finally {
    await s.close();
  }
});

test('update notice: a plan or code change shows a notice and never decides to reload; the plan wording wins', () => {
  const r = (evs, from = cs.noticeInitial) => evs.reduce((n, ev) => cs.noticeReduce(n, ev), from);
  assert.equal(cs.noticeText(cs.noticeInitial), null);
  assert.equal(cs.updateAction, undefined, 'no automatic-reload decision is left');
  assert.equal(cs.noticeText(r([{ type: 'content', target: 'v2' }])), 'The plan has changed.');
  assert.equal(cs.noticeText(r([{ type: 'build', target: 'b2' }])), 'The page has been updated. What you have typed is kept when you reload.');
  assert.equal(cs.noticeText(r([{ type: 'build', target: 'b2' }, { type: 'content', target: 'v2' }])), 'The plan has changed.');
  // dismissed: hidden, and a dismiss with nothing to say changes nothing
  const d = r([{ type: 'content', target: 'v2' }, { type: 'dismiss' }]);
  assert.equal(cs.noticeText(d), null);
  assert.equal(cs.noticeReduce(cs.noticeInitial, { type: 'dismiss' }), cs.noticeInitial);
  // the same change told again (every state push repeats it) leaves it dismissed
  assert.equal(cs.noticeReduce(d, { type: 'content', target: 'v2' }), d);
  // a second change brings it back, of either kind
  assert.equal(cs.noticeText(cs.noticeReduce(d, { type: 'content', target: 'v3' })), 'The plan has changed.');
  assert.equal(cs.noticeText(cs.noticeReduce(d, { type: 'build', target: 'b2' })), 'The plan has changed.');
  // a save sent while out of date brings it back; with nothing out of date a save changes nothing
  assert.equal(cs.noticeText(cs.noticeReduce(d, { type: 'write' })), 'The plan has changed.');
  assert.equal(cs.noticeReduce(cs.noticeInitial, { type: 'write' }), cs.noticeInitial);
});

test('the served client has no automatic-reload path left', () => {
  const client = ['ui/NoteControls.jsx', 'ui/Panel.jsx', 'ui/ProgressWidget.jsx', 'ui/ReviewShared.jsx', 'ui/review-saves.mjs'].map((f) => readFileSync(scriptUrl(f), 'utf8')).join('\n');
  const root = readFileSync(scriptUrl('ui/LiveRoot.jsx'), 'utf8');
  for (const src of [client, root]) {
    for (const gone of ['review-auto-reload', 'autoReload', 'maybeReload', 'updateAction', 'setInterval(function () {\n        if (pendingUpdate']) assert.ok(!src.includes(gone), gone);
  }
  // location.reload is called only from LiveRoot's reload(), which only the notice's buttons and the error page call
  assert.equal((root.match(/location\.reload\(/g) || []).length, 1);
  assert.equal((client.match(/location\.reload\(/g) || []).length, 0);
  assert.match(readFileSync(scriptUrl('ui/Banner.jsx'), 'utf8'), /'Reload and show changes'/);
});

test('build: editing a client file or a server module changes it; the files under review do not', () => {
  const dir = temp('review-viewer-build-');
  cpSync(SRC, dir, { recursive: true });
  const start = modulesHash(dir);
  const first = buildOf(start, readClient(dir));
  assert.match(first, /^[A-Za-z0-9_-]{16}$/);
  assert.equal(buildOf(start, readClient(dir)), first, 'stable');
  for (const f of ['build/client.js']) {
    const before = buildOf(start, readClient(dir));
    appendFileSync(path.join(dir, f), '//changed');
    assert.notEqual(buildOf(start, readClient(dir)), before, f);
  }
  appendFileSync(path.join(dir, 'review-files.mjs'), '//changed');
  assert.notEqual(modulesHash(dir), start, 'a server module changed');
});

test('state reports the build next to the version, and the page carries the same build', async () => {
  const s = await startServer(folder(), { out: () => {}, log: () => {}, watchFiles: false });
  try {
    const st = (await query(s, '{ review { build version } }')).data.review;
    assert.match(st.build, /^[A-Za-z0-9_-]{16}$/);
    assert.ok(st.version);
    assert.ok((await (await fetch(s.url)).text()).includes(`"build":"${st.build}"`));
  } finally {
    await s.close();
  }
});

test('a client file edited while the server runs: the next page and the next state carry the same build', async () => {
  // a copy of src beside it (so node_modules still resolves), so no real file is touched
  const copy = temp('.build-tmp-', path.join(HERE, '..'));
  cpSync(SRC, copy, { recursive: true });
  const { startServer: start } = await import(pathToFileURL(path.join(copy, 'review-server.mjs')).href);
  const s = await start(folder(), { adapter, out: () => {}, log: () => {}, watchFiles: false });
  try {
    const pair = async () => {
      const html = await (await fetch(s.url)).text();
      const st = (await query(s, '{ review { build version } }')).data.review;
      return { page: html.match(/"build":"([^"]+)"/)[1], state: st.build, html };
    };
    const one = await pair();
    assert.equal(one.page, one.state);
    appendFileSync(path.join(copy, 'build', 'client.js'), '//edited while the server runs');
    const two = await pair();
    assert.notEqual(two.state, one.state, 'the edit changes the build');
    assert.equal(two.page, two.state, 'and the page served next carries that build');
    assert.ok(two.html.includes('edited while the server runs'), 'the page inlines the edited file');
  } finally {
    await s.close();
  }
});

test('revision: the banner while held or unfinished, beside the connection; the notice says what is new or unreadable', () => {
  assert.equal(cs.revisionBanner(null), null);
  assert.equal(cs.revisionBanner({ status: 'holding' }).text, 'The planner is revising the plan. You are seeing the version from before the revision.');
  assert.match(cs.revisionBanner({ status: 'unfinished', reason: 'nothing renewed it for 30 minutes' }).text, /^The planner's revision didn't finish cleanly \(nothing renewed it for 30 minutes\)\. You are seeing the files as they are now/);
  assert.equal(cs.revisionBanner({ status: 'finished', newChecks: [] }), null);
  // while it holds, one consistent state: a change to the plan is the banner's to say, never a second bar's
  const changed = cs.noticeReduce(cs.noticeInitial, { type: 'content', target: 'v2', detail: 'x' });
  assert.equal(words.noticeText(changed, W, { holding: true }), null);
  assert.equal(words.noticeText(cs.noticeReduce(changed, { type: 'build', target: 'b2' }), W, { holding: true }), 'The page has been updated. What you have typed is kept when you reload.');
  assert.doesNotMatch(words.revisionBanner({ status: 'holding' }, W, { stale: true }).text, /You are seeing the version from before/);
  assert.match(words.revisionBanner({ status: 'holding' }, W, { stale: true }).text, /newer than this page/);
  assert.equal(cs.bannerWith(cs.initial, 0, { status: 'holding' }).tone, 'info');
  const lost = cs.bannerWith(cs.reduce(cs.initial, { type: 'drop' }, 0), 1000, { status: 'holding' });
  assert.match(lost.text, /^Lost contact .* The planner is revising the plan\./);
  assert.equal(lost.tone, 'bad');
  assert.equal(cs.revisionDetail({ status: 'finished', newChecks: [] }), null);
  assert.equal(cs.revisionDetail({ status: 'finished', newChecks: ['a'] }), 'The revised plan has 1 new check result: a');
  assert.equal(cs.revisionDetail({ status: 'finished', newChecks: ['a'] }, { agent: 'x', work: 'notes' }), 'The revised notes has 1 new check result: a');
  const n = cs.noticeReduce(cs.noticeInitial, { type: 'content', target: 'v2', detail: 'The new version can\'t be shown. x' });
  assert.equal(cs.noticeText(n), 'The plan has changed. The new version can\'t be shown. x');
  assert.equal(cs.noticeReduce(n, { type: 'content', target: 'v2', detail: 'The new version can\'t be shown. x' }), n);
  assert.equal(cs.noticeText(cs.noticeReduce(n, { type: 'dismiss' })), null);
  assert.equal(cs.noticeText(cs.noticeReduce(n, { type: 'content', target: 'v2' })), 'The plan has changed.');
});
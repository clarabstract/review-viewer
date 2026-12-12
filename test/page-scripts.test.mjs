// The item actions and the progress widget are on the page the server serves,
// not on the error page; the widget's behaviour, in jsdom; plus dead ends
// found walking the page as a reviewer, checked in the client sources. Ported
// from the solution planner's item-actions and progress-widget tests, against
// the stub adapter.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startServer } from '../src/review-server.mjs';
import { clientBundleTag } from '../src/client-tag.mjs';
import { CSS } from '../src/ui/css.mjs';
import { loadPage, settle } from './jsdom-page.mjs';
import adapter from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'fixture');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

function copyFixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-page-'));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}
async function pageOf(dir) {
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false });
  try {
    return await (await fetch(s.url)).text();
  } finally {
    await s.close();
  }
}
const CLIENT = "The review server's client script";
const ACTIONS = /The review server's ask and comment actions/;
const src = (f) => readFileSync(path.join(HERE, '..', 'src', f), 'utf8');
const windows = [];
after(() => { for (const w of windows) w.close(); });
const reply = (json) => ({ ok: true, status: 200, json: async () => json });

test('the served page has the item actions after the client, and the bundle draws the progress widget', async () => {
  const dir = copyFixture();
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false });
  let html;
  let state;
  try {
    html = await (await fetch(s.url)).text();
    state = await (await fetch(new URL('/api/state', s.url), { headers: { 'X-Review-Token': s.token } })).json();
  } finally {
    await s.close();
  }
  assert.ok(html.indexOf(CLIENT) > 0);
  assert.ok(html.indexOf(CLIENT) < html.search(ACTIONS), 'actions come after review-client.js');
  // item-actions' hooks the widget uses to open a thread and share "new"
  assert.match(html, /window\.itemActions = \{ open: openThread, isNew: isNew, newOutcomes: newOutcomes, markAllSeen: markAllSeen \}/);
  // read marks are the server's, so nothing is kept in this browser
  assert.doesNotMatch(src('item-actions.js') + src('ui/ProgressWidget.jsx'), /localStorage\.setItem/);
  assert.match(html, /new CustomEvent\('itemactions:seen'\)/);
  const page = loadPage(html, { fetch: async (url) => (new URL(url, 'http://127.0.0.1:1/').pathname === '/api/state' ? reply(state) : new Promise(() => {})) });
  windows.push(page.w);
  for (let i = 0; i < 100 && !(page.d.querySelector('.pw') && !page.d.querySelector('.pw').hidden); i++) await settle(20);
  const pw = page.d.querySelector('.pw');
  assert.ok(pw && !pw.hidden, 'the widget shows once the state is in');
  assert.match(page.d.querySelector('.pw-pill-text').textContent, /^(\d+ left to decide|All decided)$/);
  assert.ok(page.d.documentElement.classList.contains('pw-on'), 'it hides the progress line');
});

test('the error page has the client but neither the item actions nor the progress widget', async () => {
  const dir = copyFixture();
  writeFileSync(path.join(dir, 'doc', 'notes.txt'), 'not a note line\n');
  const html = await pageOf(dir);
  assert.match(html, /can't be rendered/);
  assert.ok(html.includes(CLIENT));
  assert.doesNotMatch(html, ACTIONS);
  const page = loadPage(html, { fetch: async () => new Promise(() => {}) });
  windows.push(page.w);
  await settle(50);
  assert.equal(page.d.querySelector('.pw'), null);
});

// ---- The progress widget, in jsdom, with a stand-in item-actions ----

const STATE = {
  version: 'v1',
  notes: [{ note: 'A', kind: 'choice', name: 'Pick A', level: 'high' }, { note: 'B', kind: 'inferred', name: 'B' }, { note: 'C', kind: 'provisional', name: 'C' }],
  answers: [{ note: 'B', verdict: 'accept' }],
  questions: [
    { id: 'q1', note: 'A', text: 'Why  A?', status: 'answered', replyHtml: '<p>Because.</p>', replied: 'r1' },
    { id: 'q2', note: 'gone', text: 'Old?', status: 'answered', replyHtml: '<p>Was.</p>', replied: 'r2' },
    { id: 'q3', note: 'C', text: 'And C?', status: 'open', answering: 'watcher' },
  ],
  stale: { questions: [{ id: 'q2', reason: 'its note is gone' }] },
  seen: {},
};

async function widget({ state = STATE, fresh = ['q1'], outcomes = 0 } = {}) {
  const ia = { fresh: new Set(fresh), outcomes, cleared: 0, opened: [] };
  const page = loadPage(`<!doctype html><body><div class="layout"><aside data-target="note:A" data-accepts="verdict comment" id="note-a"><p data-target-head>A</p></aside></div>${clientBundleTag()}</body>`, {
    fetch: async (url) => (new URL(url, 'http://127.0.0.1:1/').pathname === '/api/state' ? reply(structuredClone(state)) : new Promise(() => {})),
    before(w) {
      w.REVIEW_SERVER = { error: false };
      w.itemActions = {
        isNew: (q) => ia.fresh.has(q.id),
        newOutcomes: () => ia.outcomes,
        markAllSeen: () => { ia.cleared += 1; ia.fresh.clear(); ia.outcomes = 0; w.document.dispatchEvent(new w.CustomEvent('itemactions:seen')); },
        open: (target, opener, returnTo) => { ia.opened.push([target, opener, returnTo]); return true; },
      };
    },
  });
  windows.push(page.w);
  for (let i = 0; i < 100 && !(page.d.querySelector('.pw') && !page.d.querySelector('.pw').hidden); i++) await settle(20);
  const q = (sel) => page.d.querySelector(sel);
  return { ...page, ia, q, key: (n, key) => n.dispatchEvent(new page.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) };
}

test('the pill says how many are left, not which one this is, and what is new or waiting', async () => {
  const p = await widget();
  assert.deepEqual(p.errors, []);
  assert.equal(p.q('.pw-pill-text').textContent, '2 left to decide');
  assert.equal(p.q('.pw-new').textContent, '1 new');
  assert.equal(p.q('.pw-pill').getAttribute('aria-label'), '2 left to decide, 1 new reply, 1 question waiting');
  assert.equal(p.q('.pw-fill').style.width, '33%');
  assert.equal(p.q('.pw-flag').hidden, true);
  const done = await widget({ state: { ...STATE, answers: [{ note: 'A', verdict: 'accept' }, { note: 'B', answer: 'x' }, { note: 'C', outcome: 'done' }] }, fresh: [] });
  assert.equal(done.q('.pw-pill-text').textContent, 'All decided');
  assert.equal(done.q('.pw-new').hidden, true);
  assert.equal(done.q('#pw-title').textContent, 'Nothing left to decide');
});

test('the tabs: an unread reply opens the questions; arrows, Home and End move between the tabs', async () => {
  const p = await widget();
  assert.deepEqual([...p.q('.pw-head').children].map((n) => n.className), ['pw-tabs', 'pw-more', 'pw-close', 'pw-menu'], 'the menu sits in the head, beside close');
  assert.equal(p.q('#pw-tab-notes').textContent, 'To decide (2)');
  assert.equal(p.q('#pw-tab-qs').textContent, 'Questions (3)');
  assert.equal(p.q('#pw-tab-qs .pw-dot').getAttribute('aria-label'), '1 new reply');
  assert.equal(p.q('#pw-title').textContent, '2 still to decide, 1 to review');
  assert.equal(p.q('#pw-qtitle').textContent, '1 waiting · 1 new reply · 1 answered');
  p.q('.pw-pill').click();
  assert.equal(p.q('.pw-panel').hidden, false);
  assert.equal(p.q('.pw-pill').getAttribute('aria-expanded'), 'true');
  assert.equal(p.q('#pw-tab-qs').getAttribute('aria-selected'), 'true');
  assert.equal(p.q('#pw-pane-notes').hidden, true);
  assert.equal(p.d.activeElement.getAttribute('data-id'), 'q1', 'the new reply first, focused');
  assert.deepEqual([...p.d.querySelectorAll('#pw-pane-qs .pw-item')].map((b) => b.getAttribute('data-id')), ['q1', 'q3', 'q2']);
  assert.match(p.q('[data-id="q3"]').textContent, /Waitingon Provisional: Cthe planner is answering/);
  p.key(p.q('#pw-tab-qs'), 'Home');
  assert.equal(p.q('#pw-tab-notes').getAttribute('aria-selected'), 'true');
  assert.equal(p.q('#pw-tab-notes').tabIndex, 0);
  assert.equal(p.q('#pw-tab-qs').tabIndex, -1);
  assert.equal(p.d.activeElement, p.q('#pw-tab-notes'));
  p.key(p.q('#pw-tab-notes'), 'ArrowRight');
  assert.equal(p.q('#pw-tab-qs').getAttribute('aria-selected'), 'true');
  p.q('#pw-tab-notes').click();
  assert.equal(p.q('#pw-pane-qs').hidden, true);
  p.key(p.d.body, 'Escape');
  assert.equal(p.q('.pw-panel').hidden, true);
  assert.equal(p.d.activeElement, p.q('.pw-pill'));
});

test('"Mark all as read" is under the panel\'s menu only while something is new, outcomes included', async () => {
  const p = await widget();
  const more = p.q('.pw-more');
  assert.equal(more.hidden, false);
  assert.equal(p.q('.pw-menu').hidden, true);
  p.q('.pw-pill').click();
  more.click();
  assert.equal(p.q('.pw-menu').hidden, false);
  assert.equal(more.getAttribute('aria-expanded'), 'true');
  assert.equal(p.q('.pw-allread').getAttribute('role'), 'menuitem');
  assert.equal(p.q('.pw-allread').textContent, 'Mark all as read (1)');
  assert.equal(p.d.activeElement, p.q('.pw-allread'));
  p.key(p.q('.pw-allread'), 'Escape');
  assert.equal(p.q('.pw-menu').hidden, true, 'Escape puts the menu away');
  assert.equal(p.q('.pw-panel').hidden, false, 'and leaves the panel open');
  more.click();
  p.q('.pw-allread').click();
  await settle(20);
  assert.equal(p.ia.cleared, 1);
  assert.equal(p.q('.pw-menu').hidden, true);
  assert.equal(more.hidden, true, 'nothing to clear now');

  const none = await widget({ fresh: [] });
  assert.equal(none.q('.pw-more').hidden, true);
  const outcome = await widget({ fresh: [], outcomes: 2 });
  assert.equal(outcome.q('.pw-more').hidden, false);
  assert.equal(outcome.q('.pw-allread').textContent, 'Mark all as read (2)');
  assert.equal(outcome.q('.pw-new').textContent, '2 new');
  assert.match(outcome.q('.pw-pill').getAttribute('aria-label'), /, 2 new outcomes/);
});

test('a question on something gone says so, and opens by the widget, to read only', async () => {
  const p = await widget();
  const row = p.q('[data-id="q2"]');
  assert.match(row.textContent, /on something no longer in the plan/);
  assert.equal(p.q('.pw-stale > summary').textContent, '1 saved entry points at things no longer in the plan');
  p.q('.pw-pill').click();
  row.click();
  assert.deepEqual(p.ia.opened, [['note:gone', null, p.q('.pw-pill')]]);
  assert.equal(p.q('.pw-panel').hidden, true);
});

test('a note row jumps to its card; the filter button follows the page\'s open-only class', async () => {
  const p = await widget();
  const jumped = [];
  p.w.reviewPage.jumpTo = (node) => jumped.push(node.id);
  p.q('.pw-pill').click();
  p.q('#pw-tab-notes').click();
  p.q('#pw-pane-notes [data-id="A"]').click();
  assert.deepEqual(jumped, ['note-a']);
  assert.ok(p.q('#note-a').classList.contains('pw-flash'));
  const filter = p.q('.pw-filter');
  assert.equal(filter.getAttribute('aria-pressed'), 'false');
  filter.click();
  await settle(20);
  assert.ok(p.d.documentElement.classList.contains('rv-open-only'));
  assert.equal(filter.getAttribute('aria-pressed'), 'true');
});

test('an overrule with no comment yet opens the note\'s comment box', () => {
  const rc = src('review-client.js');
  assert.match(rc, /if \(v !== 'overrule' \|\| same \|\| \(answers\[id\] \|\| \{\}\)\.comment\) return;/);
  assert.match(rc, /\[data-ia="comment"\], \[data-ia="view"\]\.ia-more/);
});

test('a question on something gone opens its thread to read only', () => {
  const ia = src('item-actions.js');
  assert.match(ia, /if \(!acts && opener && !names\[target\] && \(byTarget\[target\] \|\| \[\]\)\.length\) \{/);
  assert.match(ia, /q\('\.ia-p-acts'\)\.hidden = true;/);
  assert.match(ia, /'no longer in the ' \+ words\.work \+ ': ' \+ key/);
});

test('an outcome shown under a note counts as seen once on screen, not only when its panel opens', () => {
  const ia = src('item-actions.js');
  assert.match(ia, /fresh: qs\.filter\(isNew\)\.length \+ \(outcomeNew\(id\) \? 1 : 0\)/);
  assert.match(ia, /seenWhenShown\(old, aside\.getAttribute\('data-target'\)\);/);
  assert.match(ia, /if \(!x\.isIntersecting\) return;\s*shown\.unobserve\(x\.target\);\s*markSeen\(\[\], x\.target\.iaTarget\);/);
  assert.match(ia, /if \(shown\) shown\.observe\(block\);\s*else markSeen\(\[\], id\);/);
});

test('the thread panel opens beside its item when there is room, and never under the top banner', () => {
  const ia = src('item-actions.js');
  assert.match(ia, /opener\.closest\('\[data-accepts\]\[data-target\^="note:"\], \[data-accepts\]\[data-target\^="finding:"\], \[data-accepts\]\[data-target\^="on:"\]'\)/);
  assert.match(ia, /if \(vw - hr - 20 >= w\) \{ left = hr \+ 12;/);
  assert.match(ia, /getPropertyValue\('--conn-h'\)/);
});

// that both bars set --conn-h when they show is checked in the page (live.test.mjs)
test('the banner and the update notice both make room at the top: the page, the sidebar and the pinned headings start below them', () => {
  assert.match(CSS, /html\.rv-conn-on body::before \{[^}]*height: var\(--conn-h, 0px\)/);
  assert.match(CSS, /html\.rv-conn-on \.toc-nav \{ top: calc\(var\(--conn-h, 0px\) \+ 1rem\)/);
  assert.match(CSS, /\.rv-update \{ position: fixed; z-index: 59; top: var\(--banner-h, 0px\)/);
});

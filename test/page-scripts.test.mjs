// The item actions and the progress widget go into the page the server serves,
// after the client script, and not into the error page; plus dead ends found
// walking the page as a reviewer, checked in the client sources. Ported from
// the solution planner's item-actions and progress-widget tests, against the
// stub adapter.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startServer } from '../src/review-server.mjs';
import { CSS } from '../src/ui/css.mjs';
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
const WIDGET = /The review server's progress widget/;
const src = (f) => readFileSync(path.join(HERE, '..', 'src', f), 'utf8');

test('the served page has the item actions and the progress widget after the client', async () => {
  const html = await pageOf(copyFixture());
  assert.ok(html.indexOf(CLIENT) > 0);
  assert.ok(html.indexOf(CLIENT) < html.search(ACTIONS), 'actions come after review-client.js');
  assert.ok(html.indexOf(CLIENT) < html.search(WIDGET), 'widget comes after review-client.js');
  // the question index: its tab, and item-actions' hooks it uses to open a thread and share "new"
  assert.match(html, /id: 'pw-tab-qs'/);
  assert.match(html, /window\.itemActions = \{ open: openThread, isNew: isNew, newOutcomes: newOutcomes, markAllSeen: markAllSeen \}/);
  // "Mark all as read": under the panel's "more" menu, shown only while something is new, and only with item-actions to do it
  assert.match(html, /cls: 'pw-menuitem pw-allread', role: 'menuitem', text: 'Mark all as read'/);
  assert.match(html, /more\.hidden = !canClear;/);
  assert.match(html, /var canClear = Boolean\(nFresh && window\.itemActions && window\.itemActions\.markAllSeen\);/);
  // the menu sits in the panel's head, beside close, and counting new outcomes as well as replies
  assert.match(html, /cls: 'pw-head' \}, \[tabs, more, close, menu\]/);
  assert.match(html, /var nFresh = nNew \+ nOut;/);
  // read marks are the server's, so nothing is kept in this browser
  assert.doesNotMatch(src('item-actions.js') + src('progress-widget.js'), /localStorage\.setItem/);
  assert.match(html, /new CustomEvent\('itemactions:seen'\)/);
  // the pill says how many are left, not which one this is
  assert.ok(html.includes("open.length + ' left to decide' : 'All decided'"));
  assert.ok(!html.includes(" of ' + total + ' to decide"));
});

test('the error page has the client but neither the item actions nor the progress widget', async () => {
  const dir = copyFixture();
  writeFileSync(path.join(dir, 'doc', 'notes.txt'), 'not a note line\n');
  const html = await pageOf(dir);
  assert.match(html, /can't be rendered/);
  assert.ok(html.includes(CLIENT));
  assert.doesNotMatch(html, ACTIONS);
  assert.doesNotMatch(html, WIDGET);
});

test('an overrule with no comment yet opens the note\'s comment box', () => {
  const rc = src('review-client.js');
  assert.match(rc, /if \(v !== 'overrule' \|\| same \|\| \(answers\[id\] \|\| \{\}\)\.comment\) return;/);
  assert.match(rc, /\[data-ia="comment"\], \[data-ia="view"\]\.ia-more/);
});

test('a question on something gone opens by the widget, to read only', () => {
  const ia = src('item-actions.js');
  assert.match(ia, /if \(!acts && opener && !names\[target\] && \(byTarget\[target\] \|\| \[\]\)\.length\) \{/);
  assert.match(ia, /q\('\.ia-p-acts'\)\.hidden = true;/);
  assert.match(ia, /'no longer in the ' \+ words\.work \+ ': ' \+ key/);
  const pw = src('progress-widget.js');
  assert.match(pw, /window\.itemActions\.open\(target, null, pill\)/);
  assert.match(pw, /'something no longer in the ' \+ words\.work/);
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

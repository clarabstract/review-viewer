// The "what changed" view of a ReviewDoc page, drawn by the browser bundle
// from <script id="changes-data">: the control, the strip, the tags and
// boxes on the changed items; only for a ReviewDoc's data (kind "doc").
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { compareDocs } from '../src/doc-diff.mjs';
import { changesTags, renderDoc } from '../src/review-doc.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';

const windows = [];
after(() => { for (const w of windows) w.close(); });

const doc = (items, text = 'Intro.') => ({
  title: 'T',
  sections: [{ key: 'api', title: 'API', text, blocks: [{ block: 'items', items }] }],
});
const item = (id, extra = {}) => ({ kind: 'export', id, title: id, target: { on: id }, ...extra });
const before = doc([item('a', { body: 'Runs one command.' }), item('b', { body: 'Same.' }), item('gone')]);
const now = doc([item('a', { body: 'Runs many commands.' }), item('b', { body: 'Same.' }), item('c')], 'New intro.');
const comparison = {
  ...compareDocs(before, now),
  source: { label: 'Uncommitted changes', oldLabel: 'HEAD', newLabel: 'Working tree' },
};
comparison.items.find((i) => i.id === 'a').breaking = { verdict: 'major', why: 'a1b2c3d changed it' };

const reply = (json) => ({ ok: true, status: 200, json: async () => json });
const commit = { sha: 'a1b2c3d'.padEnd(40, '0'), subject: 'Say one', body: '', author: 'Ann', date: '2026-12-01T10:00:00Z' };

async function open(cfg, { served = true, sources = { sources: [{ id: 'git:HEAD~1', label: 'Last commit (HEAD~1 → working tree)', detail: 'since the last commit' }], custom: true } } = {}) {
  const calls = [];
  const fetch = async (url, opts = {}) => {
    const u = new URL(url, 'http://127.0.0.1:1/');
    calls.push(u.pathname);
    assert.equal(opts.headers['X-Review-Token'], 'tok');
    if (u.pathname === '/api/events') return new Promise(() => {});
    if (u.pathname === '/api/state') return reply({ version: 'v1' });
    if (u.pathname === '/api/changes/sources') return reply(sources);
    if (u.pathname === '/api/commits') return reply({ commits: Object.fromEntries(u.searchParams.get('refs').split(',').filter((r) => ['HEAD', 'HEAD~1', 'a1b2c3d'].includes(r)).map((r) => [r, commit])) });
    throw new Error(`unexpected ${u.pathname}`);
  };
  const html = renderDoc(now, { bodyEnd: changesTags(cfg) });
  const page = loadPage(html, { url: 'http://127.0.0.1:1/?token=tok', fetch, before: (w) => { if (served) w.REVIEW_SERVER = { error: false }; } });
  windows.push(page.w);
  if (served) {
    // the control lists its sources, and a commit it names has been looked up
    await waitFor(() => calls.includes('/api/changes/sources') && page.d.querySelector('.chg-ctl .chg-note'), { message: 'the control never got its sources' });
    if (cfg.comparison || cfg.error) await waitFor(() => page.d.querySelector('.chg-strip'), { message: 'the strip never showed' });
    if (cfg.source && cfg.comparison) await waitFor(() => (page.d.querySelector('#chg-source')?.title || '').includes('\n'), { message: 'the commit was never looked up' });
  } else await settle(50); // a static copy calls nothing: there is nothing to wait for but the first draw
  return { ...page, calls, navigations: () => page.errors.filter((e) => /navigation/i.test(String(e.message))).length };
}
const tagsOf = (n) => [...n.querySelectorAll('button.chg-tag')].map((b) => b.textContent);

test('the control is in the sidebar, lists what to compare with, and names the commits in tooltips', async () => {
  const p = await open({ mode: 'server', source: 'git:HEAD~1', comparison });
  assert.deepEqual(p.errors.filter((e) => !/navigation/i.test(String(e.message))), []);
  const ctl = p.d.querySelector('.chg-slot .chg-ctl');
  assert.equal(ctl.getAttribute('aria-label'), 'Changes');
  assert.deepEqual([...ctl.children].map((n) => n.tagName + (n.id ? `#${n.id}` : '')), ['LABEL', 'SELECT#chg-source', 'BUTTON', 'INPUT#chg-custom', 'BUTTON', 'P']);
  const sel = ctl.querySelector('select');
  assert.deepEqual([...sel.options].map((o) => o.textContent), ['Off', 'Last commit (HEAD~1 → working tree)']);
  assert.equal(sel.value, 'git:HEAD~1');
  assert.match(sel.options[1].title, /^HEAD~1: Say one\nAnn, /, 'the commit named in the label');
  assert.equal(sel.title, sel.options[1].title);
  assert.equal(ctl.querySelector('input').value, 'HEAD~1');
  assert.equal(ctl.querySelector('button').getAttribute('aria-pressed'), 'false');
});

test('Compare goes to the typed commit, and an empty box says what to type', async () => {
  const p = await open({ mode: 'server', source: null, comparison: null });
  const ctl = p.d.querySelector('.chg-ctl');
  assert.equal(ctl.querySelector('[aria-pressed]'), null, 'no Changed only without a comparison');
  const compare = [...ctl.querySelectorAll('button')].find((b) => b.textContent === 'Compare');
  compare.click();
  await waitFor(() => ctl.querySelector('.chg-note')?.textContent, { message: 'the hint never showed' });
  assert.equal(ctl.querySelector('.chg-note').textContent, 'Type a commit, a branch, or a range such as HEAD~3..HEAD.');
  assert.equal(p.navigations(), 0);
  const input = ctl.querySelector('input');
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, 'main');
  input.dispatchEvent(new p.w.Event('input', { bubbles: true }));
  await waitFor(() => input.value === 'main', { message: 'the box never took the text' });
  await settle(0); // React's own flush of the typed text
  input.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await waitFor(() => p.navigations() >= 1, { message: 'Enter never went' });
  assert.equal(p.navigations(), 1, 'Enter goes');
  assert.equal(p.d.querySelector('.chg-strip'), null, 'nothing to show without a comparison');
});

test('the strip lists what changed; the changed item has its tags, and the tag opens what changed', async () => {
  const p = await open({ mode: 'server', source: 'git:HEAD~1', comparison });
  const strip = p.d.querySelector('main > [data-rv-mount] > .chg-strip#changes');
  assert.ok(strip, 'first in main');
  assert.equal(p.d.querySelector('main').firstElementChild.contains(strip), true);
  assert.deepEqual([...strip.querySelectorAll('li')].map((li) => li.textContent), ['~ a', '+ c', '− gone', '~ API (section)']);
  assert.equal(strip.querySelector('li a').getAttribute('href'), '#export-a');
  assert.match(strip.querySelector('.chg-meta').textContent, /^Uncommitted changes \(HEAD → Working tree\)\. 1 added, 1 changed, 1 removed\.$/);
  assert.deepEqual([...strip.querySelectorAll('.git-ref')].map((n) => n.textContent), ['HEAD'], 'HEAD alone counts where commits are compared');

  const a = p.d.getElementById('export-a');
  assert.ok(a.classList.contains('chg') && a.classList.contains('chg-changed'));
  assert.deepEqual(tagsOf(a), ['~ changed', 'breaking']);
  assert.ok(a.querySelector('.doc-head').contains(a.querySelector('.chg-tag')), 'in the head');
  assert.deepEqual(tagsOf(p.d.getElementById('export-c')), ['+ added']);
  assert.ok(p.d.getElementById('export-c').classList.contains('chg-added'));
  assert.deepEqual(tagsOf(p.d.getElementById('export-b')), []);
  const section = p.d.getElementById('section-api');
  assert.ok(section.classList.contains('chg-changed') && section.classList.contains('chg-has'), 'the section is marked');
  assert.deepEqual(tagsOf(section.querySelector('h2')), ['~ changed']);

  const box = () => a.querySelector('.chg-box');
  assert.equal(box().hidden, true);
  const [tag, verdict] = a.querySelectorAll('.chg-tag');
  tag.click();
  await waitFor(() => !box().hidden, { message: 'the box never opened' });
  assert.equal(box().hidden, false);
  assert.equal(tag.getAttribute('aria-expanded'), 'true');
  assert.deepEqual([...box().querySelectorAll('dt')].map((n) => n.textContent), ['For callers', 'Text']);
  assert.match(box().querySelector('dd').textContent, /^Breaks callers: a1b2c3d changed it$/);
  assert.equal(box().querySelector('dd .git-ref').textContent, 'a1b2c3d', 'commits in the text are marked too');
  assert.equal(box().querySelector('ins.chg-ins').textContent, 'many commands.');
  assert.equal(box().querySelector('del.chg-del').textContent, 'one command.');
  verdict.click();
  await waitFor(() => box().hidden, { message: 'the box never closed' });
  assert.equal(box().hidden, true, 'the verdict tag opens and closes it too');
});

test('Changed only hides the rest and keeps itself in the address', async () => {
  const p = await open({ mode: 'server', source: 'git:HEAD~1', comparison });
  const root = p.d.documentElement;
  const btn = p.d.querySelector('.chg-ctl [aria-pressed]');
  btn.click();
  await waitFor(() => root.classList.contains('chg-only'), { message: 'Changed only never took' });
  assert.ok(root.classList.contains('chg-only'));
  assert.equal(btn.getAttribute('aria-pressed'), 'true');
  assert.equal(p.w.location.search, '?token=tok&only=1');
  btn.click();
  await waitFor(() => !root.classList.contains('chg-only'), { message: 'Changed only never went' });
  assert.ok(!root.classList.contains('chg-only'));
  assert.equal(p.w.location.search, '?token=tok');
});

test('a page opened with only=1 starts with the rest hidden', async () => {
  const html = renderDoc(now, { bodyEnd: changesTags({ mode: 'static', source: 'x', comparison }) });
  const page = loadPage(html, { url: 'http://127.0.0.1:1/?only=1' });
  windows.push(page.w);
  await waitFor(() => page.d.documentElement.classList.contains('chg-only'), { message: 'the page never started with the rest hidden' });
  assert.ok(page.d.documentElement.classList.contains('chg-only'));
});

test('a static copy has the strip and the tags but no control and no server calls', async () => {
  const p = await open({ mode: 'static', source: 'x', comparison }, { served: false });
  assert.ok(p.d.querySelector('.chg-strip'));
  assert.deepEqual(tagsOf(p.d.getElementById('export-a')), ['~ changed', 'breaking']);
  assert.equal(p.d.querySelector('.chg-ctl'), null);
  assert.deepEqual(p.calls, []);
  assert.equal(p.d.querySelectorAll('.git-ref').length, 0, 'no commits are looked up without a server');
});

test('a failed comparison shows its problem and the control still lists sources; nothing to compare says so', async () => {
  const p = await open({ mode: 'server', source: 'git:nope', comparison: null, error: 'Unknown revision nope' }, { sources: { sources: [], custom: false, note: 'This folder is not a repository.' } });
  assert.equal(p.d.querySelector('.chg-strip .chg-problem').textContent, 'Unknown revision nope');
  assert.equal(p.d.querySelector('.chg-note').textContent, 'This folder is not a repository.');
  const sel = p.d.querySelector('#chg-source');
  assert.equal(sel.disabled, true);
  assert.deepEqual([...sel.options].map((o) => o.value), ['', 'git:nope'], 'the source in use stays listed');
});

test('the planner\'s changes data (no kind) is left to its own script', async () => {
  const html = renderDoc(now, { bodyEnd: '<script type="application/json" id="changes-data">{"mode":"server","source":null,"error":null,"comparison":null}</script>' });
  const page = loadPage(html, { fetch: async () => reply({}), before: (w) => { w.REVIEW_SERVER = { error: false }; } });
  windows.push(page.w);
  await settle(50);
  assert.equal(page.d.querySelector('.chg-ctl'), null);
  assert.equal(page.d.querySelector('.chg-strip'), null);
  assert.equal(page.d.querySelector('.chg-slot').childElementCount, 0);
});

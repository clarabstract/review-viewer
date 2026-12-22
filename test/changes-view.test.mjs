// The "what changed" view of a ReviewDoc page, drawn by the browser bundle
// from <script id="changes-data">: the control, the strip, the tags and
// boxes on the changed items; only for a ReviewDoc's data (kind "doc"). The
// served page asks a stand-in GraphQL server (the real schema and resolvers)
// for what to compare with (changeSources) and for the commits it names.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { layoutGrid, mapDiagram } from '../src/diagrams.mjs';
import { CommandError } from '../src/command-error.mjs';
import { compareDocs } from '../src/doc-diff.mjs';
import { changesTags, renderDoc } from '../src/review-doc.mjs';
import { isGraphql, standInGraphql } from './stand-in-graphql.mjs';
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

async function open(cfg, { served = true, sources = { sources: [{ id: 'git:HEAD~1', label: 'Last commit (HEAD~1 → working tree)', detail: 'since the last commit' }], custom: true }, visit = { since: null, changed: false, first: true }, changes = () => comparison, search = '' } = {}) {
  const calls = []; // what was asked of the server: each GraphQL operation's name, else the path
  const gql = standInGraphql(() => ({ version: 'v1' }), {
    changeSources: () => {
      if (!sources) throw new CommandError('UNAVAILABLE', 'No sources');
      return { repo: true, ...sources };
    },
    commands: { visit: ({ page }) => { calls.push(`visit ${page}`); return visit; } },
    queries: { versions: async () => [{ sha: commit.sha, date: commit.date, subject: commit.subject }], changes: async (source, page) => { calls.push(`changes ${source} ${page}`); return changes(source); }, commits: async (refs) => Object.fromEntries(refs.filter((r) => ['HEAD', 'HEAD~1', 'a1b2c3d'].includes(r)).map((r) => [r, commit])) },
  });
  const fetch = async (url, opts = {}) => {
    const u = new URL(url, 'http://127.0.0.1:1/');
    calls.push(isGraphql(url) ? JSON.parse(opts.body).operationName : u.pathname);
    if (isGraphql(url)) return gql.answer(opts);
    throw new Error(`unexpected ${u.pathname}`);
  };
  // the server draws a comparison because the address asks for it
  const address = search || (served && cfg.source ? `?changes=${cfg.source}` : '');
  const html = renderDoc(now, { bodyEnd: changesTags(cfg) });
  const page = loadPage(html, { url: `http://127.0.0.1:1/${address}`, fetch, before: (w) => { if (served) w.REVIEW_SERVER = { error: false, version: 'v1' }; } });
  windows.push(page.w);
  if (served) {
    // the control lists its sources, and a commit it names has been looked up
    await waitFor(() => calls.includes('ChangeSources') && calls.includes('visit v1') && page.d.querySelector('.chg-opt small'), { message: 'the control never got its sources' });
    if (cfg.comparison || cfg.error) await waitFor(() => page.d.querySelector('.chg-strip'), { message: 'the strip never showed' });
  } else await waitFor(() => page.d.querySelector('.chg-strip'), { message: 'the strip never showed' }); // a static copy asks a server nothing
  return { ...page, calls, navigations: () => page.errors.filter((e) => /navigation/i.test(String(e.message))).length };
}
// with Changed only, what did not change is gone from view
const restHidden = (p) => p.d.getElementById('export-b').hidden;
const tagsOf = (n) => [...n.querySelectorAll('button.chg-tag')].map((b) => b.textContent);

const radio = (p, value) => p.d.querySelector(`.chg-opt input[value="${value}"]`);
const note = (p, value) => radio(p, value).closest('label').querySelector('small')?.textContent ?? '';
const changesAsked = (p) => p.calls.filter((c) => c.startsWith('changes '));

test('the control is in the sidebar: four choices, the last visit chosen, and no commit on show until Pick a version is', async () => {
  const p = await open({ mode: 'server', source: null, comparison: null });
  assert.deepEqual(p.errors, []);
  const ctl = p.d.querySelector('.chg-slot .chg-ctl');
  assert.equal(ctl.getAttribute('aria-label'), 'Changes');
  assert.deepEqual([...ctl.querySelectorAll('.chg-opt > span')].map((n) => n.firstChild.textContent), ['Since my last visit', 'Last update', 'Pick a version', 'Off']);
  assert.equal(radio(p, 'last-visit').checked, true);
  assert.equal(ctl.querySelector('.chg-pick'), null);
  assert.equal(note(p, 'last-update'), 'Last commit (HEAD~1 → working tree)', 'what the last update is');
  radio(p, 'pick').click();
  await waitFor(() => ctl.querySelector('.chg-pick li'), { message: 'the versions never came' });
  assert.equal(ctl.querySelector('.chg-pick li').textContent, 'a1b2c3d Say one');
  assert.deepEqual(changesAsked(p), [], 'opening it compares nothing');
  assert.equal(p.w.location.search, '?changes=pick');
});

test('a first visit and one with nothing new say so, ask for no comparison and mark nothing', async () => {
  const first = await open({ mode: 'server', source: null, comparison: null });
  await waitFor(() => note(first, 'last-visit') === 'This is your first visit: nothing to compare with yet.', { message: 'it never said so' });
  const same = await open({ mode: 'server', source: null, comparison: null }, { visit: { since: '2026-12-01T10:00:00Z', changed: false, first: false } });
  await waitFor(() => /^Nothing has changed since .*2026/.test(note(same, 'last-visit')), { message: 'it never said so' });
  for (const p of [first, same]) {
    assert.deepEqual(changesAsked(p), []);
    assert.equal(p.d.querySelector('.chg, .chg-strip'), null);
  }
});

test('a last visit the files changed since is compared without asking for it', async () => {
  const p = await open({ mode: 'server', source: null, comparison: null }, { visit: { since: '2026-12-01T10:00:00Z', changed: true, first: false } });
  await waitFor(() => p.d.querySelector('.chg-strip'), { message: 'the strip never showed' });
  assert.deepEqual(changesAsked(p), ['changes last-visit v1'], 'for the version the page shows');
  assert.deepEqual(tagsOf(p.d.getElementById('export-a')), ['• changed', 'breaking']);
  assert.match(note(p, 'last-visit'), /^You were last here /);
});

test('switching swaps the marks in place, keeps the choice in the address, and Off takes every one off', async () => {
  const other = { items: [{ key: 'export:b', id: 'b', dom: 'export-b', title: 'b', change: 'changed', fields: [] }], gone: [], sections: [], counts: { added: 0, changed: 1, removed: 0 } };
  const p = await open({ mode: 'server', source: 'git:HEAD~1', comparison }, { changes: () => other, search: '?changes=git:HEAD~1&only=1' });
  const a = p.d.getElementById('export-a');
  const b = p.d.getElementById('export-b');
  assert.equal(radio(p, 'pick').checked, true);
  assert.equal(restHidden(p), true);
  radio(p, 'last-update').click();
  await waitFor(() => tagsOf(b).length, { message: 'the other comparison never showed' });
  assert.equal(p.w.location.search, '?changes=last-update', 'Changed only goes with the comparison it was for');
  assert.deepEqual(tagsOf(a), []);
  assert.ok(!a.classList.contains('chg'));
  radio(p, 'off').click();
  await waitFor(() => !p.d.querySelector('.chg-strip'), { message: 'the strip never went' });
  assert.equal(p.d.querySelector('main .chg, main .chg-has, main .chg-host, main .chg-box, main .chg-changed'), null);
  assert.equal(restHidden(p), false);
  assert.equal(p.w.location.search, '?changes=off');
  assert.equal(p.navigations(), 0);
  // back to the one the page came with: it has it already
  radio(p, 'last-visit').click();
  await waitFor(() => p.w.location.search === '', { message: 'the address never took it' });
  assert.deepEqual(changesAsked(p), ['changes last-update v1']);
});

test('Pick a version with nothing picked takes the old marks off, and so does an address that says so', async () => {
  const p = await open({ mode: 'server', source: 'last-update', comparison }, { search: '?changes=last-update' });
  assert.ok(p.d.querySelector('.chg-strip'));
  radio(p, 'pick').click();
  await waitFor(() => !p.d.querySelector('.chg-strip, main .chg'), { message: 'the old marks stayed' });
  const q = await open({ mode: 'server', source: 'pick', comparison: null }, { search: '?changes=pick' });
  assert.equal(radio(q, 'pick').checked, true);
  assert.ok(q.d.querySelector('#chg-custom'));
  assert.deepEqual([...changesAsked(p), ...changesAsked(q)], []);
});

test('Back makes the marks what the address says', async () => {
  const p = await open({ mode: 'server', source: 'last-update', comparison }, { search: '?changes=last-update' });
  p.w.history.pushState(null, '', '#export-b'); // a link in the page
  radio(p, 'off').click();
  await waitFor(() => !p.d.querySelector('.chg-strip'), { message: 'the strip never went' });
  p.w.history.back();
  await waitFor(() => p.d.querySelector('.chg-strip'), { message: 'the marks never came back' });
  assert.equal(p.w.location.search, '?changes=last-update');
  assert.equal(radio(p, 'last-update').checked, true);
  p.w.history.forward();
  await waitFor(() => !p.d.querySelector('.chg-strip'), { message: 'Forward left the marks' });
  assert.equal(radio(p, 'off').checked, true);
});

test('Last update names the update on show: the one the address asks for, and none when there is no such one', async () => {
  const sources = { repo: true, sources: [{ id: 'draft', label: 'Drafts against approved files' }, { id: 'uncommitted', label: 'Uncommitted changes' }], custom: true };
  const p = await open({ mode: 'server', source: 'uncommitted', comparison }, { sources, search: '?changes=uncommitted' });
  await waitFor(() => !['', 'Checking…'].includes(note(p, 'last-update')), { message: 'never named' });
  assert.equal(note(p, 'last-update'), 'Uncommitted changes');
  const gone = await open({ mode: 'server', source: 'revision', comparison: null, error: 'There is no revision to compare with' }, { sources, search: '?changes=revision' });
  assert.equal(note(gone, 'last-update'), '');
});

test('a change during a first visit is not called a visit before', async () => {
  const p = await open({ mode: 'server', source: null, comparison: null }, { visit: { since: '2026-12-01T10:00:00Z', changed: true, first: true } });
  await waitFor(() => note(p, 'last-visit'), { message: 'it said nothing' });
  assert.equal(note(p, 'last-visit'), 'This is your first visit: what changed since you first opened the page.');
});

test('a typed commit is compared on Enter; an empty box offers nothing to press', async () => {
  const p = await open({ mode: 'server', source: 'off', comparison: null });
  radio(p, 'pick').click();
  const input = await waitFor(() => p.d.querySelector('#chg-custom'), { message: 'the box never showed' });
  const compare = [...p.d.querySelectorAll('.chg-pick button')].find((x) => x.textContent === 'Compare');
  assert.equal(compare.disabled, true);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, 'main');
  input.dispatchEvent(new p.w.Event('input', { bubbles: true }));
  await waitFor(() => !compare.disabled, { message: 'the box never took the text' });
  input.form.requestSubmit(); // what Enter in it does
  await waitFor(() => p.d.querySelector('.chg-strip'), { message: 'the comparison never showed' });
  assert.deepEqual(changesAsked(p), ['changes git:main v1']);
  assert.equal(p.navigations(), 0);
});

test('a comparison the server refuses says why where it was chosen, and marks nothing', async () => {
  const p = await open({ mode: 'server', source: 'git:HEAD~1', comparison }, { changes: () => { throw new CommandError('BAD_INPUT', 'Nothing there'); } });
  radio(p, 'last-update').click();
  await waitFor(() => p.d.querySelector('.chg-ctl .chg-problem'), { message: 'the reason never showed' });
  assert.equal(p.d.querySelector('.chg-ctl .chg-problem').textContent, 'Nothing there');
  await waitFor(() => !p.d.querySelector('main .chg'), { message: 'the old marks stayed' });
});

test('the strip lists what changed; the changed item has its tags, and the tag opens what changed', async () => {
  const p = await open({ mode: 'server', source: 'git:HEAD~1', comparison });
  const strip = p.d.querySelector('main > .chg-strip#changes');
  assert.ok(strip, 'first in main');
  assert.equal(p.d.querySelector('main').firstElementChild, strip);
  assert.deepEqual([...strip.querySelectorAll('li')].map((li) => li.textContent), ['• a changed', '+ c added', '− gone removed', '• A section changed: API']);
  assert.equal(strip.querySelector('li a').getAttribute('href'), '#export-a');
  assert.match(strip.querySelector('.chg-meta').textContent, /^Uncommitted changes \(HEAD → Working tree\) · 1 added, 1 changed, 1 removed\.$/);
  await waitFor(() => strip.querySelector('.git-ref'), { message: 'the commit was never marked' });
  assert.deepEqual([...strip.querySelectorAll('.git-ref')].map((n) => n.textContent), ['HEAD'], 'HEAD alone counts where commits are compared');

  const a = p.d.getElementById('export-a');
  assert.ok(a.classList.contains('chg') && a.classList.contains('chg-changed'));
  assert.deepEqual(tagsOf(a), ['• changed', 'breaking']);
  assert.ok(a.querySelector('.doc-head').contains(a.querySelector('.chg-tag')), 'in the head');
  // with the item's own tags at the right edge, not between the title and the actions
  const tagHost = a.querySelector('.chg-tag').parentElement;
  assert.ok(tagHost.matches('.doc-head > .chg-host'));
  // the host is display: contents, so the tags themselves take the order
  for (const t of a.querySelectorAll('.chg-tag')) assert.equal(p.w.getComputedStyle(t).order, '10');
  assert.deepEqual(tagsOf(p.d.getElementById('export-c')), ['+ added']);
  assert.ok(p.d.getElementById('export-c').classList.contains('chg-added'));
  assert.deepEqual(tagsOf(p.d.getElementById('export-b')), []);
  const section = p.d.getElementById('section-api');
  assert.ok(section.classList.contains('chg-changed') && section.classList.contains('chg-has'), 'the section is marked');
  assert.deepEqual(tagsOf(section.querySelector('h2')), ['• changed']);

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
  assert.equal(tag.getAttribute('aria-label'), 'changed: what changed?');
  verdict.click();
  await waitFor(() => box().hidden, { message: 'the box never closed' });
  assert.equal(box().hidden, true, 'the verdict tag opens and closes it too');
  tag.click();
  await waitFor(() => !box().hidden, { message: 'the box never opened again' });
  p.d.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await waitFor(() => box().hidden, { message: 'Escape never closed the box' });
  assert.equal(p.d.activeElement, tag, 'focus back on the tag');
});

test('Changed only hides the rest and keeps itself in the address', async () => {
  const p = await open({ mode: 'server', source: 'git:HEAD~1', comparison });
  const btn = p.d.querySelector('.chg-ctl > [aria-pressed]');
  btn.click();
  await waitFor(() => restHidden(p), { message: 'Changed only never took' });
  assert.equal(p.d.getElementById('export-a').hidden, false);
  assert.equal(btn.getAttribute('aria-pressed'), 'true');
  assert.equal(new URLSearchParams(p.w.location.search).get('only'), '1');
  btn.click();
  await waitFor(() => !restHidden(p), { message: 'Changed only never went' });
  assert.equal(new URLSearchParams(p.w.location.search).get('only'), null);
});

test('a page opened with only=1 starts with the rest hidden', async () => {
  const html = renderDoc(now, { bodyEnd: changesTags({ mode: 'static', source: 'x', comparison }) });
  const page = loadPage(html, { url: 'http://127.0.0.1:1/?only=1' });
  windows.push(page.w);
  await waitFor(() => restHidden(page), { message: 'the page never started with the rest hidden' });
});

test('a static copy has the strip and the tags but no control and no server calls', async () => {
  const p = await open({ mode: 'static', source: 'x', comparison }, { served: false });
  assert.ok(p.d.querySelector('.chg-strip'));
  assert.deepEqual(tagsOf(p.d.getElementById('export-a')), ['• changed', 'breaking']);
  assert.equal(p.d.querySelector('.chg-ctl'), null);
  assert.deepEqual(p.calls, []);
  assert.equal(p.d.querySelectorAll('.git-ref').length, 0, 'no commits are looked up without a server');
});

test('a failed comparison shows its problem and the control still lists sources; nothing to compare says so', async () => {
  const p = await open({ mode: 'server', source: 'git:nope', comparison: null, error: 'Unknown revision nope' }, { sources: { sources: [], custom: false, note: 'This folder is not a repository.' } });
  assert.equal(p.d.querySelector('.chg-strip .chg-problem').textContent, 'Unknown revision nope');
  assert.equal(note(p, 'last-update'), 'This folder is not a repository.');
  assert.equal(radio(p, 'last-update').disabled, true);
  assert.equal(radio(p, 'pick').checked, true, 'the choice in use stays chosen');
});

test('a list of sources that could not be read says so, and the control stays', async () => {
  const p = await open({ mode: 'server', source: null, comparison: null }, { sources: null });
  await waitFor(() => note(p, 'last-update') === 'Could not list what to compare with.', { message: 'it never said so' });
  assert.equal(radio(p, 'last-update').disabled, true);
  assert.equal(radio(p, 'off').disabled, false);
});

test('changes data of another kind (no kind) is left alone', async () => {
  const html = renderDoc(now, { bodyEnd: '<script type="application/json" id="changes-data">{"mode":"server","source":null,"error":null,"comparison":null}</script>' });
  const page = loadPage(html, { fetch: async () => reply({}), before: (w) => { w.REVIEW_SERVER = { error: false }; } });
  windows.push(page.w);
  await settle(50);
  assert.equal(page.d.querySelector('.chg-ctl'), null);
  assert.equal(page.d.querySelector('.chg-strip'), null);
  assert.equal(page.d.querySelector('.chg-slot').childElementCount, 0);
});

// ---- Nested entries, notices, section and block rows, redrawn maps ----------------

const rich = {
  title: 'T',
  sections: [
    { key: 'api', title: 'API', text: 'Intro.', blocks: [
      { block: 'items', items: [item('a', { body: 'Runs.' })] },
      { block: 'prose', text: 'Prose.', dom: 'api-prose' },
      { block: 'diagram', dom: 'api-map', diagram: { kind: 'map', layers: [[{ id: 'x', label: 'X' }]], conns: [] } },
    ] },
    { key: 'other', title: 'Other', text: 'Same.', blocks: [] },
  ],
};
const richCmp = (extra = {}) => ({
  items: [{
    key: 'export:a', id: 'a', dom: 'export-a', section: 'api', title: 'a', code: false, change: 'changed',
    fields: [{ label: 'Steps', words: [['=', 'Was'], ['+', 'now']], sub: [
      { t: 'First', words: [['-', 'old'], ['+', 'new']], sub: [{ t: 'Deeper' }] },
      { t: 'Second' },
    ] }, { label: 'Only nested', sub: [{ t: 'Alone' }] }],
  }],
  gone: [],
  sections: [{ key: 'other', dom: 'section-other', title: 'Other', change: 'changed', fields: [{ label: 'Notes', words: [['+', 'extra']], sub: [{ t: 'in section' }] }] }],
  blocks: [{ key: 'api-prose', dom: 'api-prose', title: 'The prose', change: 'changed', fields: [{ label: 'Text', sub: [{ t: 'Line', words: [['+', 'added']] }] }] },
    { key: 'api-map', dom: 'api-map', change: 'added', fields: [] },
    { key: 'was', title: 'Taken out', change: 'removed', fields: [] }],
  counts: { added: 0, changed: 1, removed: 0 },
  ...extra,
});
async function openRich(comparison) {
  const cfg = { mode: 'static', source: 'x', comparison };
  const page = loadPage(renderDoc(rich, { bodyEnd: changesTags(cfg) }), { url: 'http://127.0.0.1:1/' });
  windows.push(page.w);
  await waitFor(() => page.d.querySelector('.chg-strip'), { message: 'the strip never showed' });
  return page;
}
const opened = async (p, node) => {
  node.querySelector('.chg-tag').click();
  await waitFor(() => !node.querySelector('.chg-box').hidden, { message: 'the box never opened' });
};

test('a field with nested entries lists them under its words, at any depth, or alone', async () => {
  const p = await openRich(richCmp());
  const a = p.d.getElementById('export-a');
  await opened(p, a);
  const dds = [...a.querySelectorAll('.chg-box dd')];
  assert.equal(dds[0].querySelector(':scope > .chg-words').textContent, 'Was now');
  const top = [...dds[0].querySelectorAll(':scope > ul.chg-sub > li')];
  assert.deepEqual(top.map((li) => li.firstChild.textContent), ['First', 'Second']);
  assert.equal(top[0].querySelector(':scope > .chg-words ins').textContent, 'new');
  assert.equal(top[0].querySelector(':scope > .chg-words del').textContent, 'old');
  assert.equal(top[0].querySelector(':scope > ul.chg-sub > li').textContent, 'Deeper');
  assert.equal(dds[1].querySelector('.chg-words'), null, 'no words, only the list');
  assert.equal(dds[1].querySelector('ul.chg-sub li').textContent, 'Alone');
});

test('a notice is in the strip\'s footnote after the tallies', async () => {
  const p = await openRich(richCmp({ notice: 'New document: everything is new.' }));
  assert.match(p.d.querySelector('.chg-strip .chg-meta').textContent, /0 added, 1 changed, 0 removed\. New document: everything is new\.$/);
});

test('section rows have tag and box with nested entries, and are listed in the strip', async () => {
  const p = await openRich(richCmp());
  const section = p.d.getElementById('section-other');
  assert.ok(section.classList.contains('chg-has'));
  await opened(p, section);
  assert.equal(section.querySelector('.chg-box ul.chg-sub li').textContent, 'in section');
  const lis = [...p.d.querySelectorAll('.chg-strip li')].map((li) => li.textContent);
  assert.ok(lis.includes('• A section changed: Other'));
});

test('block rows mark the block, lead it with a tag, open a box, and are listed; a removed one is listed unlinked', async () => {
  const p = await openRich(richCmp());
  const prose = p.d.getElementById('api-prose');
  assert.ok(prose.classList.contains('chg-block-changed') && prose.classList.contains('chg-has'));
  assert.ok(p.d.getElementById('section-api').classList.contains('chg-has'));
  assert.equal(prose.firstElementChild.querySelector('.chg-tag').textContent, '• changed', 'the tag leads the block');
  assert.equal(prose.querySelector('.chg-box').hidden, true);
  await opened(p, prose);
  assert.equal(prose.querySelector('.chg-box dd ul.chg-sub li').textContent, 'Line: added');
  const added = p.d.getElementById('api-map');
  assert.ok(added.classList.contains('chg-block-added'));
  assert.equal(added.querySelector('.chg-box'), null, 'an added block has no box');
  const lis = [...p.d.querySelectorAll('.chg-strip li')];
  const byText = (t) => lis.find((li) => li.textContent === t);
  assert.equal(byText('• The prose changed').querySelector('a').getAttribute('href'), '#api-prose');
  assert.equal(byText('+ A block was added').querySelector('a').getAttribute('href'), '#api-map');
  assert.equal(byText('− Taken out was removed').querySelector('a'), null);
});

test('cmp.maps[dom] is drawn in the place of the diagram in that element', async () => {
  const map = mapDiagram(layoutGrid([[{ id: 'gone-box' }]], []), { id: 'api-map', componentsByKey: new Map([['gone-box', { action: 'build' }]]), noteCount: () => 0 });
  const p = await openRich(richCmp({ maps: { 'api-map': map, nowhere: map } }));
  const drawn = p.d.getElementById('api-map').querySelectorAll('.diagram');
  assert.equal(drawn.length, 1);
  assert.ok(drawn[0].classList.contains('chg-ghostmap'));
  assert.equal(drawn[0].querySelector('a.box .box-key').textContent, 'gone-box');
  assert.equal(p.d.querySelectorAll('.chg-ghostmap').length, 1, 'a dom with no element is skipped');
});

test('rows say their kind and reason, and counts.text words the tally', async () => {
  const cmp = richCmp({ counts: { added: 0, changed: 1, removed: 0, text: '1 export changed, 1 story change' } });
  cmp.items[0].kind = 'export';
  cmp.items[0].summary = 'steps changed';
  const p = await openRich(cmp);
  const li = p.d.querySelector('.chg-strip li');
  assert.equal(li.querySelector('.chg-sum').textContent, ': steps changed');
  assert.equal(li.textContent, '• Export a changed: steps changed');
  assert.match(p.d.querySelector('.chg-strip .chg-meta').textContent, /^1 export changed, 1 story change\.$/);
});

test('a changed item whose cases changed opens on them: the changed case shown with its rows, the rest folded', async () => {
  const gk = (name, rows) => ({ kind: 'case', keyword: 'Scenario', name, steps: [{ keyword: 'Given ', text: 'x' }], ...(rows ? { keyword: 'Scenario Outline', examples: [{ header: ['v'], rows }] } : {}) });
  const withCases = {
    title: 'T',
    sections: [{ key: 'api', title: 'API', blocks: [{ block: 'items', items: [item('r', { body: 'Says.', cases: { body: { items: [gk('one'), gk('two'), gk('three', [['1'], ['2']]), gk('four')] } } })] }] }],
  };
  const comparison = {
    items: [{
      key: 'export:r', id: 'r', dom: 'export-r', title: 'r', change: 'changed', fields: [{ label: 'case changed', words: [['=', 'three']] }],
      cases: [{ change: 'changed', label: 'Scenario Outline: three', tables: [{ label: 'Examples', rows: [['=', ['v']], ['-', ['1']], ['+', ['3']], ['=', ['2']]] }] }],
    }],
    gone: [], sections: [], counts: { added: 0, changed: 1, removed: 0 },
  };
  const page = loadPage(renderDoc(withCases, { bodyEnd: changesTags({ mode: 'static', source: 'x', comparison }) }), { url: 'http://127.0.0.1:1/' });
  windows.push(page.w);
  await waitFor(() => page.d.querySelector('.chg-strip'), { message: 'the strip never showed' });
  const r = page.d.getElementById('export-r');
  const fold = r.querySelector(':scope > details[data-cases-fold]');
  assert.equal(fold.open, true, 'the cases fold is open');
  const folds = [...fold.querySelectorAll('details.chg-unchanged')];
  assert.deepEqual(folds.map((d) => d.querySelector('summary').textContent), ['2 unchanged cases', '1 unchanged case']);
  const shown = [...fold.querySelectorAll('section.gk-case')].filter((s) => !s.closest('.chg-unchanged'));
  assert.deepEqual(shown.map((s) => s.querySelector('h5').textContent), ['Scenario Outline: three']);
  await opened(page, r);
  const lines = [...r.querySelectorAll('.chg-box .chg-case .chg-lines li')].map((li) => [li.className, li.textContent]);
  assert.deepEqual(lines, [['op-same', '  | v |'], ['op-del', '− | 1 |'], ['op-add', '+ | 3 |'], ['op-same', '  | 2 |']]);
  assert.match(r.querySelector('.chg-box .chg-case p').textContent, /Scenario Outline: three/);
});

test('the summary row puts its tag beside the summary, not above the page title, and its box after it', async () => {
  const withSummary = { ...rich, summary: 'The gist.', summaryTarget: 'summary' };
  const cmp = richCmp({ blocks: [{ key: 'summary', dom: 'top', title: 'Summary', change: 'changed', fields: [{ label: 'Text', sub: [{ t: 'Line', words: [['+', 'added']] }] }] }] });
  const page = loadPage(renderDoc(withSummary, { bodyEnd: changesTags({ mode: 'static', source: 'x', comparison: cmp }) }), { url: 'http://127.0.0.1:1/' });
  windows.push(page.w);
  await waitFor(() => page.d.querySelector('.chg-strip'), { message: 'the strip never showed' });
  const top = page.d.getElementById('top');
  const summary = top.querySelector('.summary');
  const tag = top.querySelector('.chg-tag');
  assert.equal(tag.textContent, '• changed');
  assert.ok(summary.contains(tag), 'the tag is inside the summary');
  assert.ok(top.firstElementChild !== tag.closest('.chg-host'), 'nothing leads the header');
  assert.equal(top.querySelector('h1').previousElementSibling, null, 'no tag line above the title');
  assert.equal(summary.nextElementSibling.hidden, true, 'the box follows the summary');
  tag.click();
  await waitFor(() => !summary.nextElementSibling.hidden, { message: 'the box never opened' });
});

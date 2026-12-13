// The commits behind the refs a page names: looked up from git by the server,
// (the commits query) and marked on the page by the browser bundle
// (src/ui/GitRefs.jsx).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { fileURLToPath } from 'node:url';
import { describeRefs } from '../src/diff-sources.mjs';
import { startServer } from '../src/review-server.mjs';
import { clientBundleTag } from '../src/client-tag.mjs';
import { query } from './gql.mjs';
import { isGraphql, standInGraphql } from './stand-in-graphql.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';
import adapter from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const temps = [];
const windows = []; // closed at the end, which stops their timers and streams
after(() => {
  for (const w of windows) w.close();
  for (const d of temps) rmSync(d, { recursive: true, force: true });
});
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=Ann Author', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();

function folder({ repo = true } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-refs-'));
  temps.push(dir);
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  if (!repo) return { dir };
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'first');
  const first = git(dir, 'rev-parse', 'HEAD');
  writeFileSync(path.join(dir, 'doc', 'notes.txt'), 'a: one\n');
  git(dir, 'commit', '-qam', 'Say <b>one</b>\n\nBecause it was two.');
  git(dir, 'tag', '-a', 'v1.2', '-m', 'the tag, not the commit');
  return { dir, first, second: git(dir, 'rev-parse', 'HEAD') };
}

test('a ref is described by its commit; one that names nothing, or is hostile, is left out', async () => {
  const { dir, first, second } = folder();
  git(dir, 'branch', 'deadbee'); // spelled like a hash
  const got = await describeRefs(dir, [second.slice(0, 7), 'HEAD', 'HEAD~1', 'v1.2', 'v9.9', 'deadbee', 'abcdef1', '--output=x', 'HEAD;x', 'HEAD:doc/notes.txt']);
  assert.deepEqual(Object.keys(got).sort(), [second.slice(0, 7), 'HEAD', 'HEAD~1', 'v1.2'].sort());
  assert.equal(got.HEAD.subject, 'Say <b>one</b>');
  assert.equal(got.HEAD.body, 'Because it was two.');
  assert.equal(got.HEAD.author, 'Ann Author');
  assert.ok(!Number.isNaN(Date.parse(got.HEAD.date)));
  assert.equal(got['HEAD~1'].sha, first);
  assert.equal(got['v1.2'].sha, second);
  assert.deepEqual(await describeRefs(os.tmpdir(), []), {});
});

const COMMITS = 'query Commits($refs: [String!]!) { commits(refs: $refs) { ref sha subject body author date } }';

test('the commits query takes at most 50 refs, and finds nothing outside a repository', async () => {
  const { dir, second } = folder();
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false });
  try {
    const found = await query(s, COMMITS, { refs: ['HEAD', 'nope1'] });
    assert.deepEqual(found.data.commits.map((c) => c.ref), ['HEAD']);
    assert.equal(found.data.commits[0].sha, second);
    assert.equal(found.data.commits[0].subject, 'Say <b>one</b>');
    const many = await query(s, COMMITS, { refs: Array(51).fill('HEAD') });
    assert.equal(many.data, null);
    assert.equal(many.errors[0].extensions.code, 'BAD_INPUT');
    assert.deepEqual((await query(s, COMMITS, { refs: [] })).data, { commits: [] });
    assert.match(await (await fetch(s.url)).text(), /data-git-ref/, 'the page carries what marks them');
  } finally {
    await s.close();
  }
  assert.deepEqual(await describeRefs(folder({ repo: false }).dir, ['HEAD']), {});
});

async function page(body) {
  const asked = [];
  const commit = { sha: 'a1b2c3d'.padEnd(40, '0'), subject: 'Say <b>one</b>', body: 'Why: abcdef1', author: 'Ann', date: '2026-12-01T10:00:00Z' };
  const reply = (json) => ({ ok: true, status: 200, json: async () => json });
  const gql = standInGraphql(() => ({ version: 'v1' }), {
    queries: {
      commits: async (refs) => {
        asked.push(...refs);
        return Object.fromEntries(refs.filter((r) => ['a1b2c3d', 'HEAD', 'v1.2.3'].includes(r)).map((r) => [r, commit]));
      },
    },
  });
  const fetch = async (url, opts) => {
    if (isGraphql(url)) return gql.answer(opts);
    assert.equal(new URL(url, 'http://127.0.0.1:1/').pathname, '/api/state', 'the progress widget still reads the state');
    return reply({ version: 'v1' });
  };
  const html = `<!doctype html><body>${body}${clientBundleTag()}</body>`;
  let ready = false;
  const { w, d, errors } = loadPage(html, { fetch, before: (win) => { win.REVIEW_SERVER = { error: false }; win.reviewPage = { savePlace() {}, jumpTo() {}, restoreScroll() { ready = true; } }; } });
  windows.push(w);
  await waitFor(() => ready, { message: 'the first state was never drawn' });
  // what was asked of the server is marked in the page
  if (asked.length) await waitFor(() => d.querySelector('.git-ref, option[title]'), { message: 'the commits were never marked' });
  assert.deepEqual(errors, []);
  return { w, d, asked, marked: () => [...d.querySelectorAll('.git-ref')].map((n) => n.textContent) };
}

test('the page marks refs it can resolve, leaves the rest, and changes no text', async () => {
  const body = `<main><p id="p">Fixed at <code>a1b2c3d</code>, in v1.2.3. Not abcdef1, #a1b2c3d, x/a1b2c3d, a1b2c3d-0000, 1234567 or GET and HEAD.</p>
    <textarea>a1b2c3d</textarea><section class="chg-strip">HEAD → Working tree, a1b2c3d..a1b2c3d</section></main>`;
  const before = new JSDOM(body).window.document.getElementById('p').textContent;
  const { d, asked, marked } = await page(body);
  assert.deepEqual(marked(), ['a1b2c3d', 'v1.2.3', 'HEAD', 'a1b2c3d', 'a1b2c3d']);
  assert.equal(d.getElementById('p').textContent, before);
  assert.ok(!asked.includes('1234567'));
  assert.equal(new Set(asked).size, asked.length, 'each asked once');
});

test('text that arrives later is marked; hover, tap and Escape show and hide the commit', async () => {
  const { w, d, marked } = await page('<main></main>');
  d.querySelector('main').innerHTML = '<p>Done in a1b2c3d.</p>';
  await waitFor(() => marked().length === 1, { message: 'the commit was never marked' });
  assert.deepEqual(marked(), ['a1b2c3d']);
  const t = d.querySelector('.git-ref');
  const pop = () => d.querySelector('.git-ref-pop:not([hidden])');
  const point = (type, pointerType) => { const e = new w.Event(type, { bubbles: true }); e.pointerType = pointerType; t.dispatchEvent(e); };
  const tap = () => { point('pointerdown', 'touch'); t.focus(); t.click(); };
  point('pointerover', 'mouse');
  await waitFor(pop, { message: 'the commit never showed on hover' });
  assert.equal(pop().querySelector('.git-ref-subject').textContent, 'Say <b>one</b>', 'the message is text, not markup');
  assert.match(pop().querySelector('.git-ref-by').textContent, /^Ann · .*2026/);
  point('pointerout', 'mouse');
  await waitFor(() => pop() === null, { message: 'the commit never hid' });
  assert.equal(pop(), null);
  tap();
  assert.ok(pop(), 'a tap opens it');
  tap();
  assert.equal(pop(), null, 'a second tap closes it');
  tap();
  assert.ok(pop());
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(pop(), null);
  await settle(300);
  assert.equal(d.querySelectorAll('.git-ref-pop .git-ref').length, 0);
});

test('the comparison list says in its tooltip what its commits are', async () => {
  const { d } = await page('<select id="chg-source"><option value="">Off</option><option value="uncommitted">Uncommitted changes (HEAD → working tree)</option></select>');
  assert.match(d.querySelector('option[value=uncommitted]').title, /^HEAD: Say <b>one<\/b>\nAnn, /);
  assert.match(d.getElementById('chg-source').title, /^HEAD: /);
});

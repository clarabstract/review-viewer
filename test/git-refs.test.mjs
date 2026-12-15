// The commits behind the refs a page names: looked up from git by the server,
// (the commits query) and marked on the page by the browser bundle
// (src/ui/GitRefs.jsx).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { describeRefs } from '../src/diff-sources.mjs';
import { renderDoc } from '../src/review-doc.mjs';
import { startServer } from '../src/review-server.mjs';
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

async function page({ doc, state = { version: 'v1' } }) {
  const asked = [];
  const commit = { sha: 'a1b2c3d'.padEnd(40, '0'), subject: 'Say <b>one</b>', body: 'Why: abcdef1', author: 'Ann', date: '2026-12-01T10:00:00Z' };
  const gql = standInGraphql(() => state, {
    queries: {
      commits: async (refs) => {
        asked.push(...refs);
        return Object.fromEntries(refs.filter((r) => ['a1b2c3d', 'HEAD~1', 'v1.2.3'].includes(r)).map((r) => [r, commit]));
      },
    },
  });
  const fetch = async (url, opts) => {
    if (isGraphql(url)) return gql.answer(opts);
    throw new Error(`the page asked for ${new URL(url, 'http://127.0.0.1:1/').pathname}: everything goes through GraphQL`);
  };
  const { w, d, errors } = loadPage(renderDoc(doc), { fetch, before: (win) => { win.REVIEW_SERVER = { error: false }; } });
  windows.push(w);
  await waitFor(() => d.querySelector('.ia-panel'), { message: 'the first state was never drawn' });
  return { w, d, asked, gql, state, errors, marked: () => [...d.querySelectorAll('.git-ref')].map((n) => n.textContent) };
}

test('the page marks refs it can resolve, leaves the rest, and changes no text', async () => {
  const text = 'Fixed at `a1b2c3d`, in v1.2.3 and HEAD~1. Not abcdef1, #a1b2c3d, x/a1b2c3d, a1b2c3d-0000, 1234567 or GET and HEAD.';
  const { d, asked, marked, errors } = await page({ doc: { title: 'Since a1b2c3d', sections: [{ key: 'a', title: 'A', blocks: [{ block: 'prose', text }] }] } });
  await waitFor(() => marked().length > 0, { message: 'the commits were never marked' });
  assert.deepEqual(errors, []);
  assert.deepEqual(marked(), ['a1b2c3d', 'a1b2c3d', 'v1.2.3', 'HEAD~1']);
  assert.equal(d.querySelector('section[id] p').textContent, text.replaceAll('`', ''));
  assert.ok(!asked.includes('1234567'));
  assert.equal(new Set(asked).size, asked.length, 'each asked once');
});

test('commits in highlighted code are elements among its tokens', async () => {
  const text = '// since a1b2c3d, not abcdef1\nconst at = "v1.2.3";';
  const { d, marked, errors } = await page({ doc: { title: 'Code', sections: [{ key: 'a', title: 'A', blocks: [{ block: 'code', text, language: 'javascript' }] }] } });
  await waitFor(() => marked().length > 0, { message: 'the commits were never marked' });
  assert.deepEqual(errors, []);
  assert.deepEqual(marked(), ['a1b2c3d', 'v1.2.3']);
  assert.ok(d.querySelector('.cl > .hljs-comment > .git-ref[tabindex="0"]'));
  assert.deepEqual([...d.querySelectorAll('.doc-pre .cl')].map((l) => l.textContent), text.split('\n'));
});

test('a reply or an outcome the server drew has its commits marked: those looked up at once, the others pushed once they are', async () => {
  const { dir, second } = folder();
  const ref = second.slice(0, 8);
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false });
  const outcome = async () => {
    const r = await query(s, '{ review { answers { target outcomeHtml } } }');
    return r.data.review.answers.find((a) => a.target === 'note:a')?.outcomeHtml ?? '';
  };
  try {
    writeFileSync(path.join(dir, 'doc', 'answers.json'), JSON.stringify([{ note: 'a', comment: 'x', outcome: `Done in ${ref}, not in abcdef1.` }]));
    await waitFor(async () => (await outcome()).includes(`data-git-ref="${ref}"`), { message: 'the commit was never marked' });
    assert.ok(!(await outcome()).includes('data-git-ref="abcdef1"'));
  } finally {
    await s.close();
  }
});

test('text that arrives later is marked; hover, tap and Escape show and hide the commit', async () => {
  const doc = { title: 'A', sections: [{ key: 'a', title: 'A', blocks: [{ block: 'items', items: [{ id: 'a', kind: 'note', title: 'A', target: { note: 'a' }, accepts: ['verdict', 'comment'] }] }] }] };
  const { w, d, marked, gql, state } = await page({ doc });
  assert.deepEqual(marked(), []);
  Object.assign(state, { notes: [{ note: 'a', kind: 'note', name: 'A' }], questions: [{ id: 'q1', note: 'a', text: 'When?', asked: '2026-12-01T10:00:00Z', replied: '2026-12-01T11:00:00Z', status: 'answered', reply: 'Done.', replyHtml: '<p>Done in <span class="git-ref" data-git-ref="a1b2c3d" tabindex="0">a1b2c3d</span>.</p>' }] });
  gql.push();
  await waitFor(() => d.querySelector('.ia-bubble.ia-has'), { message: 'the reply never came' });
  d.querySelector('.ia-bubble.ia-has').click();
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
  assert.ok(!pop());
  tap();
  assert.ok(pop(), 'a tap opens it');
  tap();
  assert.ok(!pop(), 'a second tap closes it');
  tap();
  assert.ok(pop());
  await settle(0); // it listens once it is drawn
  d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!pop(), 'Escape closes it');
  await settle(300);
  assert.equal(d.querySelectorAll('.git-ref-pop .git-ref').length, 0);
});

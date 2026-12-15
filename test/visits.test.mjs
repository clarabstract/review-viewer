// "Since my last visit" (src/review-visits.mjs): what is kept of each
// reviewer's visits, when a new one starts, and the comparison made from it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { docAdapter } from '../src/review-doc.mjs';
import { startServer } from '../src/review-server.mjs';
import { VISITS, VISIT_GAP_MS, lastVisit, recordVisit, versionOf } from '../src/review-visits.mjs';
import { query } from './gql.mjs';
import stub from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const temp = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-visits-'));
  temps.push(dir);
  return dir;
};
const version = (text) => versionOf({ 'doc/notes.txt': text });
const A = version('a: one\n');
const B = version('a: two\n');
const C = version('a: three\n');
const HOUR = VISIT_GAP_MS;
const T = Date.parse('2026-12-01T10:00:00Z');
const at = (ms) => new Date(T + ms).toISOString();

test('a first visit has nothing before it, however often the page is opened', () => {
  const dir = temp();
  assert.deepEqual(recordVisit(dir, 'clara', A, T), { since: null, changed: false, first: true });
  assert.deepEqual(recordVisit(dir, 'clara', A, T + 1000), { since: null, changed: false, first: true });
  assert.equal(lastVisit(dir, dir, 'clara'), null);
  // the files change while she is there: what she saw first is what there is to compare with
  assert.deepEqual(recordVisit(dir, 'clara', B, T + 2000), { since: at(0), changed: true, first: true });
  assert.equal(lastVisit(dir, dir, 'clara').reader.read('doc/notes.txt'), 'a: one\n');
});

test('the visit before stays the baseline through reloads, tabs and changes, until an hour with nothing done', () => {
  const dir = temp();
  recordVisit(dir, 'clara', A, T);
  const next = T + 24 * HOUR;
  const seen = { since: at(0), changed: true, first: false };
  assert.deepEqual(recordVisit(dir, 'clara', B, next), seen);
  assert.deepEqual(recordVisit(dir, 'clara', B, next + 5), seen, 'a second tab or a reload');
  recordVisit(dir, 'clara', null, next + 0.9 * HOUR); // still reading
  assert.deepEqual(recordVisit(dir, 'clara', B, next + 1.8 * HOUR), seen, 'the same visit: she was active in between');
  assert.deepEqual(recordVisit(dir, 'clara', C, next + 1.9 * HOUR), seen, 'a new version during it too');
  assert.equal(lastVisit(dir, dir, 'clara').reader.read('doc/notes.txt'), 'a: one\n');
  assert.deepEqual(recordVisit(dir, 'clara', C, next + 4 * HOUR), { since: new Date(next + 1.9 * HOUR).toISOString(), changed: false, first: false }, 'a new visit, nothing new');
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(path.join(dir, VISITS), 'utf8')).versions), [C.hash], 'what nobody compares with is dropped');
});

test('coming back to a page left open moves nothing; the next page opened starts the visit', () => {
  const dir = temp();
  recordVisit(dir, 'clara', A, T);
  recordVisit(dir, 'clara', B, T + 5 * HOUR);
  assert.equal(recordVisit(dir, 'clara', null, T + 9 * HOUR).since, at(0));
  assert.deepEqual(recordVisit(dir, 'clara', C, T + 9 * HOUR + 1000), { since: at(9 * HOUR), changed: true, first: false });
  assert.equal(lastVisit(dir, dir, 'clara').reader.read('doc/notes.txt'), 'a: two\n');
});

test('each reviewer has their own; line endings are no change; a damaged file is refused, not replaced', () => {
  const dir = temp();
  recordVisit(dir, 'clara', A, T);
  assert.equal(recordVisit(dir, 'rook', B, T + 2 * HOUR).since, null);
  assert.equal(recordVisit(dir, 'clara', version('a: one\r\n'), T + 2 * HOUR).changed, false);
  assert.equal(readFileSync(path.join(dir, 'visits', '.gitignore'), 'utf8'), '*\n');
  writeFileSync(path.join(dir, VISITS), '{"half');
  assert.throws(() => recordVisit(dir, 'clara', B, T), /Cannot read .*visits\.json/);
  assert.equal(readFileSync(path.join(dir, VISITS), 'utf8'), '{"half');
});

test('files too big to keep are known by their hash, and the comparison says why there is none', () => {
  const dir = temp();
  const big = (c) => versionOf({ 'spec/a.txt': 'a', 'spec/big.txt': c.repeat(3 * 1024 * 1024) });
  recordVisit(dir, 'clara', big('x'), T);
  assert.ok(readFileSync(path.join(dir, VISITS)).length < 1000);
  assert.equal(recordVisit(dir, 'clara', big('y'), T + 5 * HOUR).changed, true);
  assert.match(lastVisit(dir, dir, 'clara').problem, /^The files are too big to keep a copy of \(3\.0 MB, of which spec\/big\.txt is 3\.0 MB\)/);
});

test('a reload soon after, with nothing new, writes nothing', () => {
  const dir = temp();
  recordVisit(dir, 'clara', A, T);
  const before = readFileSync(path.join(dir, VISITS), 'utf8');
  recordVisit(dir, 'clara', A, T + 30_000);
  recordVisit(dir, 'clara', null, T + 40_000);
  assert.equal(readFileSync(path.join(dir, VISITS), 'utf8'), before);
  recordVisit(dir, 'clara', A, T + 90_000);
  assert.notEqual(readFileSync(path.join(dir, VISITS), 'utf8'), before, 'later, the time moves on');
});

// ---- Through the server ----

const own = ['compare', 'changesTags', 'render', 'targets', 'title', 'richText']; // docAdapter's, here
const adapter = docAdapter({
  ...Object.fromEntries(Object.entries(stub).filter(([k]) => !own.includes(k))),
  doc: (m) => ({ title: 'T', sections: [{ key: 'n', title: 'Notes', blocks: [{ block: 'items', items: m.notes.map((n) => ({ kind: 'choice', id: n.key, title: n.key, body: n.text, target: { note: n.key } })) }] }] }),
});
const notes = (dir) => path.join(dir, 'doc', 'notes.txt');
async function serve(dir) {
  return startServer(dir, { adapter, port: 0, out: () => {}, log: () => {}, watchFiles: false });
}
const pageVersion = async (s, search = '') => /"version":"([^"]+)"/.exec(/window\.REVIEW_SERVER = (.*?);<\/script>/.exec(await (await fetch(`${s.url}${search}`)).text())[1])[1];
const visit = async (s, page) => (await query(s, 'mutation($p: String) { visit(page: $p) { since changed first } }', { p: page })).data.visit;
const changes = (s, source, page = null) => query(s, 'query($s: String!, $p: String) { changes(source: $s, page: $p) }', { s: source, p: page });

test('the page is compared with what was seen last, across a restart, with nothing committed; opening it changes nothing by itself', async () => {
  const dir = temp();
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  let s = await serve(dir);
  const before = await pageVersion(s);
  assert.deepEqual(await visit(s, before), { since: null, changed: false, first: true });
  assert.match((await changes(s, 'last-visit')).errors[0].message, /no earlier visit/);
  await s.close();

  writeFileSync(notes(dir), 'first: Now another text.\nadded: A new one.\n');
  s = await serve(dir);
  try {
    const page = await pageVersion(s);
    assert.match((await changes(s, 'last-visit')).errors[0].message, /no earlier visit/, 'a GET records no visit');
    assert.equal((await visit(s, page)).changed, true);
    assert.equal((await visit(s, page)).changed, true, 'nor does a second page reset it');
    const r = await changes(s, 'last-visit', page);
    assert.equal(r.errors, null);
    assert.deepEqual(r.data.changes.items.map((i) => [i.id, i.change]), [['first', 'changed'], ['added', 'added']]);
    assert.equal(r.data.changes.source.label, 'Since you first opened this page', 'the visit before this one was never');
    assert.match((await changes(s, 'last-visit', before)).errors[0].message, /changed since this page was drawn/, 'a page from before the change cannot show it');
    for (const off of ['?changes=off', '?changes=pick', '?changes=last-visit']) assert.match(await (await fetch(`${s.url}${off}`)).text(), /"error":null,"comparison":null/);
  } finally {
    await s.close();
  }
});

test('last-update is the newest source there is; versions are the commits that hold the files; hostile refs are refused', async () => {
  const dir = temp();
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  writeFileSync(path.join(dir, 'README.md'), 'x\n');
  git('add', '.');
  git('commit', '-qm', 'before the notes');
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  git('add', '.');
  git('commit', '-qm', 'the notes');
  writeFileSync(notes(dir), 'first: Two.\n');
  git('commit', '-qam', 'reworded');
  writeFileSync(path.join(dir, 'README.md'), 'y\n');
  git('commit', '-qam', 'only the readme');
  const s = await serve(dir);
  try {
    const versions = (await query(s, '{ versions { subject } }')).data.versions.map((v) => v.subject);
    assert.deepEqual(versions, ['the notes']);
    assert.deepEqual(versions.includes('reworded'), false, 'the files are still as it left them');
    const label = async () => (await changes(s, 'last-update')).data.changes.source.label;
    assert.match(await label(), /^[0-9a-f]{7} → [0-9a-f]{7}$/);
    assert.equal((await query(s, '{ changeSources { sources { label } } }')).data.changeSources.sources[0].label.startsWith('Last commit to these files ('), true, 'not the one to the readme');
    writeFileSync(notes(dir), 'first: Three.\n');
    assert.match(await label(), /^Uncommitted changes/);
    assert.deepEqual((await query(s, '{ versions { subject } }')).data.versions.map((v) => v.subject), ['reworded', 'the notes'], 'now it has changes to show');
    for (const bad of ['git:--output=x', 'git:-x..HEAD', 'git:HEAD;x', 'git:HEAD@{1}', 'nonsense']) assert.equal((await changes(s, bad)).errors[0].extensions.code, 'BAD_INPUT', bad);
  } finally {
    await s.close();
  }
});

test("an adapter's files.kept says what is kept of the files, and a commit that can't be read is tried once", async () => {
  const dir = temp();
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd: dir, encoding: 'utf8' });
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  git('init', '-q');
  writeFileSync(notes(dir), 'BROKEN\n');
  git('add', '.');
  git('commit', '-qm', 'broken');
  writeFileSync(notes(dir), 'first: One.\n');
  git('commit', '-qam', 'good');
  writeFileSync(notes(dir), 'first: Two.\n');
  let broken = 0;
  const s = await startServer(dir, {
    adapter: {
      ...adapter,
      files: { ...adapter.files, kept: (r) => ({ 'doc/notes.txt': r.read('doc/notes.txt') }) },
      load: (d, r) => {
        if (r?.read('doc/notes.txt').startsWith('BROKEN')) { broken++; throw new Error('broken'); }
        return adapter.load(d, r);
      },
    },
    port: 0, out: () => {}, log: () => {}, watchFiles: false,
  });
  try {
    for (let i = 0; i < 3; i++) assert.deepEqual((await query(s, '{ versions { subject } }')).data.versions.map((v) => v.subject), ['good']);
    assert.equal(broken, 1);
    await visit(s, await pageVersion(s));
    const kept = Object.values(JSON.parse(readFileSync(path.join(dir, 'review', VISITS), 'utf8')).versions);
    assert.deepEqual(kept, [{ 'doc/notes.txt': 'first: Two.\n' }]);
  } finally {
    await s.close();
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { attachVerdicts, compareDocs, compareDocSources } from '../src/doc-diff.mjs';
import { SourceError } from '../src/diff-sources.mjs';
import { changesTags, renderDoc } from '../src/review-doc.mjs';

const doc = (items, text = 'Intro.') => ({
  title: 'T',
  sections: [{ key: 'api', title: 'API', text, blocks: [{ block: 'items', items }] }],
});

test('compareDocs: added, changed and removed items, and changed section text', () => {
  const old = doc([
    { kind: 'export', id: 'a', title: 'a', body: 'Runs one command.' },
    { kind: 'export', id: 'b', title: 'b', body: 'Same.' },
    { kind: 'export', id: 'gone', title: 'gone', code: true },
  ]);
  const now = doc([
    { kind: 'export', id: 'a', title: 'a', body: 'Runs many commands.' },
    { kind: 'export', id: 'b', title: 'b', body: 'Same.' },
    { kind: 'export', id: 'c', title: 'c' },
  ], 'New intro.');
  const cmp = compareDocs(old, now);
  assert.deepEqual(cmp.counts, { added: 1, changed: 1, removed: 1 });
  const a = cmp.items.find((i) => i.key === 'export:a');
  assert.equal(a.change, 'changed');
  assert.equal(a.dom, 'export-a');
  assert.deepEqual(a.fields[0].words.filter((w) => w[0] !== '='), [['-', 'one command.'], ['+', 'many commands.']]);
  assert.equal(cmp.items.find((i) => i.key === 'export:c').change, 'added');
  assert.deepEqual(cmp.gone.map((g) => g.key), ['export:gone']);
  assert.equal(cmp.sections[0].change, 'changed');
});

test('compareDocs: a changed link address shows, as a field or in a list, with the words of the link', () => {
  const link = (v) => ({ href: `https://example.com/format/${v}`, text: 'Report format' });
  const at = (v) => doc([{ kind: 'output', id: 'report', title: 'report', fields: [
    { label: 'Format', value: link(v) },
    { label: 'See', value: [link(v), { text: 'Checked', why: `against ${v}` }] },
  ] }]);
  const { items } = compareDocs(at('v1'), at('v2'));
  assert.deepEqual(items[0].fields.map((f) => f.label), ['Format', 'See']);
  const side = (f, drop) => f.words.filter((w) => w[0] !== drop).map((w) => w[1]).join(' ').replace(/\s+/g, ' ');
  assert.equal(side(items[0].fields[0], '+'), 'Report format (https://example.com/format/v1)');
  assert.equal(side(items[0].fields[0], '-'), 'Report format (https://example.com/format/v2)');
  assert.doesNotMatch(JSON.stringify(items), /object Object/);
  assert.deepEqual(compareDocs(at('v1'), at('v1')).items, []);
});

test('compareDocs reads `compare` of a field and `codeCompare` of an item in place of what they show', () => {
  const at = (cite, shown, code) => doc([{ kind: 'finding', id: 'f', title: 'f', fields: [{ label: 'Cites', value: [`${cite}${shown}`], compare: cite }], codeText: code, codeCompare: '' }]);
  assert.deepEqual(compareDocs(at('src/a.ts:1', ": src/a.ts doesn't exist", null), at('src/a.ts:1', '', 'line one')).items, []);
  assert.deepEqual(compareDocs(at('src/a.ts:1', '', 'x'), at('src/a.ts:2', '', 'x')).items[0].fields.map((f) => f.label), ['Cites'], 'another citation still shows');
});

test('changesTags puts the comparison in the page, marked as a ReviewDoc\'s, for the browser bundle to draw', () => {
  const html = renderDoc(doc([]), { bodyEnd: changesTags({ mode: 'server', source: 'last-commit', comparison: { items: [], gone: [], sections: [], counts: {} } }) });
  assert.match(html, /id="changes-data">\{"kind":"doc","mode":"server"/);
  assert.equal((html.match(/<script data-review-client>/g) || []).length, 1, 'the bundle is the one client');
  assert.equal(changesTags({ mode: 'static' }), '');
});

test('attachVerdicts: each verdict on its item or gone row, the rest elsewhere, the worst as the effect', () => {
  const old = doc([
    { kind: 'export', id: 'a', title: 'a', body: 'One.' },
    { kind: 'export', id: 'gone', title: 'gone' },
  ]);
  const now = doc([
    { kind: 'export', id: 'a', title: 'a', body: 'Two.' },
    { kind: 'export', id: 'c', title: 'c' },
  ]);
  const cmp = attachVerdicts(compareDocs(old, now), () => [
    { ref: 'a', verdict: 'check', why: 'its documented behaviour changed' },
    { ref: 'a', verdict: 'major', why: 'parameter x was removed' },
    { ref: 'gone', verdict: 'major', why: 'the export was removed' },
    { ref: 'c', verdict: 'minor', why: 'a new export' },
    { ref: 'schema.Role', verdict: 'check', why: 'Role changed' },
  ]);
  const a = cmp.items.find((i) => i.id === 'a');
  assert.deepEqual(a.breaking, { verdict: 'major', why: 'its documented behaviour changed; parameter x was removed' });
  assert.equal(cmp.items.find((i) => i.id === 'c').breaking.verdict, 'minor');
  assert.equal(cmp.gone[0].breaking.verdict, 'major');
  assert.deepEqual(cmp.verdictsElsewhere, [{ ref: 'schema.Role', verdict: 'check', why: 'Role changed' }]);
  assert.equal(cmp.effect, 'major');
  assert.equal(attachVerdicts(compareDocs(old, old), () => []).effect, 'none');
  const failed = attachVerdicts(compareDocs(old, now), () => { throw new Error('no schema'); });
  assert.equal(failed.verdictsError, 'no schema');
  assert.equal(failed.effect, undefined);
});

// ---- compareDocSources: a thing under review that was never committed ------

class LoadError extends Error {}
const gitIn = (dir, ...args) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
const lineBase = () => ({
  files: { watch: ['spec/**'], state: (rel) => rel.startsWith('spec/'), snapshot: () => [], drafts: () => [] },
  words: { work: 'contract' },
  isLoadError: (e) => e instanceof LoadError,
  load: (dir, reader) => {
    let names = [];
    try { names = reader.list('spec').filter((e) => !e.dir).map((e) => e.name).sort(); } catch {}
    if (!names.length) throw new LoadError('spec is missing');
    const lines = names.map((n) => reader.read(`spec/${n}`).trim());
    if (lines.some((l) => l === 'BROKEN')) throw new LoadError('a file is broken');
    return { model: lines };
  },
  doc: (lines) => ({ title: 'T', sections: [{ key: 's', title: 'S', text: '', blocks: [{ block: 'items', items: lines.map((l) => ({ kind: 'export', id: l, title: l })) }] }] }),
});
function repoWith(spec) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'doc-diff-new-'));
  gitIn(dir, 'init', '-q');
  writeFileSync(path.join(dir, 'README.md'), 'hi\n');
  const committed = spec?.committed;
  if (committed) { mkdirSync(path.join(dir, 'spec')); for (const [n, t] of Object.entries(committed)) writeFileSync(path.join(dir, 'spec', n), t); }
  gitIn(dir, 'add', '-A');
  gitIn(dir, 'commit', '-q', '-m', 'first');
  const now = spec?.now ?? {};
  if (Object.keys(now).length) { mkdirSync(path.join(dir, 'spec'), { recursive: true }); for (const [n, t] of Object.entries(now)) writeFileSync(path.join(dir, 'spec', n), t); }
  return dir;
}

test('compareDocSources: reviewed files never committed show everything as new, with no error', async () => {
  const dir = repoWith({ now: { 'a.txt': 'alpha\n', 'b.txt': 'beta\n' } });
  try {
    let classified = false;
    const cmp = await compareDocSources({ ...lineBase(), classify: () => { classified = true; return []; } }, dir, 'uncommitted');
    assert.deepEqual(cmp.counts, { added: 2, changed: 0, removed: 0 });
    assert.equal(cmp.notice, 'New contract: everything is new.');
    assert.equal(classified, false, 'no breaking-change verdicts against nothing');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('compareDocSources: an old side that has files but cannot be read shows everything as new, with the reason', async () => {
  const dir = repoWith({ committed: { 'a.txt': 'BROKEN\n' }, now: { 'a.txt': 'alpha\n' } });
  try {
    const cmp = await compareDocSources(lineBase(), dir, 'uncommitted');
    assert.deepEqual(cmp.counts, { added: 1, changed: 0, removed: 0 });
    assert.match(cmp.notice, /couldn't be read \(a file is broken\), so everything shows as new\.$/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('compareDocSources: a new side that cannot be read is still a SourceError', async () => {
  const dir = repoWith({ committed: { 'a.txt': 'alpha\n' }, now: { 'a.txt': 'BROKEN\n' } });
  try {
    await assert.rejects(() => compareDocSources(lineBase(), dir, 'uncommitted'), (e) => e instanceof SourceError && /a file is broken/.test(e.message));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

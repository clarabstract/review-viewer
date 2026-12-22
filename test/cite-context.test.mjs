// The code a finding cites, in context: which codeText counts as citations,
// how far a citation grows, and the editor and GitHub links.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { citeContext, citeDoc, citeSources, citesInText, enclosing, githubRepo } from '../src/cite-context.mjs';
import { folderReader, inFolder } from '../src/readers.mjs';
import { docAdapter } from '../src/review-doc.mjs';

const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const SOURCE = [
  'import x from "y";', //            1
  '', //                              2
  '/**', //                           3
  ' * Adds them.', //                 4
  ' */', //                           5
  'export function add(', //          6
  '  a: number,', //                  7
  '  b: number,', //                  8
  '): number {', //                   9
  '  const sum = a + b;', //          10
  '  if (sum > 10) {', //             11
  '    return 10;', //                12
  '  }', //                           13
  '  return sum;', //                 14
  '}', //                             15
  '', //                              16
  'export const ONE = 1;', //         17
].join('\n');

function folder() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-cites-'));
  dirs.push(dir);
  mkdirSync(path.join(dir, 'src'));
  writeFileSync(path.join(dir, 'src', 'add.ts'), SOURCE);
  mkdirSync(path.join(dir, 'review'));
  writeFileSync(path.join(dir, 'review', 'findings.yaml'), 'reviewed:\n  commit: abc1234\n');
  mkdirSync(path.join(dir, '.git', 'refs', 'heads'), { recursive: true });
  writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  writeFileSync(path.join(dir, '.git', 'refs', 'heads', 'main'), `${'f'.repeat(40)}\n`);
  writeFileSync(path.join(dir, '.git', 'config'), '[remote "origin"]\n\turl = git@github.com:someone/adder.git\n');
  return dir;
}
const lines = SOURCE.split('\n');

test('codeText counts as citations only when every block reads back from the folder as written', () => {
  const read = (f) => (f === 'src/add.ts' ? SOURCE : null);
  assert.deepEqual(citesInText('src/add.ts:10-11\n  const sum = a + b;\n  if (sum > 10) {\n\nsrc/add.ts:17\nexport const ONE = 1;', read), [
    { cite: 'src/add.ts:10-11', file: 'src/add.ts', from: 10, to: 11 },
    { cite: 'src/add.ts:17', file: 'src/add.ts', from: 17, to: 17 },
  ]);
  assert.equal(citesInText('src/add.ts:10\n  const sum = a - b;', read), null, 'lines that differ');
  assert.equal(citesInText('const x = 1;', read), null, 'plain code');
  assert.equal(citesInText('src/gone.ts:1\nx', read), null, 'a file that is not there');
});

test('a citation grows to its declaration, with the comment above it; a comment to its block and the line after', () => {
  assert.deepEqual(enclosing(lines, 12, 12, { file: 'a.ts' }), { from: 3, to: 15 }, 'inside a function: all of it and its doc comment');
  assert.deepEqual(enclosing(lines, 6, 6, { file: 'a.ts' }), { from: 3, to: 15 }, 'its first line: the same');
  assert.deepEqual(enclosing(lines, 4, 4, { file: 'a.ts' }), { from: 3, to: 6 });
  const small = enclosing(lines, 12, 12, { file: 'a.ts', max: 5 });
  assert.ok(small.from <= 12 && small.to >= 12 && small.to - small.from + 1 <= 7, 'too big: what fits, or a little around');
  assert.deepEqual(enclosing(['one', 'two', '', 'three', 'four', '', 'five'], 4, 4, { file: 'a.md' }), { from: 4, to: 5 }, 'prose: the paragraph');
});

test('the links: the editor template with the local path, GitHub at the reviewed commit; an env template wins, an empty one turns it off', () => {
  const dir = folder();
  const read = (f) => folderReader(dir).read(f);
  const sources = citeSources(dir, { env: {}, settings: { editorUrl: 'myeditor://open?file={path}&line={line}&end={end}' } });
  const c = citeContext({ file: 'src/add.ts', from: 10, to: 11 }, read, sources);
  assert.equal(c.editor, `myeditor://open?file=${encodeURI(path.join(dir, 'src', 'add.ts').split(path.sep).join('/'))}&line=10&end=11`);
  assert.equal(c.github, 'https://github.com/someone/adder/blob/abc1234/src/add.ts#L10-L11');
  assert.deepEqual(c.shown, { from: 3, to: 15 });
  assert.equal(citeContext({ file: 'src/add.ts', from: 10, to: 10 }, read, citeSources(dir, { env: { REVIEW_VIEWER_EDITOR_URL: 'x://{path}' } })).editor.startsWith('x://'), true);
  assert.equal(citeContext({ file: 'src/add.ts', from: 10, to: 10 }, read, citeSources(dir, { env: {}, settings: { editorUrl: '' } })).editor, null);
  assert.match(citeContext({ file: 'src/add.ts', from: 10, to: 10 }, read, citeSources(dir, { env: {} })).editor, /^vscode:\/\/file\//, 'the default');
  assert.equal(citeSources(dir, { env: {}, source: { ref: 'v1.2.0' } }).ref, 'v1.2.0', "the document's own ref first");
});

test('githubRepo reads the usual forms of a github.com URL, and nothing else', () => {
  for (const u of ['https://github.com/a/b', 'https://github.com/a/b.git', 'git@github.com:a/b.git', 'git+https://github.com/a/b.git', 'ssh://git@github.com/a/b']) assert.equal(githubRepo(u), 'a/b', u);
  assert.equal(githubRepo('https://gitlab.com/a/b'), null);
});

test('citeDoc puts the citations in context on the items that have them, and merges overlapping ones of one file', () => {
  const dir = folder();
  const doc = { sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', items: [
    { id: 'f1', codeText: 'src/add.ts:10\n  const sum = a + b;\n\nsrc/add.ts:12\n    return 10;' },
    { id: 'f2', codeText: 'const plain = 1;' },
  ] }] }] };
  const out = citeDoc(doc, { dir, reader: folderReader(dir) }, { env: {} });
  const [f1, f2] = out.sections[0].blocks[0].items;
  assert.equal(f1.codeCites.length, 1);
  assert.equal(f1.codeCites[0].cite, 'src/add.ts:10, 12');
  assert.deepEqual(f1.codeCites[0].marks, [[10, 10], [12, 12]]);
  assert.equal(f2.codeCites, undefined);
  assert.equal(citeDoc(doc, null), doc, 'without a load: as it was');
});

test('a citation stays inside the folder: a path with .., an absolute one or one on a drive is never read, given or in codeText', () => {
  const dir = folder();
  const sub = path.join(dir, 'pkg');
  mkdirSync(path.join(sub, 'src'), { recursive: true });
  writeFileSync(path.join(sub, 'src', 'a.ts'), 'export const a = 1;\n');
  writeFileSync(path.join(dir, 'secret.json'), '{\n  "token": "sk-1"\n}\n');
  for (const rel of ['src/a.ts', 'src\\a.ts', 'a/b/c.ts']) assert.equal(inFolder(rel), true, rel);
  for (const rel of ['../secret.json', 'src/../../secret.json', '..\\secret.json', '/etc/passwd', 'C:/Windows/win.ini', 'c:secret', '\\\\host\\share\\x', '', null]) assert.equal(inFolder(rel), false, String(rel));
  const item = (over) => ({ sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', items: [{ id: 'x', ...over }] }] }] });
  const run = (over) => citeDoc(item(over), { dir: sub, reader: folderReader(sub) }, { env: {} }).sections[0].blocks[0].items[0];
  assert.equal(run({ codeCites: [{ file: '../secret.json', from: 1, to: 99 }] }).codeCites, undefined, 'given: dropped');
  assert.equal(run({ codeCites: [{ file: path.join(dir, 'secret.json').split(path.sep).join('/'), from: 1, to: 3 }] }).codeCites, undefined, 'an absolute path: dropped');
  const kept = run({ codeCites: [{ file: '../secret.json', from: 1, to: 9 }, { file: 'src/a.ts', from: 1 }] }).codeCites;
  assert.deepEqual(kept.map((c) => c.file), ['src/a.ts'], 'only the one inside');
  const text = run({ codeText: '../secret.json:1\n{' });
  assert.equal(text.codeCites, undefined, 'codeText naming a file outside is not a citation');
  assert.equal(text.codeText, '../secret.json:1\n{');
});

test('the editor link escapes # in the path (and ?, where a path can have one); a ref with a slash keeps it in the GitHub link', () => {
  const dir = path.join(folder(), 'a#b');
  mkdirSync(path.join(dir, 'src'), { recursive: true });
  writeFileSync(path.join(dir, 'src', 'add.ts'), SOURCE);
  const read = (f) => folderReader(dir).read(f);
  const c = citeContext({ file: 'src/add.ts', from: 10, to: 10 }, read, citeSources(dir, { env: {}, settings: {}, source: { repo: 'https://github.com/o/r', ref: 'feature/x y' } }));
  assert.match(c.editor, /\/a%23b\/src\/add\.ts:10$/);
  assert.equal(c.github, 'https://github.com/o/r/blob/feature/x%20y/a%23b/src/add.ts#L10');
});

test('docAdapter takes the editor template from the folder\u2019s environment on its reader, not the process\u2019s', () => {
  const dir = folder();
  const doc = { title: 't', sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', items: [{ id: 'f', kind: 'part', title: 'f', target: { on: 'f' }, accepts: ['comment'], codeCites: [{ file: 'src/add.ts', from: 10 }] }] }] }] };
  const adapter = docAdapter({ name: 't', load: (d, reader) => ({ model: {}, lines: [] }), doc: () => doc });
  const reader = { ...folderReader(dir), env: { REVIEW_VIEWER_EDITOR_URL: 'zed://file/{path}:{line}', REVIEW_VIEWER_SETTINGS: path.join(dir, 'none.json') } };
  const { model } = adapter.load(dir, reader);
  assert.match(adapter.render(model, {}), /zed:\/\/file\/[^"]*src\/add\.ts:10/);
});

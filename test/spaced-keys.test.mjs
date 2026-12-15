// An item's key may have spaces and dots ("writes.nothing else", a script's or
// a skill's): everything that carries a key from the page to the files, the
// commands and the answerer, and back, takes it whole.
import assert from 'node:assert/strict';
import { markdown } from '../src/markdown.mjs';
import { treeHtml } from './tree-html.mjs';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { writeTold } from '../src/attention.mjs';
import { docAdapter, renderDoc } from '../src/review-doc.mjs';
import { checkSeenMarks } from '../src/review-files.mjs';
import { proposalFlags, takeProposal } from '../src/wake-claude-code.mjs';
import { indexReview } from '../src/ui/review-index.mjs';
import { startServer } from '../src/review-server.mjs';
import { query } from './gql.mjs';
import stub from './stub-adapter.mjs';

const KEY = 'writes.nothing else';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
function folder() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-spaced-'));
  temps.push(dir);
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  return dir;
}
const doc = {
  title: 'T',
  sections: [{ key: 'w', title: 'Writes', text: `See {${KEY}} and { not a key }.`, blocks: [{ block: 'items', items: [
    { kind: 'write', id: KEY, title: KEY, target: { on: KEY }, accepts: ['comment'] },
    { kind: 'choice', id: `note:${KEY}`, title: 'Pick', target: { note: KEY } },
  ] }] }],
};

test('prose links {a key with a space}, and leaves braces around other words alone', () => {
  const reply = (text) => treeHtml(markdown(text, (name) => (name === KEY ? { dom: 'write-x', label: KEY } : null)));
  assert.equal(reply(`{${KEY}}`), '<p><a class="ref" href="#write-x"><code>writes.nothing else</code></a></p>', 'and so does a reply');
  assert.equal(reply('{ not a key }'), '<p>{ not a key }</p>');
  assert.equal(reply('{unknown}'), '<p>{unknown}</p>');
  const html = renderDoc(doc);
  assert.match(html, /See <a class="ref" href="#write-writes-nothing-else">/);
  assert.match(html, /and \{ not a key \}\./);
});

test('an outcome on it can be marked read; its name on the page is the key', () => {
  assert.deepEqual(checkSeenMarks({ [`o:note:${KEY}`]: 'yes' }), { [`o:note:${KEY}`]: 'yes' });
  assert.throws(() => checkSeenMarks({ 'o:note:a\nb': 'yes' }), /marked read/);
  const index = indexReview({ items: [{ on: KEY, type: 'write', dom: 'write-writes-nothing-else' }, { on: 'reqs.foo', type: 'requirement', dom: 'requirement-foo' }] }, {});
  assert.equal(index.label(`on:${KEY}`), `write ${KEY}`);
  assert.equal(index.label('on:reqs.foo'), 'requirement foo');
});

test("an answerer's proposal may be on it, but not on something that reads as a flag", () => {
  const id = '0123456789abcdef';
  const reply = (note) => takeProposal(`Yes.\n\n[[proposal ${id}]]\nnote: ${note}\nverdict: accept\n[[/proposal ${id}]]`, id);
  assert.deepEqual(proposalFlags(reply(KEY).proposal).slice(0, 2), ['--propose-on-note', KEY]);
  assert.equal(reply('--file').proposal, null);
});

test('a told decision is written under it, twice, changing nothing else', () => {
  const dir = folder();
  const file = path.join(dir, 'review', 'provenance.yaml');
  writeFileSync(file, `# kept\n${KEY}:\n  origin: own\nother: { origin: own }\n`);
  writeTold(dir, 'review/provenance.yaml', KEY, { quote: 'Nothing else.', date: '2026-12-01' });
  const text = readFileSync(file, 'utf8');
  assert.match(text, /^# kept\n/);
  assert.deepEqual(parse(text), { [KEY]: { origin: 'told', quote: 'Nothing else.', date: '2026-12-01' }, other: { origin: 'own' } });
});

test('answered, asked about and settled by its target id, and by the outcome command', async () => {
  const dir = folder();
  const out = [];
  const adapter = docAdapter({ ...stub, doc: () => doc, load: () => ({ model: {}, lines: [] }), targets: undefined, render: undefined });
  const s = await startServer(dir, { adapter, port: 0, out: (l) => out.push(l), log: () => {}, watchFiles: false });
  try {
    const a = await query(s, 'mutation($i: AnswerInput!) { answer(input: $i) { target verdict } }', { i: { target: `note:${KEY}`, verdict: 'accept' } });
    assert.deepEqual(a.data?.answer, { target: `note:${KEY}`, verdict: 'accept' }, JSON.stringify(a.errors));
    const q = await query(s, 'mutation($t: ID!) { ask(target: $t, text: "Why?") { target } }', { t: `on:${KEY}` });
    assert.equal(q.data?.ask.target, `on:${KEY}`, JSON.stringify(q.errors));
    const line = out.find((l) => l.startsWith('QUESTION '));
    assert.equal(JSON.parse(line.slice('QUESTION '.length)).on, KEY);
  } finally {
    await s.close();
  }
  const r = spawnSync(process.execPath, [path.join(HERE, 'stub-cli.mjs'), 'outcome', dir, '--note', KEY, '--text', 'Done.'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const answers = parse(readFileSync(path.join(dir, 'review', 'answers.yaml'), 'utf8')).answers;
  assert.equal(answers.find((e) => e.note === KEY).outcome, 'Done.');
});

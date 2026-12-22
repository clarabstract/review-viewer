// Review servers for the browser suite: a ReviewDoc page in a temp folder,
// drawn by docAdapter over the stub adapter (whose rater stands in for the
// attention-rater skill), on a free port. Two documents: one shaped like
// the solution planner's page, one like spec-component's.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-browser-'));
// the shared hub's file in a temp folder: these servers never join a running hub
process.env.REVIEW_VIEWER_HUB = path.join(tmp, 'hub.json');
process.env.REVIEW_VIEWER_SETTINGS = path.join(tmp, 'settings.json');
delete process.env.REVIEWERS_ROOT;
delete process.env.REVIEWER;

const { startServer } = await import('../src/review-server.mjs');
const { folderReader } = await import('../src/readers.mjs');
const { docAdapter, docTargets } = await import('../src/review-doc.mjs');
const { stamp } = await import('../src/finding-records.mjs');
const { textSum } = await import('../src/attention.mjs');
const FINDINGS_FILE = 'findings: []\n';
const { RATINGS } = await import('../test/fake-rater.mjs');
const { default: stub } = await import('../test/stub-adapter.mjs');

const req = (key, level, over = {}) => ({ id: `requirement:${key}`, kind: 'requirement', title: key, code: true, body: `What ${key} asks for.`, target: { on: key }, accepts: ['cases', 'comment'], ...(level ? { level } : {}), ...over });
const note = (key, level, over = {}) => ({ id: `note:${key}`, kind: 'choice', title: `Choice ${key}`, body: `Why ${key}.`, target: { note: key }, accepts: ['verdict', 'comment'], ...(level ? { level } : {}), ...over });
const cases = (n) => ({ count: n, text: `${n} cases.` });

// Shaped like the planner's page: a callout naming items, requirements in level groups (one rated by the ratings file: "doc"), notes.
export const PLAN = {
  title: 'plan-fixture',
  kicker: 'Solution plan',
  kindIcon: 'workflow',
  status: { text: 'Draft', draft: true },
  summary: 'A plan to try the page with.',
  summaryTarget: 'summary',
  topBlocks: [{ block: 'list', callout: true, title: 'Look at these first', count: 2, rows: [
    { tag: 'requirement', icon: 'requirement', text: 'doc', target: 'on:doc' },
    { tag: 'choice', icon: 'note', text: 'Choice a', target: 'note:a' },
  ] }],
  sections: [
    { key: 'reqs', title: 'Requirements', blocks: [{ block: 'items', group: 'level', noun: 'requirements', items: [
      req('doc', undefined, { cases: cases(2) }),
      req('normal-one', 'normal'),
      req('skipped-one', 'low', { cases: cases(1) }),
    ] }] },
    { key: 'notes', title: 'What needs your decision', blocks: [{ block: 'items', group: 'level', noun: 'notes', empty: 'Nothing needs your decision', items: [
      note('a', 'high'),
      note('b', 'low'),
    ] }] },
  ],
};

// Shaped like spec-component's page: unrated findings in a list that takes a verdict, one already fixed.
export const CONTRACT = {
  title: 'contract-fixture',
  kicker: 'Library contract',
  kindIcon: 'library',
  status: { text: 'Draft', draft: true },
  summary: 'A contract to try the page with.',
  sections: [
    { key: 'findings', title: 'Findings', target: 'findings', accepts: ['verdict', 'comment'], blocks: [{ block: 'items', items: [
      { id: 'finding:open-one', kind: 'finding', title: 'open-one', code: true, body: 'Something is wrong.', tags: [{ icon: 'finding', text: 'contract' }, { text: 'high', dot: 'high' }], target: { finding: 'open-one' } },
      { id: 'finding:fixed-one', kind: 'finding', title: 'fixed-one', code: true, body: 'Something was wrong.', target: { finding: 'fixed-one' } },
    ] }] },
    { key: 'exports', title: 'Exports', blocks: [{ block: 'items', group: 'level', noun: 'exports', items: [
      { id: 'doc', kind: 'export', title: 'doc', code: true, body: 'The main export.', target: { on: 'doc' } },
      { id: 'helper', kind: 'export', title: 'helper', code: true, body: 'A helper.', level: 'low', target: { on: 'helper' } },
    ] }] },
  ],
};

// Two lists of findings, each approved by itself, and a callout naming a finding of each.
const finding = (key, over = {}) => ({ id: `finding:${key}`, kind: 'finding', title: key, code: true, body: `What ${key} says.`, target: { finding: key }, ...over });
export const TWO_LISTS = {
  title: 'two-lists',
  kicker: 'Service contract',
  summary: 'Two lists of findings.',
  topBlocks: [{ block: 'list', callout: true, title: 'Look at these first', count: 2, rows: [{ text: 'first', target: 'finding:first' }, { text: 'second', target: 'finding:second' }] }],
  sections: ['first', 'second'].map((k) => ({ key: `findings-${k}`, title: `Findings, ${k}`, accepts: ['verdict', 'comment'], blocks: [{ block: 'items', items: [finding(k)] }] })),
};

// A list of three findings long enough to scroll through, between other lists, and one more list.
export const FINDINGS = {
  title: 'findings',
  kicker: 'Library contract',
  summary: 'A list of findings, and what they are on.',
  sections: [
    { key: 'before', title: 'Before', blocks: [{ block: 'items', items: [note('settled', 'high'), note('waiting', 'high')] }] },
    { key: 'findings', title: 'Findings', count: 3, accepts: ['verdict', 'comment'], text: 'Each is agreed unless you dismiss it.', blocks: [{ block: 'items', items: ['one', 'two', 'three'].map((k) => finding(k, { body: Array.from({ length: 12 }, (_, i) => `What ${k} says, part ${i + 1}.`).join('\n\n') })) }] },
    { key: 'after', title: 'After', blocks: [{ block: 'items', items: Array.from({ length: 12 }, (_, i) => note(`later-${i}`, 'high')) }] },
  ],
};

// Findings in three groups, as spec-component draws them, with ratings: the contract's has every level (and one nobody rated), the plan's is all Skip.
const KIND_TAG = (text) => ({ icon: 'finding', text, group: true, why: { title: `A ${text} finding`, text: 'What it is about.' } });
const graded = (key, kind, severity) => finding(key, { tags: [KIND_TAG(kind), { text: severity, dot: severity, why: { title: `Severity: ${severity}`, text: 'How much harm it would do.' } }] });
const group = (title, text, items) => ({ block: 'items', group: 'level', noun: 'findings', title, text, items });
export const GROUPS = {
  title: 'groups',
  kicker: 'Service contract',
  summary: 'Findings by what they are about.',
  sections: [
    { key: 'findings', title: 'Findings', count: 7, accepts: ['verdict', 'comment'], text: 'Each is agreed unless you dismiss it.', blocks: [
      group('About the contract', 'The contract is wrong or unclear. Approved ones are fixed in it.', [graded('look-one', 'contract', 'low'), graded('unrated-one', 'contract', 'medium'), graded('maybe-one', 'contract', 'high'), graded('skip-one', 'contract', 'high'), graded('skip-two', 'contract', 'low')]),
      group('About the code', 'The code doesn’t do what the contract says.', [graded('code-look', 'code', 'high')]),
      group('About the plan', 'A requirement is the problem.', [graded('plan-skip', 'plan', 'low')]),
    ] },
    { key: 'after', title: 'After', text: 'See {finding:look-one}.', blocks: [{ block: 'items', items: Array.from({ length: 6 }, (_, i) => note(`later-${i}`, 'high')) }] },
  ],
};
const factor = (value) => ({ value, why: `It is ${value}.` });
const ratedAs = (level) => ({ factors: { decided: factor(level === 'skip' ? 'yes' : 'no'), uncertainty: factor('low'), impact: factor(level === 'review' ? 'high' : 'low'), leverage: factor('high') }, specialist: null, level, route: 'reviewer', step: 4 });
export const ratingsOf = (levels) => ({ ...RATINGS, items: Object.fromEntries(Object.entries(levels).map(([id, level]) => [id, ratedAs(level)])) });
export const GROUP_RATINGS = { ratings: ratingsOf({ 'finding:look-one': 'review', 'finding:maybe-one': 'maybe', 'finding:skip-one': 'skip', 'finding:skip-two': 'skip', 'finding:code-look': 'review', 'finding:plan-skip': 'skip' }), targetOf: (ref) => ref };

// Items with nothing to decide, alone and around one that has: an export with a choice about it inside, one with no address holding nothing, and a copy.
export const NESTED = {
  title: 'nested',
  kicker: 'Script contract',
  summary: 'Items inside items.',
  sections: [
    { key: 'choices', title: 'Choices', blocks: [{ block: 'items', items: [note('settled', 'high'), note('waiting', 'high'), note('skipped', 'low')] }] },
    { key: 'parts', title: 'Parts', blocks: [{ block: 'items', items: [
      { id: 'holder', kind: 'part', title: 'holder', target: { on: 'holder' }, blocks: [{ block: 'items', items: [req('inside', 'high', { cases: cases(2) }), req('quiet', 'normal', { cases: cases(1) })] }] },
      { id: 'plain', kind: 'part', title: 'plain', target: { on: 'plain' }, blocks: [{ block: 'items', items: [{ ref: 'note:settled' }] }] },
      { id: 'bare', kind: 'part', title: 'bare', dom: 'bare', body: 'Nothing here can be answered.' },
    ] }] },
  ],
};

const servers = [];
const dirs = [];

// A server for `doc`; `answers`: entries written to review/answers.yaml first.
// `profile`: the text of a reviewer's, who the page is then for.
// `watch`: the server watches the folder, so a change to doc/notes.txt makes the page out of date.
export async function serve(doc, { answers = [], ratings = RATINGS, targetOf = stub.attention.targetOf, profile = null, watch = false } = {}) {
  const dir = mkdtempSync(path.join(tmp, 'folder-'));
  dirs.push(dir);
  cpSync(path.join(HERE, '..', 'test', 'fixture'), dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  // a finding's ratings count only from a file of their own, made from the findings as they are (v0.28.0): the page here has none to read, so it is made from an empty list
  const isFinding = (ref) => (targetOf ? [].concat(targetOf(ref)) : [ref]).some((id) => String(id).startsWith('finding:'));
  const items = Object.entries(ratings.items ?? {});
  writeFileSync(path.join(dir, 'review', 'attention.json'), JSON.stringify({ ...ratings, items: Object.fromEntries(items.filter(([ref]) => !isFinding(ref))) }));
  writeFileSync(path.join(dir, 'review', 'findings.yaml'), FINDINGS_FILE);
  writeFileSync(path.join(dir, 'review', 'findings-attention.json'), JSON.stringify({ ...ratings, of: textSum(FINDINGS_FILE), items: Object.fromEntries(items.filter(([ref]) => isFinding(ref))) }));
  // as the server stores them when they are given on this document
  if (answers.length) writeFileSync(path.join(dir, 'review', 'answers.yaml'), `answers:\n${stamp(docTargets(doc), [], answers).map((a) => `  - ${JSON.stringify(a)}\n`).join('')}`);
  const adapter = docAdapter({ ...stub, attention: { ...stub.attention, file: ['review/attention.json', { file: 'review/findings-attention.json', of: 'review/findings.yaml' }], targetOf }, doc: () => doc, load: () => ({ model: {}, lines: [] }), targets: undefined, render: undefined });
  let reviewer = {};
  if (profile !== null) {
    const reviewersRoot = path.join(dir, 'reviewers');
    mkdirSync(path.join(reviewersRoot, 'ann'), { recursive: true });
    writeFileSync(path.join(reviewersRoot, 'ann', 'profile.md'), profile);
    reviewer = { reviewersRoot, reviewer: 'ann' };
  }
  const start = (port) => startServer(dir, { ...reviewer, adapter, port, out: () => {}, log: () => {}, watchFiles: watch });
  const s = await start(0);
  s.dir = dir;
  s.adapter = adapter;
  s.stop = s.close;
  // the same folder again at the same address, for a page that lost its server
  s.start = async () => {
    const again = await start(s.port);
    s.stop = again.close;
  };
  servers.push({ close: () => s.stop() });
  return s;
}

// One page of each kind, as the two adapters draw their own example folders
// (test-browser/docs: the ReviewDoc and its ratings file; a Map is kept as {"__map": entries}).
export const KINDS = ['plan', 'library', 'service', 'script', 'skill'];
export const kind = (name) => JSON.parse(readFileSync(path.join(HERE, 'docs', `${name}.json`), 'utf8'), (k, v) => (v?.__map ? new Map(v.__map) : v?.__set ? new Set(v.__set) : v));
const refTarget = { plan: (r) => (r.startsWith('notes.') ? `note:${r.slice(6)}` : `on:${r}`), contract: (r) => [`on:${r}`, `note:${r}`] };
export function serveKind(name, opts = {}) {
  const { doc, attention } = kind(name);
  return serve(doc, { ratings: attention, targetOf: refTarget[name === 'plan' ? 'plan' : 'contract'], ...opts });
}

// A server for a page of choices drawn from the folder's doc/notes.txt ("key: text" a line), so it changes as the file does.
const OWN = ['compare', 'changesTags', 'render', 'targets', 'title']; // docAdapter's, here
export const notesAdapter = docAdapter({
  ...Object.fromEntries(Object.entries(stub).filter(([k]) => !OWN.includes(k))),
  attention: undefined,
  doc: (m) => ({
    title: 'notes-fixture', kicker: 'Notes', summary: 'Notes to compare.',
    sections: [{ key: 'notes', title: 'Notes', blocks: [{ block: 'items', items: m.notes.map((n) => ({ kind: 'choice', id: n.key, title: n.key, body: n.text, target: { note: n.key }, accepts: ['verdict', 'comment'] })) }] }],
  }),
});
export async function serveNotes(lines) {
  const dir = mkdtempSync(path.join(tmp, 'folder-'));
  dirs.push(dir);
  mkdirSync(path.join(dir, 'doc'));
  const write = (ls) => writeFileSync(path.join(dir, 'doc', 'notes.txt'), `${ls.join('\n')}\n`);
  write(lines);
  const s = await startServer(dir, { adapter: notesAdapter, port: 0, out: () => {}, log: () => {} });
  servers.push(s);
  return { ...s, dir, write };
}

// A repository whose page was `before` at its one commit and is `now` since:
// the ReviewDoc itself is what is in the folder. `sha` is the commit's;
// `answers(sha)`: entries for review/answers.yaml.
const PAGE = 'doc/page.json';
const pageAdapter = docAdapter({
  ...Object.fromEntries(Object.entries(stub).filter(([k]) => !OWN.includes(k))),
  attention: undefined,
  files: { watch: ['doc/**'], state: (rel) => rel === PAGE, snapshot: () => [PAGE], drafts: () => [] },
  load: (dir, reader = folderReader(dir)) => ({ model: JSON.parse(reader.read(PAGE)), lines: [] }),
  doc: (model) => model,
});
const COMMITTED = '2026-12-01T09:00:00Z'; // the same hash each run: one of digits alone is taken for a number
export async function serveChanged(before, now, answers = () => []) {
  const dir = mkdtempSync(path.join(tmp, 'folder-'));
  dirs.push(dir);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Ann Author', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: COMMITTED, GIT_COMMITTER_DATE: COMMITTED } }).trim();
  mkdirSync(path.join(dir, 'doc'));
  mkdirSync(path.join(dir, 'review'));
  writeFileSync(path.join(dir, PAGE), JSON.stringify(before));
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'Say what it was');
  const sha = git('rev-parse', 'HEAD');
  writeFileSync(path.join(dir, PAGE), JSON.stringify(now));
  const entries = answers(sha);
  if (entries.length) writeFileSync(path.join(dir, 'review', 'answers.yaml'), `answers:\n${entries.map((a) => `  - ${JSON.stringify(a)}\n`).join('')}`);
  const s = await startServer(dir, { adapter: pageAdapter, port: 0, out: () => {}, log: () => {}, watchFiles: false });
  servers.push(s);
  return { ...s, sha };
}

export async function closeAll() {
  for (const s of servers.splice(0)) await s.close();
  for (const d of dirs.splice(0).reverse()) rmSync(d, { recursive: true, force: true, maxRetries: 5 });
}

export async function gql(s, query, variables = {}) {
  const r = await fetch(new URL('graphql', s.url), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  return r.json();
}

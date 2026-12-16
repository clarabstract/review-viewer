// The card of a review in the shared server's list says what the page says of
// itself: its kind, its status and how much is left to decide, from the same
// data and the same selector, which the page gets over GraphQL.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { REVIEW } from '../src/client/documents.mjs';
import { stamp } from '../src/finding-records.mjs';
import { docAdapter, docTargets } from '../src/review-doc.mjs';
import { startServer } from '../src/review-server.mjs';
import { selectReview } from '../src/select-review.mjs';
import { RATINGS } from './fake-rater.mjs';
import { query } from './gql.mjs';
import stub from './stub-adapter.mjs';

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

const items = (...list) => [{ block: 'items', items: list }];
const doc = {
  title: 'agree', kicker: 'Solution <plan>', status: { text: 'Draft & more', draft: true },
  topBlocks: [{ block: 'list', title: 'First', count: 1, rows: [{ text: 'doc', target: 'on:doc' }] }],
  summaryLive: { targets: ['a'], one: 'one', many: '{n}' },
  sections: [
    // rated Look by the ratings file, not the document
    { key: 'reqs', title: 'Requirements', blocks: items({ id: 'doc', kind: 'requirement', title: 'doc', target: { on: 'doc' }, accepts: ['cases', 'comment'], cases: { count: 2 } }) },
    { key: 'notes', title: 'Notes', blocks: items({ id: 'a', kind: 'choice', title: 'a', target: { note: 'a' } }, { id: 'b', kind: 'choice', title: 'b', level: 'low', target: { note: 'b' } }) },
    { key: 'f1', title: 'One', accepts: ['verdict'], blocks: items({ id: 'x', kind: 'finding', title: 'x', target: { finding: 'x' } }) },
    { key: 'f2', title: 'Two', accepts: ['verdict'], blocks: items({ id: 'y', kind: 'finding', title: 'y', target: { finding: 'y' } }) },
  ],
};

// docAdapter as a skill uses it; `over` as the planner does, with targets of its own that say less
async function serve({ over = {}, answers = '', ...opts } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-left-'));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  writeFileSync(path.join(dir, 'review', 'attention.json'), JSON.stringify(RATINGS));
  if (answers) writeFileSync(path.join(dir, 'review', 'answers.yaml'), answers);
  const adapter = { ...docAdapter({ ...stub, doc: () => doc, load: () => ({ model: {}, lines: [] }), targets: undefined, render: undefined }), ...over };
  return startServer(dir, { adapter, watchFiles: false, reviewerEnv: { REVIEW_VIEWER_SETTINGS: path.join(dir, 'none.json') }, out: () => {}, log: () => {}, ...opts });
}

test('the card of a review in the list says what its page says, with two lists, a Skip note and a rating from the file', async () => {
  let info = null;
  // a shared server that only keeps what the folder says of itself
  const host = { port: 1, hostAllowed: () => true, originAllowed: () => true, taken: () => null, mount(name, handle, i) { info = i; }, unmount() {} };
  const s = await serve({ host });
  try {
    assert.deepEqual(info.summary(), { kind: 'Solution <plan>', status: { text: 'Draft & more', draft: true }, left: 4 }); // doc's cases, a, and each list
  } finally {
    await s.close();
  }
});

test('a card still has its count when the page\'s cards lack what they hold, and when its notes or review are null', async () => {
  const sel = { notes: null, items: undefined, findings: [], walkthrough: [], cards: [{ target: 'on:x' }] };
  assert.deepEqual([selectReview(sel, null).left, selectReview(sel, { answers: null, attention: null }).left, selectReview(null, undefined).left], [0, 0, 0]);
  let info = null;
  const host = { port: 1, hostAllowed: () => true, originAllowed: () => true, taken: () => null, mount(name, handle, i) { info = i; }, unmount() {} };
  const over = { targets: (m) => ({ ...docAdapter({ ...stub, doc: () => doc, targets: undefined }).targets(m), cards: [{ target: 'on:doc' }] }) };
  const s = await serve({ host, over });
  try {
    assert.equal(info.summary().left, 4);
  } finally {
    await s.close();
  }
});

test('when the count of a card fails the card goes without it, and the log names the folder, once', async () => {
  let info = null;
  const logged = [];
  const host = { port: 1, hostAllowed: () => true, originAllowed: () => true, taken: () => null, mount(name, handle, i) { info = i; }, unmount() {} };
  const over = { targets: (m) => ({ ...docAdapter({ ...stub, doc: () => doc, targets: undefined }).targets(m), notes: [null] }) };
  const s = await serve({ host, over, log: (l) => logged.push(l) });
  try {
    assert.equal(info.summary().left, null);
    info.summary();
    const mine = logged.filter((l) => l.includes('left to decide'));
    assert.equal(mine.length, 1);
    assert.ok(mine[0].startsWith(info.dir), 'it names the folder');
  } finally {
    await s.close();
  }
});

for (const [name, over] of [
  ['an adapter made with docAdapter', {}],
  ['an adapter whose own targets say no level, cases or list', {
    targets: (m) => {
      const t = docAdapter({ ...stub, doc: () => doc, targets: undefined }).targets(m);
      return { ...t, items: t.items.map(({ level, casesCount, ...i }) => i), findings: t.findings.map(({ listId, ...f }) => f) };
    },
  }],
]) {
  test(`over GraphQL the page has all it needs to say where things stand: ${name}`, async () => {
    const s = await serve({ over, answers: JSON.stringify({ answers: stamp(docTargets(doc), [], [{ at: 'f1', verdict: 'accept' }]) }) });
    try {
      const { review } = (await query(s, REVIEW)).data;
      assert.deepEqual(review.items, [{ on: 'doc', type: 'requirement', dom: 'requirement-doc', level: 'high', casesCount: 2 }]);
      assert.deepEqual(review.findings.map((f) => f.listId), ['at:f1', 'at:f2']);
      assert.deepEqual(review.lists, [{ key: 'list-1', targets: ['on:doc'] }]);
      assert.deepEqual(review.summaryLive, { targets: ['note:a'] });
      assert.deepEqual(review.cards, []);
      assert.deepEqual(selectReview(review, review).rows.map((r) => r.id), ['at:f2', 'on:doc', 'note:a']);
    } finally {
      await s.close();
    }
  });
}

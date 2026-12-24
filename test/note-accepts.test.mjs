// An accept on a note (a choice) is of its wording: src/finding-records.mjs
// keeps the sum, and select-review.mjs opens the note again when it has been
// reworded and still needs the reviewer. Asked of a served folder.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { ANSWER, REVIEW } from '../src/client/documents.mjs';
import { docTargets } from '../src/review-doc.mjs';
import { startServer } from '../src/review-server.mjs';
import { selectReview } from '../src/select-review.mjs';
import { query } from './gql.mjs';
import adapter from './stub-adapter.mjs';

const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
process.env.REVIEW_VIEWER_SETTINGS = path.join(os.tmpdir(), 'review-viewer-no-settings.json');

async function served(fn, answers = null) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-accepts-'));
  temps.push(dir);
  cpSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture'), dir, { recursive: true });
  const say = (text) => writeFileSync(path.join(dir, 'doc/notes.txt'), `size: ${text}\n`);
  say('ten rows a page');
  const file = path.join(dir, 'review/answers.yaml');
  if (answers) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ answers }));
  }
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: true });
  const review = async () => (await query(s, REVIEW)).data.review;
  // rewrites the note, and waits for the server to have it
  const reword = async (text) => {
    const { version } = await review();
    say(text);
    for (const end = Date.now() + 10000; (await review()).version === version;) {
      assert.ok(Date.now() < end, 'the server never read the reworded note');
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  const state = async () => { const r = await review(); return selectReview(r, r).get('note:size').state; };
  const save = (input, seenVersion) => query(s, ANSWER, { input: { target: 'note:size', ...input }, seenVersion });
  const stored = () => parse(readFileSync(file, 'utf8')).answers.find((a) => a.note === 'size');
  try { await fn({ reword, review, state, save, stored }); } finally { await s.close(); }
}

test('an accept lasts until the note is reworded, a comment does not renew it, and accepting again does', async () => {
  await served(async ({ reword, review, state, save, stored }) => {
    const { version } = await review();
    await save({ verdict: 'accept' }, version);
    assert.equal(await state(), 'decided');
    const first = stored()['verdict-of'];
    assert.match(first, /^[\w-]{16}$/);
    await reword('ten  rows a page');
    assert.equal(await state(), 'decided', 'spacing is no rewording');
    await reword('fifty rows a page');
    assert.equal(await state(), 'open');
    await save({ verdict: 'accept', comment: 'hm' });
    assert.deepEqual([await state(), stored()['verdict-of']], ['open', first], 'a comment is no new accept');
    const refused = await save({ verdict: 'accept', comment: 'hm' }, version);
    assert.match(refused.errors[0].message, /has changed since this page was drawn/);
    await save({ verdict: 'accept', comment: 'hm' }, (await review()).version);
    assert.equal(await state(), 'decided');
    assert.notEqual(stored()['verdict-of'], first);
    await save({ verdict: 'overrule', comment: 'no' });
    assert.equal(stored()['verdict-of'], undefined);
  });
});

test('an accept from before the sum was kept holds, whatever is saved beside it', async () => {
  await served(async ({ state, save, stored }) => {
    assert.equal(await state(), 'decided');
    await save({ verdict: 'accept', comment: 'hm' });
    assert.deepEqual([await state(), stored()['verdict-of']], ['decided', undefined]);
  }, [{ note: 'size', verdict: 'accept' }]);
});

test('what a choice says covers its fields and its code, so a changed value is a rewording', () => {
  const wording = (over) => docTargets({ title: 'T', sections: [{ key: 'c', title: 'C', blocks: [{ block: 'items', items: [{ id: 'n', kind: 'choice', title: 'n', body: 'b', fields: [{ label: 'Limit', value: '10' }], codeText: 'max: 10', target: { note: 'n' }, ...over }] }] }] }).notes[0].wording;
  assert.notDeepEqual(wording({ codeText: 'max: 50' }), wording());
  assert.notDeepEqual(wording({ fields: [{ label: 'Limit', value: '50' }] }), wording());
});

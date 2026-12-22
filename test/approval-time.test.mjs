// An approved list records when it was approved (verdict-at), beside what it
// covers (verdict-of): the page says when, and that later findings need a new approval.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stamp } from '../src/finding-records.mjs';

const targets = { findings: [{ finding: 'a', listId: 'at:findings' }, { finding: 'b', listId: 'at:findings' }] };
const t1 = new Date('2026-12-21T06:30:00Z');
const t2 = new Date('2026-12-22T06:30:00Z');

test('verdict-at: set when the list is approved, kept while the approval stands, renewed by a new one, gone with it', () => {
  const [approved] = stamp(targets, [], [{ at: 'findings', verdict: 'accept' }], { fresh: 'at:findings', now: t1 });
  assert.equal(approved['verdict-at'], t1.toISOString());
  assert.deepEqual(Object.keys(approved['verdict-of']), ['a', 'b']);
  const [kept] = stamp(targets, [approved], [{ ...approved, comment: 'ok' }], { now: t2 });
  assert.equal(kept['verdict-at'], t1.toISOString(), 'a save that gives no verdict keeps the time');
  const [again] = stamp(targets, [approved], [{ at: 'findings', verdict: 'accept' }], { fresh: 'at:findings', now: t2 });
  assert.equal(again['verdict-at'], t2.toISOString());
  const [back] = stamp(targets, [again], [{ at: 'findings', comment: 'no' }], { fresh: 'at:findings', now: t2 });
  assert.equal(back['verdict-at'], undefined);
  const [finding] = stamp(targets, [], [{ finding: 'a', verdict: 'overrule' }], { fresh: 'finding:a', now: t1 });
  assert.equal(finding['verdict-at'], undefined, 'only a list records the time');
});

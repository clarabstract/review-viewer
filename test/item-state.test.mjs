// Where an item stands (src/ui/item-state.mjs): what is left to decide, and
// findings that an outcome has finished.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finishedFinding, stateOf, leftOf } from '../src/ui/item-state.mjs';

test('a finding is finished only by an outcome whose status is fixed or moot, never by its text', () => {
  assert.equal(finishedFinding({ outcome: 'Fixed: the constructors are declared.', status: 'fixed' }), 'fixed');
  assert.equal(finishedFinding({ outcome: 'The option went.', status: 'moot' }), 'moot');
  // not fixed, or no status (an outcome written before there was one): still the reviewer's to decide
  assert.equal(finishedFinding({ outcome: 'Not fixed. I disagree with the finding; you decide.', status: 'not-fixed' }), null);
  assert.equal(finishedFinding({ outcome: 'Not fixed. I disagree with the finding; you decide.' }), null);
  assert.equal(finishedFinding({ outcome: 'Fixed: the constructors are declared.' }), null);
  assert.equal(finishedFinding({ outcome: 'Moot: the option went.' }), null);
  assert.equal(finishedFinding({}), null);
  assert.equal(finishedFinding(null), null);
  // dismissed or agreed by the reviewer, it is theirs, whatever the outcome says
  assert.equal(finishedFinding({ outcome: 'Fixed.', status: 'fixed', verdict: 'overrule' }), null);
});

test('a finished finding is not left to decide; an open one is until dismissed or its list approved', () => {
  const answers = { 'finding:a': { outcome: 'Fixed: done.', status: 'fixed' }, 'finding:b': { outcome: 'Gone.', status: 'moot' }, 'finding:d': { verdict: 'overrule' }, 'finding:e': { outcome: 'Not fixed.', status: 'not-fixed' } };
  assert.equal(stateOf('finding:a', answers), 'fixed');
  assert.equal(stateOf('finding:b', answers), 'moot');
  assert.equal(stateOf('finding:c', answers), 'open');
  assert.equal(stateOf('finding:c', answers, { listApproved: true }), 'decided');
  assert.equal(stateOf('finding:d', answers), 'decided');
  assert.equal(stateOf('finding:e', answers), 'open');
});

test('a note is open until it has a verdict, an answer or an outcome', () => {
  assert.equal(stateOf('note:n', {}), 'open');
  assert.equal(stateOf('note:n', { 'note:n': { comment: 'hm' } }), 'open');
  for (const a of [{ verdict: 'accept' }, { answer: 'yes' }, { outcome: 'done' }]) assert.equal(stateOf('note:n', { 'note:n': a }), 'decided');
});

test('an item is open only while its cases wait for a tick that still holds; with nothing to decide it is decided', () => {
  assert.equal(stateOf('on:r', {}, { needsCases: true }), 'open');
  assert.equal(stateOf('on:r', { 'on:r': { cases: 'reviewed' } }, { needsCases: true }), 'decided');
  assert.equal(stateOf('on:r', { 'on:r': { cases: 'reviewed', casesChanged: 'changed' } }, { needsCases: true }), 'open');
  assert.equal(stateOf('on:c', {}), 'decided');
});

test('leftOf counts open notes, unticked cases and an unapproved list only while a finding is open', () => {
  const state = {
    notes: [{ note: 'a' }, { note: 'b' }],
    findings: [{ finding: 'f' }],
    walkthrough: [{ at: 'findings', dom: 'findings', accepts: ['verdict'] }],
    answers: [{ note: 'a', verdict: 'accept' }, { on: 'r1', cases: 'reviewed' }],
  };
  assert.equal(leftOf(state, ['on:r1', 'on:r2']), 1 + 1 + 1); // note b, r2, the list
  assert.equal(leftOf({ ...state, answers: [...state.answers, { finding: 'f', outcome: 'Fixed.', status: 'fixed' }] }, ['on:r1', 'on:r2']), 2, 'a fixed finding leaves no list to approve');
});

test('a note rated Skip is not left to decide, and an undecided one is in the skip state; a decided one is decided', () => {
  assert.equal(stateOf('note:n', {}, { skip: true }), 'skip');
  assert.equal(stateOf('note:n', { 'note:n': { verdict: 'overrule' } }, { skip: true }), 'decided');
  const state = { notes: [{ note: 'a', level: 'low' }, { note: 'b', level: 'normal' }, { note: 'c', level: 'high' }], answers: [] };
  assert.equal(leftOf(state), 2, 'only the notes not rated Skip count');
  assert.equal(leftOf({ ...state, answers: [{ note: 'a', verdict: 'accept' }] }), 2);
  assert.equal(leftOf({ notes: [{ note: 'a', level: 'low' }], answers: [] }), 0);
});

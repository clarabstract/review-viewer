// Findings (a reviewer's, such as spec-reviewer's): addressed as
// `finding: <id>`, agreed unless dismissed, and approved as a list by a
// verdict on the section that lists them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { docTargets, renderDoc } from '../src/review-doc.mjs';
import { findTarget, targetId } from '../src/review-address.mjs';
import { normalizeAnswer, setOutcome, staleAnswers } from '../src/review-files.mjs';

const doc = {
  title: 'Widgets',
  sections: [
    { key: 'exports', title: 'Exports', blocks: [{ block: 'items', items: [{ id: 'make', kind: 'export', title: 'make', target: { on: 'make' } }] }] },
    { key: 'findings', title: 'Findings', accepts: ['verdict', 'comment'], blocks: [
      { block: 'items', items: [{ id: 'f:make-throws', kind: 'finding', title: 'make throws on empty input', target: { finding: 'make-throws' } }] },
    ] },
  ],
};
const targets = docTargets(doc);

test('targets: a finding, and a section that takes a verdict', () => {
  assert.deepEqual(targets.findings.map((f) => [f.finding, f.dom, f.accepts]), [['make-throws', 'finding-f-make-throws', ['verdict', 'comment']]]);
  assert.deepEqual(targets.walkthrough.map((w) => [w.at, w.accepts]), [['exports', ['comment']], ['findings', ['verdict', 'comment']]]);
});

test('page: a finding is marked as one, and the list takes a verdict', () => {
  const html = renderDoc(doc);
  assert.match(html, /<aside [^>]*id="finding-f-make-throws" data-target="finding:make-throws" data-accepts="verdict comment"/);
  assert.match(html, /data-target="at:findings" data-accepts="verdict comment">/);
});

test('answers: dismiss, comment and approve the list', () => {
  assert.deepEqual(normalizeAnswer(targets, { finding: 'make-throws', verdict: 'overrule', comment: 'expected' }), { finding: 'make-throws', verdict: 'overrule', comment: 'expected' });
  assert.deepEqual(normalizeAnswer(targets, { at: 'findings', verdict: 'accept' }), { at: 'findings', verdict: 'accept' });
  assert.throws(() => normalizeAnswer(targets, { at: 'exports', verdict: 'accept' }), /verdict is not something/);
  assert.throws(() => normalizeAnswer(targets, { finding: 'make-throws', note: 'x' }), /exactly one/);
  assert.equal(targetId({ finding: 'make-throws' }), 'finding:make-throws');
  assert.equal(findTarget(targets, { finding: 'nope' }).error, 'there is no finding "nope"');
});

test('an outcome on a finding, and an answer whose finding is gone', () => {
  const { entry } = setOutcome([], { finding: 'make-throws' }, 'fixed in a1b2c3d', { targets });
  assert.equal(entry.finding, 'make-throws');
  assert.equal(entry.outcome, 'fixed in a1b2c3d');
  assert.deepEqual(staleAnswers(targets, [{ finding: 'gone', verdict: 'overrule' }]).map((s) => s.reason), ['there is no finding "gone"']);
});

// The review controls in the page itself (src/ui/NoteControls.jsx, in the
// browser bundle), in jsdom against a stand-in server: where they go,
// verdicts and the overrule's comment box, answers and the keyboard, cases
// and missing cases, findings and Approve list, an entry the reviewer chose,
// and what is off while the server can't be reached.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { documentOf } from '../src/review-doc.mjs';
import { CONTROLS_CSS } from '../src/ui/css.mjs';
import { keptDraft, settle } from './jsdom-page.mjs';
import { closeReviewPages, reviewPage } from './review-page.mjs';
import { docOf } from './state-doc.mjs';
import { markdown } from '../src/markdown.mjs';

after(closeReviewPages);

const STATE = {
  version: 'v1',
  solution: 'sol',
  reviewer: 'clara',
  seen: {},
  notes: [{ note: 'A', kind: 'choice', name: 'Pick A', level: 'high' }, { note: 'Q', kind: 'unresolved', name: 'Who owns it?' }],
  items: [{ on: 'req', type: 'requirement', dom: 'req', level: 'high', casesCount: 1 }, { on: 'low', type: 'requirement', dom: 'low', level: 'low', casesCount: 1 }],
  findings: [{ finding: 'F1', dom: 'f1', listId: 'at:findings' }, { finding: 'F2', dom: 'f2', listId: 'at:findings' }],
  walkthrough: [{ at: 'findings', name: 'Findings', accepts: ['verdict', 'comment'] }],
  answers: [],
  questions: [],
  stale: {},
};
// jsdom lays nothing out: what is not hidden counts as shown
const shown = (w) => Object.defineProperty(w.HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return this.closest('[hidden]') ? null : this.parentElement; } });
// the requirement is shown again in a card of another section
const DOC = docOf(STATE, { sections: [{ key: 'again', title: 'Again', blocks: [{ block: 'items', items: [{ ref: 'req', compact: true }] }] }] });
const again = (p) => p.q('.doc-occurrence[data-target="on:req"]');
const page = (opts = {}) => reviewPage({ state: STATE, doc: DOC, ...opts });
const wrap = (p, id) => p.q(`[data-rv="${id}"]`);
const posts = (p) => p.server.posts.filter(([u]) => u === 'answer').map(([, b]) => b);

test('each target the state has gets its controls at its end, Approve list under its heading; copies and previews get none', async () => {
  const p = await page();
  assert.deepEqual(p.errors, []);
  assert.equal(p.q('#note-a').lastElementChild, wrap(p, 'note:A'));
  assert.ok(wrap(p, 'at:findings').closest('.doc-list-bar').previousElementSibling === p.q('[data-target="at:findings"] > [data-target-head]'));
  assert.equal(p.q('#f1').lastElementChild, wrap(p, 'finding:F1'));
  assert.deepEqual([...p.d.querySelectorAll('[data-rv]')].map((x) => [x.getAttribute('data-rv'), x.className]), [
    ['note:A', 'rv rv-note'],
    ['note:Q', 'rv rv-note'],
    ['on:req', 'rv rv-req'],
    ['on:low', 'rv rv-req rv-req-routine'],
    ['at:findings', 'rv rv-approve'],
    ['finding:F1', 'rv rv-finding'],
    ['finding:F2', 'rv rv-finding'],
    ['at:findings', 'rv rv-approve'],
    ['on:req', 'rv rv-req'],
  ]);
  assert.equal(again(p).querySelector(':scope > [data-cases-fold] > [data-rv="on:req"]').className, 'rv rv-req', 'shown again, it has the entry\'s controls, in its fold');
  assert.equal(p.q('.pw-pill-text').textContent, '4 left to decide'); // the list, two notes and the requirement's cases
});

test('a verdict: pressed shows it and the note counts as done; pressed again takes it back', async () => {
  const p = await page();
  const btn = (v) => wrap(p, 'note:A').querySelector(`[data-verdict="${v}"]`);
  const state = () => wrap(p, 'note:A').querySelector('[data-rv-state]').textContent;
  assert.equal(state(), 'Not decided');
  btn('accept').click();
  await p.waitFor(() => state() === 'Accepted', 'the verdict never showed');
  assert.deepEqual(posts(p), [{ note: 'A', verdict: 'accept', seen: 'v1' }]);
  assert.equal(btn('accept').getAttribute('aria-pressed'), 'true');
  assert.equal(btn('overrule').getAttribute('aria-pressed'), 'false');
  assert.equal(state(), 'Accepted');
  assert.ok(p.q('#note-a').hasAttribute('data-rv-done'));
  assert.equal(p.q('.pw-pill-text').textContent, '3 left to decide');
  btn('accept').click();
  await p.waitFor(() => state() === 'Not decided', 'the verdict never went');
  assert.deepEqual(posts(p).at(-1), { note: 'A' });
  assert.equal(state(), 'Not decided');
  assert.equal(p.q('#note-a').hasAttribute('data-rv-done'), false);
});

test('an overrule needs a comment: with none yet, nothing is saved until one is written in the box that opens', async () => {
  const p = await page({ before: shown });
  const w = () => wrap(p, 'note:A');
  w().querySelector('[data-verdict="overrule"]').click();
  await p.waitFor(() => w().querySelector('[data-rv-overrule]'), 'the overrule box never opened');
  assert.deepEqual(posts(p), [], 'nothing saved yet');
  assert.equal(w().querySelector('[data-rv-state]').textContent, 'Not decided');
  const box = w().querySelector('[data-rv-overrule] textarea');
  assert.equal(w().querySelector('[data-rv-overrule] label').textContent, 'To overrule, say what to do instead');
  const send = [...w().querySelectorAll('[data-rv-overrule] button')].find((b) => b.textContent === 'Overrule');
  send.click();
  await p.waitFor(() => /Say what to do instead first/.test(w().querySelector('[data-rv-overrule] .rv-status').textContent), 'no prompt for the missing comment');
  assert.deepEqual(posts(p), []);
  p.type(box, 'Pick B: it is cheaper.');
  send.click();
  await p.waitFor(() => w().querySelector('[data-rv-state]').textContent === 'Overruled', 'the overrule never showed');
  assert.deepEqual(posts(p), [{ note: 'A', verdict: 'overrule', comment: 'Pick B: it is cheaper.' }]);
  await p.waitFor(() => !w().querySelector('[data-rv-overrule]'), 'the box goes once it is saved');
  // Cancel closes the box with nothing saved
  const r = await page({ before: shown });
  wrap(r, 'note:A').querySelector('[data-verdict="overrule"]').click();
  await r.waitFor(() => wrap(r, 'note:A').querySelector('[data-rv-overrule]'), 'the overrule box never opened');
  [...wrap(r, 'note:A').querySelectorAll('[data-rv-overrule] button')].find((b) => b.textContent === 'Cancel').click();
  await r.waitFor(() => !wrap(r, 'note:A').querySelector('[data-rv-overrule]'), 'Cancel never closed it');
  assert.deepEqual(posts(r), []);
});

test('Overrule always opens its box, with what was said before in it; once overruled, what was said shows, to edit or take back', async () => {
  const p = await page({ before: shown, state: { ...STATE, answers: [{ note: 'A', comment: 'Why not B.' }] } });
  const w = () => wrap(p, 'note:A');
  const box = () => w().querySelector('[data-rv-overrule] textarea');
  const press = (name) => [...w().querySelectorAll('button')].filter((b) => b.textContent === name).at(-1).click();
  press('Overrule');
  await p.waitFor(box, 'the overrule box never opened');
  assert.equal(box().value, 'Why not B.');
  assert.equal(box().ownerDocument.activeElement, box(), 'typing starts in it');
  assert.deepEqual(posts(p), [], 'nothing saved yet');
  press('Overrule');
  await p.waitFor(() => w().querySelector('[data-rv-instead]'), 'what was said never showed');
  assert.deepEqual(posts(p), [{ note: 'A', comment: 'Why not B.', verdict: 'overrule' }]);
  assert.equal(w().querySelector('[data-rv-instead] blockquote').textContent, 'Why not B.');
  assert.equal(box(), null);
  // Edit and Overrule open the same box
  for (const [name, text] of [['Edit', 'Pick B.'], ['Overrule', 'Pick C.']]) {
    const was = w().querySelector('[data-rv-instead] blockquote').textContent;
    press(name);
    await p.waitFor(box, `${name} never opened the box`);
    assert.equal(box().value, was);
    assert.equal(w().querySelector('[data-rv-state]').textContent, 'Overruled', 'it stays overruled meanwhile');
    p.type(box(), text);
    press('Save');
    await p.waitFor(() => w().querySelector('[data-rv-instead] blockquote')?.textContent === text, 'the edit never showed');
    assert.deepEqual(posts(p).at(-1), { note: 'A', comment: text, verdict: 'overrule' });
  }
  press('Take back overrule');
  await p.waitFor(() => w().querySelector('[data-rv-state]').textContent === 'Not decided', 'the overrule never went');
  assert.deepEqual(posts(p).at(-1), { note: 'A', comment: 'Pick C.' });
  assert.equal(w().querySelector('[data-rv-instead]'), null);
});

test('Cancel drops what was typed in the overrule box, and it opens again with what is saved', async () => {
  const p = await page({ before: shown, state: { ...STATE, answers: [{ note: 'A', verdict: 'overrule', comment: 'Pick B.' }] } });
  const w = () => wrap(p, 'note:A');
  const box = () => w().querySelector('[data-rv-overrule] textarea');
  const press = (name) => [...w().querySelectorAll('button')].find((b) => b.textContent === name).click();
  press('Edit');
  await p.waitFor(box, 'the box never opened');
  p.type(box(), 'Pick C, no');
  await p.waitFor(() => keptDraft(p.w, 'note:A|overrule') === 'Pick C, no', 'the draft was never kept');
  press('Cancel');
  await p.waitFor(() => w().querySelector('[data-rv-instead]'), 'Cancel never closed it');
  assert.equal(keptDraft(p.w, 'note:A|overrule'), null);
  press('Edit');
  await p.waitFor(box, 'the box never opened again');
  assert.equal(box().value, 'Pick B.');
  assert.deepEqual(posts(p), []);
});

test('an overrule typed and not saved is in its box after a reload, which does not take the focus', async () => {
  const p = await page({
    before: (w) => {
      shown(w);
      w.sessionStorage.setItem(`review-drafts:${w.location.pathname}`, JSON.stringify({ 'note:A|overrule': { text: 'Pick C', base: '', about: 'x' } }));
    },
  });
  const box = () => wrap(p, 'note:A').querySelector('[data-rv-overrule] textarea');
  await p.waitFor(box, 'the box never showed');
  assert.equal(box().value, 'Pick C');
  assert.notEqual(p.w.document.activeElement, box());
});

test('an overrule recorded with nothing said asks for it', async () => {
  const p = await page({ state: { ...STATE, answers: [{ note: 'A', verdict: 'overrule' }] } });
  const said = wrap(p, 'note:A').querySelector('[data-rv-instead]');
  assert.match(said.textContent, /Nothing said yet/);
  [...said.querySelectorAll('button')].find((b) => b.textContent === 'Say what').click();
  await p.waitFor(() => wrap(p, 'note:A').querySelector('[data-rv-overrule] textarea'), 'the box never opened');
});

test('a choice reworded since it was accepted says so, with neither button pressed; Accept accepts it as it reads now', async () => {
  const p = await page({ state: { ...STATE, answers: [{ note: 'A', verdict: 'accept', outdated: ['verdict'] }] } });
  const w = () => wrap(p, 'note:A');
  assert.match(w().querySelector('[data-rv-state]').textContent, /^Changed since you accepted it/);
  assert.deepEqual([...w().querySelectorAll('[aria-pressed]')].map((b) => b.getAttribute('aria-pressed')), ['false', 'false']);
  w().querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => w().querySelector('[data-rv-state]').textContent === 'Accepted', 'the accept never showed');
  assert.equal(posts(p).length, 1);
  assert.equal(posts(p)[0].verdict, 'accept');
});

test('an answer: kept in the tab while typed, saved by Ctrl+Enter once; saved elsewhere meanwhile, it asks which to keep', async () => {
  const p = await page();
  const box = wrap(p, 'note:Q').querySelector('textarea[data-rv-answer]');
  const field = box.closest('.rv-field');
  assert.equal(field.querySelector('label').textContent, 'Your answer');
  assert.equal(field.querySelector('label').htmlFor, box.id);
  assert.equal(field.querySelector('.rv-btn').textContent, 'Save answer');
  assert.equal(field.querySelector('.rv-hint').textContent, 'Ctrl+Enter to save');
  p.type(box, 'The platform team');
  assert.equal(keptDraft(p.w, 'note:Q|answer'), 'The platform team');
  // the state comes back with something else saved: what is typed stays
  await p.push({ ...p.server.state, answers: [{ note: 'Q', answer: 'Someone' }] });
  assert.equal(box.value, 'The platform team');
  const newer = () => field.querySelector('.rv-newer');
  assert.equal(newer().querySelector('blockquote').textContent, 'Someone', 'the newer saved text shows');
  p.key(box, 'Enter', { ctrlKey: true });
  await settle(20);
  assert.equal(posts(p).length, 0, 'nothing is saved over it unasked');
  assert.equal(field.querySelector('.rv-status').textContent, 'Choose between the saved text and yours first');
  [...newer().querySelectorAll('button')].find((b) => b.textContent === 'Keep mine').click();
  await p.waitFor(() => !newer(), 'the choice never went');
  p.key(box, 'Enter');
  assert.equal(posts(p).length, 0, 'plain Enter is a new line');
  p.key(box, 'Enter', { ctrlKey: true });
  await settle(0);
  p.key(box, 'Enter', { ctrlKey: true });
  await p.waitFor(() => field.querySelector('.rv-status').textContent === 'Saved', 'the answer was never saved');
  assert.deepEqual(posts(p), [{ note: 'Q', answer: 'The platform team' }], 'sent once');
  assert.equal(field.querySelector('.rv-status').textContent, 'Saved');
  assert.equal(keptDraft(p.w, 'note:Q|answer'), null);
  assert.ok(p.q('#note-q').hasAttribute('data-rv-done'));
  p.type(box, 'The platform team, for now');
  assert.equal(field.querySelector('.rv-status').textContent, '', '"Saved" was about the text as it was');
  // a page loaded later finds what was kept
  const again = await page({ before: (w) => w.sessionStorage.setItem('review-draft:/|note:Q|answer', 'kept') });
  assert.equal(wrap(again, 'note:Q').querySelector('[data-rv-answer]').value, 'kept');
});

test('cases: the tick records the page\'s version, shows on every copy of the requirement, and clears "unchecked"; missing cases are added and removed', async () => {
  const p = await page();
  const own = wrap(p, 'on:req');
  const row = again(p).querySelector('[data-rv="on:req"]');
  own.querySelector('[data-rv-cases]').click();
  await p.waitFor(() => row.querySelector('[data-rv-cases]').checked, 'the tick never showed');
  assert.deepEqual(p.server.posts.at(-1), ['answer', { on: 'req', cases: 'reviewed', seen: 'v1' }]);
  assert.equal(row.querySelector('[data-rv-cases]').checked, true, 'the card row shows it too');
  assert.equal(p.q('#req [data-case-state]'), null);
  assert.ok(p.q('#req').hasAttribute('data-rv-done'));
  assert.equal(again(p).hasAttribute('data-rv-done'), true, 'the card row is as finished as the entry');
  // a missing case, by Enter in its one-line box
  const add = own.querySelector('.rv-add-case input.rv-text');
  assert.equal(own.querySelector('.rv-more > summary').textContent, 'add a missing case');
  assert.equal(add.closest('.rv-field').querySelector('.rv-hint').textContent, 'Enter to save');
  p.type(add, '  an empty file  ');
  assert.equal(keptDraft(p.w, 'on:req|missing'), '  an empty file  ');
  p.key(add, 'Enter');
  await p.waitFor(() => add.value === '' && row.querySelector('.rv-missing li .rv-btn'), 'the missing case never showed');
  assert.deepEqual(posts(p).at(-1), { on: 'req', cases: 'reviewed', missing: ['an empty file'] });
  assert.equal(add.value, '', 'the box empties for the next one');
  const rm = row.querySelector('.rv-missing li .rv-btn');
  assert.equal(rm.getAttribute('aria-label'), 'Remove missing case: an empty file');
  rm.click();
  await p.waitFor(() => own.querySelectorAll('.rv-missing li').length === 0, 'the missing case never went');
  assert.deepEqual(posts(p).at(-1), { on: 'req', cases: 'reviewed' });
  assert.equal(own.querySelectorAll('.rv-missing li').length, 0);
  // the cases changed since: the tick no longer counts, and the page says why
  await p.push({ ...p.server.state, answers: [{ on: 'req', cases: 'reviewed', casesChanged: 'changed' }, { on: 'low', cases: 'reviewed', missing: ['x'] }] });
  assert.equal(own.querySelector('[data-rv-cases]').checked, false);
  assert.equal(own.querySelector('[data-rv-changed]').hidden, false);
  assert.equal(own.querySelector('[data-rv-changed]').textContent, 'Changed since you marked the cases checked. Read them again, then tick the box.');
  assert.equal(p.q('#req [data-case-state]').textContent, ' · changed since checked');
  // a routine one shows what was saved, with nothing to tick
  const low = wrap(p, 'on:low');
  assert.equal(low.querySelector('[data-rv-cases]'), null);
  assert.equal(low.querySelector('[data-rv-reviewed]').hidden, false);
  assert.equal(low.querySelector('[data-rv-missing]').getAttribute('aria-label'), 'Missing cases');
  assert.equal(low.querySelector('[data-rv-missing] li span').textContent, 'x');
});

test('findings are agreed unless dismissed: Dismiss, and the list’s approval box for the rest', async () => {
  const p = await page();
  const text = (id) => wrap(p, id).querySelector('[data-rv-state]').textContent;
  assert.equal(text('finding:F1'), 'Not rated yet. Agreed when you approve the list');
  assert.equal(text('at:findings'), 'Not approved yet. Ticking it agrees with every finding here you haven’t dismissed.');
  assert.equal(wrap(p, 'at:findings').querySelector('[data-verdict="accept"]').getAttribute('aria-checked'), 'false');
  wrap(p, 'finding:F1').querySelector('[data-verdict="overrule"]').click();
  await p.waitFor(() => text('finding:F1') === 'Dismissed', 'the dismissal never showed');
  assert.deepEqual(posts(p).at(-1), { finding: 'F1', verdict: 'overrule', seen: 'v1' });
  assert.equal(text('finding:F1'), 'Dismissed');
  assert.ok(p.q('#f1').hasAttribute('data-rv-done'));
  wrap(p, 'at:findings').querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => text('finding:F2') === 'Agreed with the list', 'the approval never showed');
  assert.deepEqual(posts(p).at(-1), { at: 'findings', verdict: 'accept', seen: 'v1' });
  assert.equal(text('at:findings'), 'Approved, covering the findings listed then. A finding added or changed later needs a new approval.');
  assert.equal(wrap(p, 'at:findings').querySelector('[data-verdict="accept"]').getAttribute('aria-checked'), 'true');
  assert.equal(text('finding:F2'), 'Agreed with the list');
  assert.ok(p.q('#f2').hasAttribute('data-rv-done'));
  assert.equal(p.q('.pw-pill-text').textContent, '3 left to decide', 'the list is no longer left');
});

test('what a finding says of itself: a comment is the agent’s to answer, a record from before its wording was kept, an unused decision', async () => {
  const doubt = { target: 'finding:F2', level: 'skip', page: 'low', factors: {}, holds: 'its rating is in doubt' };
  const p = await page({ state: { ...STATE,
    findings: [{ ...STATE.findings[0], ignored: 'it doesn’t say which wording it is about (no `of`)' }, STATE.findings[1]],
    attention: { canCorrect: false, correctable: [], items: { 'finding:F2': doubt } },
    answers: [{ finding: 'F1', comment: 'hm', outdated: ['comment'] }] } });
  const text = (id) => wrap(p, id).querySelector('[data-rv-state]').textContent;
  assert.match(text('finding:F1'), /^Your comment has no answer yet\. Nothing is done here until it has, and there’s nothing for you to do\. A decision on record isn’t used: it doesn’t say which wording/);
  assert.equal(text('finding:F2'), 'Waits for you: its rating is in doubt. Agreed when you approve the list');
  const now = async (answers, id, want) => {
    p.server.state.answers = answers;
    p.push();
    await p.waitFor(() => want.test(text(id)), `${id} never said ${want}`).catch((e) => { throw new Error(`${e.message}; it says: ${text(id)}`); });
  };
  const OLD = /recorded before findings’ wording was kept, so it can’t be matched/;
  await now([{ finding: 'F2', outcome: 'x', status: 'fixed', outdated: ['outcome', 'unrecorded:outcome'] }], 'finding:F2', OLD);
  assert.doesNotMatch(text('finding:F2'), /Found again/);
  await now([{ finding: 'F2', outcome: 'x', status: 'fixed', outdated: ['outcome'] }], 'finding:F2', /^Found again since the outcome below/);
  await now([{ finding: 'F2', verdict: 'overrule', outdated: ['verdict', 'unrecorded:verdict'] }], 'finding:F2', OLD);
  await now([{ at: 'findings', verdict: 'accept', outdated: ['F1', 'F2', 'unrecorded:verdict'] }], 'at:findings', OLD);
  await now([{ finding: 'F2', outcome: 'x', status: 'fixed', comment: 'Thanks', outdated: ['comment'] }], 'finding:F2', /^Fixed: nothing to decide\. What you wrote has no answer yet$/);
  p.server.state.attention.items['finding:F2'] = { ...doubt, holds: null, specialistState: { state: 'waiting', specialist: 'security' } };
  await now([{ at: 'findings', verdict: 'accept', outdated: [] }], 'at:findings', /^Approved, covering the findings listed then\. A finding added or changed later needs a new approval\. 1 finding is with a specialist, so not yours to approve\.$/);
  // when it was approved, and what came since
  p.server.state.attention.items['finding:F2'] = { ...doubt, holds: null };
  await now([{ at: 'findings', verdict: 'accept', 'verdict-at': '2026-12-21T06:30:00.000Z', outdated: ['F1'] }], 'at:findings', /^Approved .*2026.*, but 1 finding came or changed since and isn’t covered: tick it to approve the list as it is now, or take the approval back\.$/);
  assert.equal(wrap(p, 'at:findings').querySelector('[data-verdict="accept"]').getAttribute('aria-checked'), 'mixed');
  // a finding with a specialist is never covered by an approval, but it didn't come or change since: it isn't counted so
  p.server.state.attention.items['finding:F2'] = { ...doubt, holds: null, specialistState: { state: 'waiting', specialist: 'security' } };
  await now([{ at: 'findings', verdict: 'accept', 'verdict-at': '2026-12-21T06:30:00.000Z', outdated: ['F1', 'F2'] }], 'at:findings', /^Approved .*2026.*, but 1 finding came or changed since and isn’t covered: tick it to approve the list as it is now, or take the approval back\. 1 finding is with a specialist, so not yours to approve\.$/);
  // half-ticked, the approval can be taken back without first approving what came since
  const sent = posts(p).length;
  wrap(p, 'at:findings').querySelector('[data-take-back]').click();
  await p.waitFor(() => posts(p).length > sent, 'taking the approval back sent nothing');
  assert.equal(posts(p).length, sent + 1, 'one save, not an approval and then its withdrawal');
  assert.equal(posts(p).at(-1).at, 'findings');
  assert.notEqual(posts(p).at(-1).verdict, 'accept');
  await now([{ at: 'findings', verdict: 'accept', outdated: [] }], 'at:findings', /^Approved, covering/);
  assert.equal(wrap(p, 'at:findings').querySelector('[data-take-back]'), null, 'only a half-ticked box has it');
});

test('a verdict names the version it was given on, with what has come back since; a comment sends no verdict', async () => {
  const p = await page({ state: { ...STATE, version: 'v1.r1' } });
  const dismiss = () => wrap(p, 'finding:F1').querySelector('[data-verdict="overrule"]');
  p.server.state.version = 'v1.r2'; // something came back to the reviewer: the page shows it, and has nothing to reload
  p.server.state.answers = [{ finding: 'F2', outcome: 'No', status: 'not-fixed', outdated: [] }];
  p.push();
  await p.waitFor(() => /^Handed back/.test(wrap(p, 'finding:F2').querySelector('[data-rv-state]').textContent), 'never handed back');
  assert.equal(p.q('.rv-notice, .ia-notice'), null);
  dismiss().click();
  await p.waitFor(() => dismiss().getAttribute('aria-pressed') === 'true', 'never dismissed');
  assert.deepEqual(posts(p).at(-1), { finding: 'F1', verdict: 'overrule', seen: 'v1.r2' });
  p.openOn('finding:F1', 'comment');
  const box = p.q('.ia-panel textarea');
  Object.getOwnPropertyDescriptor(p.w.HTMLTextAreaElement.prototype, 'value').set.call(box, 'why');
  box.dispatchEvent(new p.w.Event('input', { bubbles: true }));
  box.closest('form').requestSubmit();
  await p.waitFor(() => posts(p).at(-1).comment === 'why', 'the comment was never sent');
  assert.deepEqual(posts(p).at(-1), { finding: 'F1', comment: 'why' });
  p.server.state.answers = [{ finding: 'F1', verdict: 'overrule', comment: 'why', outdated: [] }];
  p.push();
  await p.waitFor(() => dismiss().getAttribute('aria-pressed') === 'true', 'the dismissal never came back');
  dismiss().click();
  await p.waitFor(() => posts(p).length === 3, 'never taken back');
  assert.deepEqual(posts(p).at(-1), { finding: 'F1', verdict: null, comment: 'why', seen: 'v1.r2' });
});

test('The list’s approval box is also at the end of the findings: one box drawn twice, so pressing either shows in both', async () => {
  const p = await page();
  const both = () => [...p.d.querySelectorAll('[data-rv="at:findings"]')];
  assert.equal(both().length, 2);
  const [top, end] = both();
  assert.ok(top.closest('.doc-list-bar').previousElementSibling === p.q('[data-target="at:findings"] > [data-target-head]'));
  assert.equal(p.q('[data-target="at:findings"]').lastElementChild, end);
  const state = (w) => [w.querySelector('[data-verdict="accept"]').getAttribute('aria-checked'), w.querySelector('[data-rv-state]').textContent];
  assert.deepEqual(state(top), state(end));
  end.querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => state(top)[0] === 'true', 'the top button never showed the bottom one\'s approval');
  assert.deepEqual(state(top), state(end));
  assert.match(state(top)[1], /^Approved, covering the findings listed then/);
  assert.equal(posts(p).filter((b) => b.at === 'findings').length, 1);
  top.querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => state(end)[0] === 'false', 'the bottom button never showed the top one\'s take-back');
  assert.deepEqual(state(top), state(end));
});

test('a proposed answer used in the panel replaces what was typed in the answer box, and its draft', async () => {
  const pv = { fp: 'f1', status: 'open', kind: 'answer', replace: false, elsewhere: false, targetName: 'the note “Who owns it?”', fields: { answer: 'The data team' }, recorded: {}, target: { note: 'Q' } };
  const q = { id: 'q1', note: 'Q', text: 'Who?', status: 'answered', replied: 'r1', replyTree: markdown('Them.'), proposalView: pv };
  const p = await page({ state: { ...STATE, seen: { q1: 'r1' }, questions: [q] } });
  const box = wrap(p, 'note:Q').querySelector('[data-rv-answer]');
  p.type(box, 'half typed');
  p.server.proposal = () => ({ entry: { note: 'Q', answer: 'The data team', 'proposed-by': 'q1' }, question: { ...q, proposalView: { ...pv, status: 'used' } } });
  p.acts('note:Q').querySelector('.ia-mark').click();
  p.panel().querySelector('[data-prop="use"]').click();
  await p.waitFor(() => box.value === 'The data team', 'the proposed answer never replaced the text');
  assert.equal(box.value, 'The data team');
  assert.equal(keptDraft(p.w, 'note:Q|answer'), null);
});

test('while the server can\'t be reached the senders are off and say why; the boxes stay editable', async () => {
  const p = await page();
  await p.server.stream.error(new Error('dropped'));
  await p.waitFor(() => p.d.querySelector('.rv [data-verdict]')?.disabled, 'the page never noticed the connection was lost');
  const why = 'Not connected to the review server; nothing can be saved yet';
  for (const b of p.d.querySelectorAll('.rv [data-verdict], .rv [data-rv-cases], .rv-field .rv-btn')) {
    assert.equal(b.disabled, true);
    assert.equal(b.title, why);
  }
  const box = wrap(p, 'note:Q').querySelector('[data-rv-answer]');
  assert.equal(box.disabled, false);
  p.type(box, 'still typing');
  p.key(box, 'Enter', { ctrlKey: true });
  await p.waitFor(() => box.closest('.rv-field').querySelector('.rv-status').textContent === why, 'the reason was never said');
  assert.equal(box.closest('.rv-field').querySelector('.rv-status').textContent, why);
  assert.equal(posts(p).length, 0);
  // the hint is for keyboards, and keeps its place
  assert.match(CONTROLS_CSS, /@media \(hover: none\), \(pointer: coarse\) \{ \.rv-hint \{ display: none; \} \}/);
  assert.match(CONTROLS_CSS, /\.rv-field:focus-within \.rv-hint \{ visibility: visible; \}/);
});

test('a choice rated Skip is not left to decide and does not block All decided, but can still be decided; a normal one counts', async () => {
  const notes = [{ note: 'A', kind: 'choice', name: 'Pick A', level: 'low' }, { note: 'B', kind: 'choice', name: 'Pick B', level: 'normal' }];
  const state = { ...STATE, notes, items: [], findings: [], walkthrough: [], summaryLive: { targets: ['note:A', 'note:B'] } };
  const summaryLive = { targets: ['A', 'B'], one: '{n} choice was made here: tick it first.', many: '{n} choices were made here: tick them first.' };
  const p = await page({ state, doc: docOf(state, { summary: 'S.', summaryLive }) });
  assert.deepEqual(p.errors, []);
  const text = (id) => wrap(p, id).querySelector('[data-rv-state]').textContent;
  const pill = () => p.q('.pw-pill-text').textContent;
  const live = () => p.q('[data-live-left]');
  assert.equal(pill(), '1 left to decide');
  assert.equal(live().hidden, false);
  assert.equal(live().textContent, '1 choice was made here: tick it first.');
  assert.equal(wrap(p, 'note:A').querySelector('[data-rv-skip]').textContent, 'Rated Skip: goes ahead as chosen unless you overrule it');
  assert.equal(wrap(p, 'note:B').querySelector('[data-rv-skip]'), null);
  // the Skip one is still decidable, and her answer is recorded
  wrap(p, 'note:A').querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => text('note:A') === 'Accepted', 'the accept never showed');
  assert.deepEqual(posts(p).at(-1), { note: 'A', verdict: 'accept', seen: 'v1' });
  assert.equal(wrap(p, 'note:A').querySelector('[data-rv-skip]'), null);
  assert.equal(pill(), '1 left to decide');
  // only the normal one stands between her and All decided
  wrap(p, 'note:B').querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => pill() === 'All decided', 'All decided never showed');
  assert.ok(!live() || live().hidden);
});

test('the line about choices still to make counts one whose key has a space, as the page writes it', async () => {
  const key = 'writes.nothing else';
  const state = { ...STATE, notes: [{ note: key, kind: 'choice', name: 'Pick', level: 'normal' }], items: [], findings: [], walkthrough: [] };
  const doc = docOf(state, { summary: 'S.', summaryLive: { targets: [key], one: '{n} choice was made here.', many: '{n} choices were made here.' } });
  const p = await page({ state: { ...state, summaryLive: documentOf(doc).summaryLive }, doc });
  assert.deepEqual(p.errors, []);
  assert.equal(p.q('[data-live-left]').textContent, '1 choice was made here.');
  wrap(p, `note:${key}`).querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => p.q('[data-live-left]')?.hidden ?? true, 'the line never went');
  assert.deepEqual(posts(p).at(-1), { note: key, verdict: 'accept', seen: 'v1' });
});

// ---- A save that failed, and Retry ----
const fieldOf = (box) => box.closest('.rv-field');
const statusOf = (box) => fieldOf(box).querySelector('.rv-status').textContent;
const retryOf = (p, id) => [...wrap(p, id).querySelectorAll('.rv-fail button')].find((b) => b.textContent === 'Retry');
async function failed(p, id) {
  await p.waitFor(() => retryOf(p, id), 'the failed save was never said');
  p.server.offline = false;
}

test('Retry saves the answer as the box has it now, not as it was when the save failed', async () => {
  const p = await page();
  const box = wrap(p, 'note:Q').querySelector('[data-rv-answer]');
  p.server.offline = true;
  p.type(box, 'The platform team');
  p.key(box, 'Enter', { ctrlKey: true });
  await failed(p, 'note:Q');
  await p.waitFor(() => /^Not saved: /.test(statusOf(box)), 'the box never said so');
  p.type(box, 'The data team');
  retryOf(p, 'note:Q').click();
  await p.waitFor(() => statusOf(box) === 'Saved', 'the retry was never saved');
  assert.deepEqual(posts(p), [{ note: 'Q', answer: 'The data team' }]);
  assert.equal(box.value, 'The data team');
  assert.equal(retryOf(p, 'note:Q'), undefined);
  assert.equal(keptDraft(p.w, 'note:Q|answer'), null, 'nothing is left unsaved');
});

test('Retry sends an overrule whose box was sent as it was filled in', async () => {
  const p = await page({ state: { ...STATE, answers: [{ note: 'A', comment: 'Why not B.' }] } });
  const w = () => wrap(p, 'note:A');
  const press = (name) => [...w().querySelectorAll('button')].filter((b) => b.textContent === name).at(-1).click();
  press('Overrule');
  await p.waitFor(() => w().querySelector('[data-rv-overrule]'), 'the box never opened');
  p.server.offline = true;
  press('Overrule');
  await failed(p, 'note:A');
  retryOf(p, 'note:A').click();
  await p.waitFor(() => w().querySelector('[data-rv-instead]'), 'the retry was never saved');
  assert.deepEqual(posts(p), [{ note: 'A', comment: 'Why not B.', verdict: 'overrule' }]);
});

test('"Saved" is said only of what the server has: not of text typed or cleared while the save was on its way, nor after another save replaced it', async () => {
  const p = await page();
  const box = wrap(p, 'note:Q').querySelector('[data-rv-answer]');
  const seen = [];
  new p.w.MutationObserver(() => { if (statusOf(box) === 'Saved') seen.push(box.value); }).observe(fieldOf(box), { childList: true, subtree: true, characterData: true });
  // holds each save back until let go
  const through = p.w.fetch;
  let letGo;
  p.w.fetch = async (...args) => {
    if (/Answer/.test(args[1]?.body ?? '')) await new Promise((r) => { letGo = r; });
    return through(...args);
  };
  for (const [sent, since] of [['One', 'One and two'], ['Three', '']]) {
    letGo = null;
    p.type(box, sent);
    p.key(box, 'Enter', { ctrlKey: true });
    await p.waitFor(() => letGo, 'the save never went');
    p.type(box, since);
    const n = posts(p).length;
    letGo();
    await p.waitFor(() => posts(p).length > n, 'the save never arrived');
    await settle(60);
    assert.equal(box.value, since);
    assert.equal(statusOf(box), '', `"${since}" is not saved`);
  }
  assert.deepEqual(seen, []);
  p.w.fetch = through;
  p.type(box, 'Four ');
  p.key(box, 'Enter', { ctrlKey: true });
  await p.waitFor(() => statusOf(box) === 'Saved', 'the answer was never saved');
  // saved from another tab: nothing here is unsaved, so the box shows it
  box.focus();
  await p.push({ ...p.server.state, answers: [{ note: 'Q', answer: 'Five' }] });
  await p.waitFor(() => statusOf(box) === '', '"Saved" stayed on a text that is no longer the saved one');
  assert.equal(box.value, 'Five');
});

test('an overrule that fails keeps its box, and Retry saves what is in it, or in the one opened since', async () => {
  const p = await page();
  const w = () => wrap(p, 'note:A');
  const box = () => w().querySelector('[data-rv-overrule] textarea');
  const press = (name) => [...w().querySelectorAll('button')].filter((b) => b.textContent === name).at(-1).click();
  for (const reopened of [false, true]) {
    press('Overrule');
    await p.waitFor(box, 'the overrule box never opened');
    p.server.offline = true;
    p.type(box(), 'Pick B');
    p.key(box(), 'Enter', { ctrlKey: true });
    await failed(p, 'note:A');
    assert.equal(box().value, 'Pick B');
    assert.equal(w().querySelector('[data-rv-state]').textContent, 'Not decided');
    if (reopened) {
      await p.push(undefined, () => !w().querySelector('[data-verdict]').disabled); // connected again
      press('Cancel');
      await p.waitFor(() => !box(), 'Cancel never closed it');
      press('Overrule');
      await p.waitFor(box, 'the box never opened again');
    }
    p.type(box(), 'Pick C');
    retryOf(p, 'note:A').click();
    await p.waitFor(() => !box(), 'the box never went');
    assert.deepEqual(posts(p).at(-1), { note: 'A', verdict: 'overrule', comment: 'Pick C' });
    await p.push({ ...p.server.state, answers: [] }, () => w().querySelector('[data-rv-state]').textContent === 'Not decided');
  }
});

test('Retry on a missing case adds or removes it in the list as it is by then', async () => {
  const p = await page();
  const own = wrap(p, 'on:req');
  const add = own.querySelector('.rv-add-case input.rv-text');
  p.server.offline = true;
  p.type(add, 'an empty file');
  p.key(add, 'Enter');
  await failed(p, 'on:req');
  // another was added meanwhile, from somewhere else
  await p.push({ ...p.server.state, answers: [{ on: 'req', missing: ['a huge file'] }] }, () => own.querySelector('.rv-missing li'));
  p.type(add, 'an empty file, read twice');
  retryOf(p, 'on:req').click();
  await p.waitFor(() => add.value === '', 'the retry was never saved');
  assert.deepEqual(posts(p).at(-1), { on: 'req', missing: ['a huge file', 'an empty file, read twice'] });
  await p.waitFor(() => own.querySelectorAll('.rv-missing li').length === 2, 'the list never showed both');
  p.server.offline = true;
  own.querySelector('.rv-missing li .rv-btn').click();
  await failed(p, 'on:req');
  await p.push({ ...p.server.state, answers: [{ on: 'req', missing: ['a link', 'a huge file'] }] }, () => /a link/.test(own.querySelector('.rv-missing li').textContent));
  retryOf(p, 'on:req').click();
  await p.waitFor(() => own.querySelectorAll('.rv-missing li').length === 1, 'the case never went');
  assert.deepEqual(posts(p).at(-1), { on: 'req', missing: ['a link'] });
});

test('a question decided somewhere else has no box, unless an answer given before is there to take back', async () => {
  const doc = docOf(STATE);
  for (const s of doc.sections) for (const b of s.blocks) for (const i of b.items ?? []) if (i.target?.note === 'Q') i.accepts = ['comment'];
  const state = { ...STATE, notes: [STATE.notes[0], { ...STATE.notes[1], asks: false }] };
  const p = await page({ doc, state });
  assert.ok(p.q('[data-target="note:Q"]'));
  assert.equal(wrap(p, 'note:Q'), null);
  assert.ok(wrap(p, 'note:A'));
  const had = await page({ doc, state: { ...state, answers: [{ note: 'Q', answer: 'Sam does' }] } });
  assert.equal(wrap(had, 'note:Q').querySelector('textarea').value, 'Sam does');
  assert.equal(wrap(had, 'note:Q').querySelector('[data-verdict]'), null);
});

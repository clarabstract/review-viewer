// The review controls in the page itself (src/ui/NoteControls.jsx, in the
// browser bundle), in jsdom against a stand-in server: where they go,
// verdicts and the overrule's comment box, answers and the keyboard, cases
// and missing cases, findings and Approve list, an entry the reviewer chose,
// and what is off while the server can't be reached.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { renderDoc } from '../src/review-doc.mjs';
import { CONTROLS_CSS } from '../src/ui/css.mjs';
import { closeReviewPages, reviewPage } from './review-page.mjs';

after(closeReviewPages);

const BODY = `
<header data-progress-after><h1>The plan</h1></header>
<main>
<aside id="note-a" data-target="note:A" data-accepts="verdict comment"><p data-target-head>Pick A</p></aside>
<aside id="note-q" data-target="note:Q" data-accepts="answer comment"><p data-target-head>Who owns it?</p></aside>
<article id="req" data-target="on:req" data-accepts="cases comment" data-attention="high"><h4 data-target-head>The requirement<span data-case-state> · unchecked</span></h4></article>
<article id="low" data-target="on:low" data-accepts="cases comment" data-attention="low"><h4 data-target-head>A routine one</h4></article>
<ul><li data-target="on:req" data-accepts="cases comment" data-attention="high"><span data-target-head>The requirement, in a card</span><div data-cases-fold>its cases</div></li></ul>
<section data-target="at:findings" data-accepts="verdict comment"><h2 data-target-head>Findings</h2>
  <div id="f1" data-target="finding:F1" data-accepts="verdict comment"><p data-target-head>F1</p></div>
  <div id="f2" data-target="finding:F2" data-accepts="verdict comment"><p data-target-head>F2</p></div>
</section>
<template><aside data-target="note:A" data-accepts="verdict comment"><p data-target-head>A copy</p></aside></template>
<div data-preview hidden><aside data-target="note:A" data-accepts="verdict comment"><p data-target-head>In the preview</p></aside></div>
</main>`;
const STATE = {
  version: 'v1',
  solution: 'sol',
  reviewer: 'clara',
  seen: {},
  notes: [{ note: 'A', kind: 'choice', name: 'Pick A', level: 'high' }, { note: 'Q', kind: 'unresolved', name: 'Who owns it?' }],
  items: [{ on: 'req', type: 'requirement', dom: 'req' }, { on: 'low', type: 'requirement', dom: 'low' }],
  findings: [{ finding: 'F1', dom: 'f1' }, { finding: 'F2', dom: 'f2' }],
  walkthrough: [{ at: 'findings', name: 'Findings', accepts: ['verdict', 'comment'] }],
  answers: [],
  questions: [],
  stale: {},
};
// jsdom lays nothing out: what is not hidden counts as shown
const shown = (w) => Object.defineProperty(w.HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return this.closest('[hidden]') ? null : this.parentElement; } });
const page = (opts = {}) => reviewPage({ state: STATE, body: BODY, ...opts });
const wrap = (p, id) => p.q(`[data-rv="${id}"]`);
const posts = (p) => p.server.posts.filter(([u]) => u === 'answer').map(([, b]) => b);

test('each target the state has gets its controls at its end, Approve list under its heading; copies and previews get none', async () => {
  const p = await page();
  assert.deepEqual(p.errors, []);
  const where = (id) => wrap(p, id).parentElement;
  assert.ok(where('note:A').matches('[data-rv-mount][data-rv-host]'));
  assert.equal(where('note:A').parentElement, p.q('#note-a'));
  assert.equal(p.q('#note-a').lastElementChild, where('note:A'));
  assert.equal(where('at:findings').previousElementSibling, p.q('[data-target="at:findings"] > [data-target-head]'));
  assert.equal(where('finding:F1').parentElement, p.q('#f1'));
  assert.deepEqual([...p.d.querySelectorAll('[data-rv]')].map((x) => [x.getAttribute('data-rv'), x.className]), [
    ['note:A', 'rv rv-note'],
    ['note:Q', 'rv rv-note'],
    ['on:req', 'rv rv-req'],
    ['on:low', 'rv rv-req rv-req-routine'],
    ['on:req', 'rv rv-req'],
    ['at:findings', 'rv rv-approve'],
    ['finding:F1', 'rv rv-finding'],
    ['finding:F2', 'rv rv-finding'],
    ['at:findings', 'rv rv-approve'],
  ]);
  assert.equal(p.q('[data-cases-fold] > [data-rv-host] > [data-rv="on:req"]').className, 'rv rv-req', 'the card row has the entry\'s controls, in its fold');
  assert.equal(p.q('template').content.querySelector('.rv'), null);
  assert.equal(p.q('[data-preview] .rv'), null);
  // the progress line, where the page says
  const line = p.q('header[data-progress-after] + [data-rv-progress] > .rv-progress');
  assert.equal(line.querySelector('.rv-progress-text').textContent, '0 of 1 rated Look decided, 0 of 2 notes in all · 2 findings, list not approved');
  assert.equal(line.querySelector('.rv-btn').textContent, 'Hide finished items');
});

test('a verdict: pressed shows it and the note counts as done; pressed again takes it back', async () => {
  const p = await page();
  const btn = (v) => wrap(p, 'note:A').querySelector(`[data-verdict="${v}"]`);
  const state = () => wrap(p, 'note:A').querySelector('[data-rv-state]').textContent;
  assert.equal(state(), 'Not decided');
  btn('accept').click();
  await p.waitFor(() => state() === 'Accepted', 'the verdict never showed');
  assert.deepEqual(posts(p), [{ note: 'A', verdict: 'accept' }]);
  assert.equal(btn('accept').getAttribute('aria-pressed'), 'true');
  assert.equal(btn('overrule').getAttribute('aria-pressed'), 'false');
  assert.equal(state(), 'Accepted');
  assert.ok(p.q('#note-a').hasAttribute('data-rv-done'));
  assert.match(p.q('.rv-progress-text').textContent, /^1 of 1 rated Look decided, 1 of 2 notes in all/);
  btn('accept').click();
  await p.waitFor(() => state() === 'Not decided', 'the verdict never went');
  assert.deepEqual(posts(p).at(-1), { note: 'A' });
  assert.equal(state(), 'Not decided');
  assert.equal(p.q('#note-a').hasAttribute('data-rv-done'), false);
});

test('an overrule needs a comment: with none yet, nothing is saved until one is written in the box that opens; with one it saves at once', async () => {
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
  assert.equal(w().querySelector('[data-rv-overrule]'), null, 'the box goes once it is saved');
  // Cancel closes the box with nothing saved
  const r = await page({ before: shown });
  wrap(r, 'note:A').querySelector('[data-verdict="overrule"]').click();
  await r.waitFor(() => wrap(r, 'note:A').querySelector('[data-rv-overrule]'), 'the overrule box never opened');
  [...wrap(r, 'note:A').querySelectorAll('[data-rv-overrule] button')].find((b) => b.textContent === 'Cancel').click();
  await r.waitFor(() => !wrap(r, 'note:A').querySelector('[data-rv-overrule]'), 'Cancel never closed it');
  assert.deepEqual(posts(r), []);
  const q = await page({ before: shown, state: { ...STATE, answers: [{ note: 'A', comment: 'Why not B.' }] } });
  wrap(q, 'note:A').querySelector('[data-verdict="overrule"]').click();
  await q.waitFor(() => wrap(q, 'note:A').querySelector('[data-rv-state]').textContent === 'Overruled', 'the overrule never showed');
  assert.deepEqual(posts(q), [{ note: 'A', comment: 'Why not B.', verdict: 'overrule' }]);
  assert.equal(wrap(q, 'note:A').querySelector('[data-rv-overrule]'), null);
});

test('an answer: kept in the tab while typed, saved by Ctrl+Enter once, and not overwritten by a state that comes back meanwhile', async () => {
  const p = await page();
  const box = wrap(p, 'note:Q').querySelector('textarea[data-rv-answer]');
  const field = box.closest('.rv-field');
  assert.equal(field.querySelector('label').textContent, 'Your answer');
  assert.equal(field.querySelector('label').htmlFor, box.id);
  assert.equal(field.querySelector('.rv-btn').textContent, 'Save answer');
  assert.equal(field.querySelector('.rv-hint').textContent, 'Ctrl+Enter to save');
  p.type(box, 'The platform team');
  assert.equal(p.w.sessionStorage.getItem('review-draft:/|note:Q|answer'), 'The platform team');
  // the state comes back with something else saved: what is typed stays
  await p.push({ ...p.server.state, answers: [{ note: 'Q', answer: 'Someone' }] });
  assert.equal(box.value, 'The platform team');
  p.key(box, 'Enter');
  assert.equal(posts(p).length, 0, 'plain Enter is a new line');
  p.key(box, 'Enter', { ctrlKey: true });
  p.key(box, 'Enter', { ctrlKey: true });
  await p.waitFor(() => field.querySelector('.rv-status').textContent === 'Saved', 'the answer was never saved');
  assert.deepEqual(posts(p), [{ note: 'Q', answer: 'The platform team' }], 'sent once');
  assert.equal(field.querySelector('.rv-status').textContent, 'Saved');
  assert.equal(p.w.sessionStorage.getItem('review-draft:/|note:Q|answer'), null);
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
  const row = p.q('[data-cases-fold] [data-rv="on:req"]');
  own.querySelector('[data-rv-cases]').click();
  await p.waitFor(() => row.querySelector('[data-rv-cases]').checked, 'the tick never showed');
  assert.deepEqual(p.server.posts.at(-1), ['answer', { on: 'req', cases: 'reviewed', seen: 'v1' }]);
  assert.equal(row.querySelector('[data-rv-cases]').checked, true, 'the card row shows it too');
  assert.equal(p.q('[data-case-state]').hidden, true);
  assert.ok(p.q('#req').hasAttribute('data-rv-done'));
  assert.equal(p.q('li[data-target="on:req"]').hasAttribute('data-rv-done'), false, 'a row keeps its cases on show');
  // a missing case, by Enter in its one-line box
  const add = own.querySelector('.rv-add-case input.rv-text');
  assert.equal(own.querySelector('.rv-more > summary').textContent, 'add a missing case');
  assert.equal(add.closest('.rv-field').querySelector('.rv-hint').textContent, 'Enter to save');
  p.type(add, '  an empty file  ');
  assert.equal(p.w.sessionStorage.getItem('review-draft:/|on:req|missing'), '  an empty file  ');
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
  assert.equal(p.q('[data-case-state]').textContent, ' · changed since checked');
  // a routine one shows what was saved, with nothing to tick
  const low = wrap(p, 'on:low');
  assert.equal(low.querySelector('[data-rv-cases]'), null);
  assert.equal(low.querySelector('[data-rv-reviewed]').hidden, false);
  assert.equal(low.querySelector('[data-rv-missing]').getAttribute('aria-label'), 'Missing cases');
  assert.equal(low.querySelector('[data-rv-missing] li span').textContent, 'x');
});

test('findings are agreed unless dismissed: Dismiss, and Approve list for the rest', async () => {
  const p = await page();
  const text = (id) => wrap(p, id).querySelector('[data-rv-state]').textContent;
  assert.equal(text('finding:F1'), 'Agreed when you approve the list');
  assert.equal(text('at:findings'), 'Not approved yet');
  wrap(p, 'finding:F1').querySelector('[data-verdict="overrule"]').click();
  await p.waitFor(() => text('finding:F1') === 'Dismissed', 'the dismissal never showed');
  assert.deepEqual(posts(p).at(-1), { finding: 'F1', verdict: 'overrule' });
  assert.equal(text('finding:F1'), 'Dismissed');
  assert.ok(p.q('#f1').hasAttribute('data-rv-done'));
  wrap(p, 'at:findings').querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => text('finding:F2') === 'Agreed with the list', 'the approval never showed');
  assert.deepEqual(posts(p).at(-1), { at: 'findings', verdict: 'accept' });
  assert.equal(text('at:findings'), 'Approved: every finding not dismissed is agreed');
  assert.equal(text('finding:F2'), 'Agreed with the list');
  assert.ok(p.q('#f2').hasAttribute('data-rv-done'));
  assert.match(p.q('.rv-progress-text').textContent, /2 findings, 1 dismissed, list approved$/);
});

test('Approve list is also at the end of the findings: one box drawn twice, so pressing either shows in both', async () => {
  const p = await page();
  const both = () => [...p.d.querySelectorAll('[data-rv="at:findings"]')];
  assert.equal(both().length, 2);
  const [top, end] = both();
  assert.equal(top.parentElement.previousElementSibling, p.q('[data-target="at:findings"] > [data-target-head]'));
  assert.equal(end.parentElement.parentElement, p.q('[data-target="at:findings"]'));
  assert.equal(p.q('[data-target="at:findings"]').lastElementChild, end.parentElement);
  const state = (w) => [w.querySelector('[data-verdict="accept"]').getAttribute('aria-pressed'), w.querySelector('[data-rv-state]').textContent];
  assert.deepEqual(state(top), state(end));
  end.querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => state(top)[0] === 'true', 'the top button never showed the bottom one\'s approval');
  assert.deepEqual(state(top), state(end));
  assert.equal(state(top)[1], 'Approved: every finding not dismissed is agreed');
  assert.equal(posts(p).filter((b) => b.at === 'findings').length, 1);
  top.querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => state(end)[0] === 'false', 'the bottom button never showed the top one\'s take-back');
  assert.deepEqual(state(top), state(end));
});

test('a proposed answer used in the panel replaces what was typed in the answer box, and its draft', async () => {
  const pv = { fp: 'f1', status: 'open', kind: 'answer', replace: false, elsewhere: false, targetName: 'the note “Who owns it?”', fields: { answer: 'The data team' }, recorded: {}, target: { note: 'Q' } };
  const q = { id: 'q1', note: 'Q', text: 'Who?', status: 'answered', replied: 'r1', replyHtml: '<p>Them.</p>', proposalView: pv };
  const p = await page({ state: { ...STATE, seen: { q1: 'r1' }, questions: [q] } });
  const box = wrap(p, 'note:Q').querySelector('[data-rv-answer]');
  p.type(box, 'half typed');
  p.server.proposal = () => ({ entry: { note: 'Q', answer: 'The data team', 'proposed-by': 'q1' }, question: { ...q, proposalView: { ...pv, status: 'used' } } });
  p.acts('note:Q').querySelector('.ia-mark').click();
  p.panel().querySelector('[data-prop="use"]').click();
  await p.waitFor(() => box.value === 'The data team', 'the proposed answer never replaced the text');
  assert.equal(box.value, 'The data team');
  assert.equal(p.w.sessionStorage.getItem('review-draft:/|note:Q|answer'), null);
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
  const body = '<div class="layout"><header data-progress-after></header>'
    + '<aside id="note-a" data-target="note:A" data-accepts="verdict comment"><p data-target-head>Pick A</p></aside>'
    + '<aside id="note-b" data-target="note:B" data-accepts="verdict comment"><p data-target-head>Pick B</p></aside>'
    + '<span data-left-count></span><p data-live-left data-targets=\'["note:A","note:B"]\' data-one="{n} choice was made here: tick it first." data-many="{n} choices were made here: tick them first." hidden></p></div>';
  const p = await page({ state: { ...STATE, notes, items: [], findings: [], walkthrough: [] }, body });
  assert.deepEqual(p.errors, []);
  const text = (id) => wrap(p, id).querySelector('[data-rv-state]').textContent;
  const pill = () => p.q('.pw-pill-text').textContent;
  const live = () => p.q('[data-live-left]');
  assert.equal(pill(), '1 left to decide');
  assert.match(p.q('.rv-progress-text').textContent, /^0 of 1 notes in all/);
  assert.equal(live().hidden, false);
  assert.equal(live().textContent, '1 choice was made here: tick it first.');
  assert.equal(wrap(p, 'note:A').querySelector('[data-rv-skip]').textContent, 'Rated Skip: goes ahead as chosen unless you overrule it');
  assert.equal(wrap(p, 'note:B').querySelector('[data-rv-skip]'), null);
  // the Skip one is still decidable, and her answer is recorded
  wrap(p, 'note:A').querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => text('note:A') === 'Accepted', 'the accept never showed');
  assert.deepEqual(posts(p).at(-1), { note: 'A', verdict: 'accept' });
  assert.equal(wrap(p, 'note:A').querySelector('[data-rv-skip]'), null);
  assert.equal(pill(), '1 left to decide');
  // only the normal one stands between her and All decided
  wrap(p, 'note:B').querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => pill() === 'All decided', 'All decided never showed');
  assert.equal(live().hidden, true);
});

test('the line about choices still to make counts one whose key has a space, as the page writes it', async () => {
  const key = 'writes.nothing else';
  const summaryLive = { targets: [key], one: '{n} choice was made here.', many: '{n} choices were made here.' };
  const html = renderDoc({ title: 'T', summary: 'S.', summaryLive, sections: [] });
  const line = /<p class="summary-live"[^>]*><\/p>/.exec(html)[0];
  const body = `<div class="layout"><header data-progress-after>${line}</header><aside id="n" data-target="note:${key}" data-accepts="verdict comment"><p data-target-head>Pick</p></aside></div>`;
  const p = await page({ state: { ...STATE, notes: [{ note: key, kind: 'choice', name: 'Pick', level: 'normal' }], items: [], findings: [], walkthrough: [] }, body });
  assert.deepEqual(p.errors, []);
  assert.equal(p.q('[data-live-left]').textContent, '1 choice was made here.');
  wrap(p, `note:${key}`).querySelector('[data-verdict="accept"]').click();
  await p.waitFor(() => p.q('[data-live-left]').hidden, 'the line never went');
  assert.deepEqual(posts(p).at(-1), { note: key, verdict: 'accept' });
});

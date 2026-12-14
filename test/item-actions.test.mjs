// The ask and comment actions and their panel (src/ui/ItemActions.jsx, in
// the browser bundle), in jsdom against a stand-in server (its GraphQL
// endpoint the real schema over the stand-in's commands): where the actions
// go, Ask and Comment, the keyboard, a save that fails, proposed answers,
// outcomes under notes, and where the panel sits.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { ITEM_ACTIONS_CSS } from '../src/ui/css.mjs';
import { settle } from './jsdom-page.mjs';
import { CommandError } from '../src/command-error.mjs';
import { closeReviewPages, reviewPage } from './review-page.mjs';

after(closeReviewPages);

const BODY = `
<main>
<section data-target="at:summary" data-accepts="comment"><h2 data-target-head>Summary</h2></section>
<aside id="note-a" data-target="note:A" data-accepts="verdict comment"><p data-target-head>Pick A</p></aside>
<aside id="note-q" data-target="note:Q" data-accepts="answer comment"><p data-target-head>Who owns it?</p></aside>
<article id="doc" data-target="on:doc" data-accepts="comment"><h4 data-target-head="flex">The notes file</h4></article>
<aside data-target="note:unknown" data-accepts="verdict comment"><p data-target-head>Not in the state</p></aside>
<template><aside data-target="note:A" data-accepts="verdict comment"><p data-target-head>A copy</p></aside></template>
</main>`;
const STATE = {
  version: 'v1',
  solution: 'sol',
  reviewer: 'clara',
  seen: {},
  notes: [{ note: 'A', kind: 'choice', name: 'Pick A', level: 'high' }, { note: 'Q', kind: 'unresolved', name: 'Who owns it?' }],
  items: [{ on: 'doc', type: 'file', dom: 'doc' }],
  walkthrough: [{ at: 'summary', name: 'Summary' }],
  answers: [],
  questions: [],
  stale: {},
};

const page = (opts = {}) => reviewPage({ state: STATE, body: BODY, ...opts });

test('every target the state has gets Ask and Comment in its head; copies and unknown targets get none', async () => {
  const p = await page();
  assert.deepEqual(p.errors, []);
  const targets = [...p.d.querySelectorAll('.ia-acts')].map((a) => a.getAttribute('data-target'));
  assert.deepEqual(targets, ['at:summary', 'note:A', 'note:Q', 'on:doc']);
  const a = p.acts('note:A');
  assert.equal(a.className, 'ia-acts ia-head');
  assert.equal(p.acts('on:doc').className, 'ia-acts ia-flex');
  assert.ok(a.parentElement.matches('[data-rv-mount][data-ia-host]'), 'in a host of its own');
  assert.equal(a.parentElement.parentElement, p.q('#note-a > [data-target-head]'));
  assert.deepEqual([...a.querySelectorAll('button')].map((b) => [b.className, b.getAttribute('data-ia'), b.getAttribute('aria-label')]), [
    ['ia-bubble ia-mark', 'view', 'Ask or comment on choice Pick A'],
    ['ia-act', 'ask', 'Ask about choice Pick A'],
    ['ia-act', 'comment', 'Comment on choice Pick A'],
  ]);
  assert.equal(a.querySelector('.ia-mark').hidden, false, 'the bubble is always there');
  assert.equal(a.querySelector('.ia-count'), null, 'nothing said yet');
  assert.ok(p.q('#note-a').classList.contains('ia-item'));
  assert.equal(p.panel().hidden, true);
});

test('Ask opens the panel on the question box; the question goes to the server and shows as waiting', async () => {
  const p = await page();
  p.acts('note:A').querySelector('[data-ia="ask"]').click();
  const panel = p.panel();
  assert.equal(panel.hidden, false);
  assert.equal(panel.getAttribute('aria-label'), 'Ask about choice Pick A');
  assert.equal(panel.querySelector('.ia-p-title').textContent, 'choice Pick A');
  assert.equal(panel.querySelector('.ia-label').textContent, 'Ask the planner');
  assert.equal(panel.querySelector('.ia-submit').textContent, 'Send question');
  assert.equal(panel.querySelector('.ia-key').textContent, 'Ctrl+Enter to send');
  const box = panel.querySelector('.ia-text');
  assert.equal(p.d.activeElement, box);
  panel.querySelector('.ia-submit').click();
  assert.equal(panel.querySelector('.ia-status').textContent, 'Write a question first');
  p.type(box, 'Why A?');
  assert.equal(p.w.sessionStorage.getItem('review-draft:/|ia:note:A|ask'), 'Why A?', 'kept per tab');
  panel.querySelector('.ia-submit').click();
  await p.waitFor(() => panel.querySelector('.ia-done')?.textContent === 'Question sent' && p.acts('note:A').querySelector('.ia-count')?.textContent === '1', 'the question was never shown as sent');
  assert.deepEqual(p.server.posts.filter(([u]) => u === 'ask'), [['ask', { note: 'A', text: 'Why A?' }]]);
  assert.equal(panel.querySelector('.ia-form').hidden, true, 'back to the thread');
  assert.equal(panel.querySelector('.ia-done').textContent, 'Question sent');
  assert.equal(panel.querySelector('.th-question .th-text').textContent, 'Why A?');
  assert.equal(panel.querySelector('.th-wait').textContent, 'Waiting for a reply');
  assert.equal(p.w.sessionStorage.getItem('review-draft:/|ia:note:A|ask'), null, 'the draft goes once sent');
  const mark = p.acts('note:A').querySelector('.ia-mark');
  assert.equal(mark.hidden, false);
  assert.equal(mark.querySelector('.ia-count').textContent, '1');
  assert.equal(mark.getAttribute('aria-label'), 'Show 1 question (1 waiting) on choice Pick A');
  // the server says who is answering
  p.server.state.questions[0].answering = 'watcher';
  await p.push();
  assert.equal(panel.querySelector('.th-wait').textContent, 'Waiting for a reply: the planner is answering…');
  p.key(p.d.body, 'Escape');
  assert.equal(panel.hidden, true);
});

test('Comment saves the whole entry, keeping its other fields; the marker counts it', async () => {
  const p = await page({ state: { ...STATE, answers: [{ note: 'A', verdict: 'overrule' }] } });
  p.acts('note:A').querySelector('[data-ia="comment"]').click();
  const panel = p.panel();
  assert.equal(panel.getAttribute('aria-label'), 'Comment on choice Pick A');
  assert.equal(panel.querySelector('.ia-label').textContent, 'Your comment');
  assert.equal(panel.querySelector('.ia-key').textContent, 'Ctrl+Enter to save');
  p.type(panel.querySelector('.ia-text'), 'Say it plainly.');
  panel.querySelector('.ia-submit').click();
  await p.waitFor(() => panel.querySelector('.ia-done')?.textContent === 'Comment saved', 'the comment was never shown as saved');
  assert.deepEqual(p.server.posts.at(-1), ['answer', { note: 'A', verdict: 'overrule', comment: 'Say it plainly.' }]);
  assert.equal(panel.querySelector('.ia-done').textContent, 'Comment saved');
  assert.equal(panel.querySelector('.th-comment .th-text').textContent, 'Say it plainly.');
  assert.equal(panel.querySelector('[data-mode="comment"]').textContent, 'Edit comment');
  assert.equal(p.acts('note:A').querySelector('.ia-mark').getAttribute('aria-label'), 'Show your comment on choice Pick A');
  // emptied: the comment goes, the verdict stays
  panel.querySelector('[data-mode="comment"]').click();
  assert.equal(panel.querySelector('.ia-text').value, 'Say it plainly.');
  p.type(panel.querySelector('.ia-text'), '');
  panel.querySelector('.ia-submit').click();
  await p.waitFor(() => panel.querySelector('.ia-done')?.textContent === 'Comment removed', 'the comment was never shown as removed');
  assert.deepEqual(p.server.posts.at(-1), ['answer', { note: 'A', verdict: 'overrule' }]);
  assert.equal(panel.querySelector('.ia-done').textContent, 'Comment removed');
});

test('a comment that fails keeps what was typed, in the box and the tab\'s drafts, and offers Retry; offline, Save says why', async () => {
  const p = await page();
  p.acts('note:A').querySelector('[data-ia="comment"]').click();
  const panel = p.panel();
  p.type(panel.querySelector('.ia-text'), 'my long comment');
  p.server.offline = true;
  panel.querySelector('.ia-submit').click();
  await p.waitFor(() => panel.querySelector('.ia-status').textContent.startsWith('Not saved'), 'the failure was never said');
  assert.equal(panel.querySelector('.ia-status').textContent, "Not saved: Can't reach the review server. What you typed is kept.");
  assert.equal(panel.querySelector('.ia-text').value, 'my long comment');
  assert.equal(p.w.sessionStorage.getItem('review-draft:/|ia:note:A|comment'), 'my long comment');
  // the network failure is a connection problem: the button is off and says why
  const submit = panel.querySelector('.ia-submit');
  assert.equal(submit.disabled, true);
  assert.equal(submit.title, 'Not connected to the review server; nothing can be saved yet');
  assert.equal(submit.textContent, 'Retry');
  p.key(panel.querySelector('.ia-text'), 'Enter', { ctrlKey: true });
  assert.equal(panel.querySelector('.ia-status').textContent, 'Not connected to the review server; nothing can be saved yet');
  // a reload of the page finds the draft
  p.server.offline = false;
  const again = await page({ before: (w) => w.sessionStorage.setItem('review-draft:/|ia:note:A|comment', 'kept') });
  again.acts('note:A').querySelector('[data-ia="comment"]').click();
  assert.equal(again.panel().querySelector('.ia-text').value, 'kept');
});

test('a send that gets no answer is given up: it keeps what was typed and says so, and a send on another item goes', async () => {
  const p = await page({ abortAfter: 200 });
  p.server.stall = 'Ask';
  p.acts('note:A').querySelector('[data-ia="ask"]').click();
  const panel = p.panel();
  p.type(panel.querySelector('.ia-text'), 'Still there?');
  panel.querySelector('.ia-submit').click();
  assert.equal(panel.querySelector('.ia-status').textContent, 'Sending…');
  await p.waitFor(() => panel.querySelector('.ia-status').textContent.startsWith('Not sent'), 'the send was never given up');
  assert.equal(panel.querySelector('.ia-status').textContent, "Not sent: Can't reach the review server. What you typed is kept.");
  assert.equal(panel.querySelector('.ia-text').value, 'Still there?');
  assert.equal(p.w.sessionStorage.getItem('review-draft:/|ia:note:A|ask'), 'Still there?');
  // the failure counted as the network's; the next event on the stream shows the connection is fine
  p.server.stall = null;
  await p.push();
  p.acts('note:Q').querySelector('[data-ia="ask"]').click();
  p.type(panel.querySelector('.ia-text'), 'Who?');
  await p.waitFor(() => !panel.querySelector('.ia-submit').disabled, 'the button never came back on');
  panel.querySelector('.ia-submit').click();
  await p.waitFor(() => panel.querySelector('.ia-done')?.textContent === 'Question sent', 'the next send never went');
  assert.deepEqual(p.server.posts.filter(([u]) => u === 'ask').map(([, d]) => d), [{ note: 'Q', text: 'Who?' }], 'the one given up never got there');
});

test('a question sent again after it was given up goes with the key it first went with; the next question gets a new one', async () => {
  const p = await page({ abortAfter: 200 });
  p.server.stall = 'Ask';
  p.acts('note:A').querySelector('[data-ia="ask"]').click();
  const panel = p.panel();
  p.type(panel.querySelector('.ia-text'), 'Did it arrive?');
  panel.querySelector('.ia-submit').click();
  await p.waitFor(() => panel.querySelector('.ia-status').textContent.startsWith('Not sent'), 'the send was never given up');
  p.server.stall = null;
  await p.push();
  await p.waitFor(() => !panel.querySelector('.ia-submit').disabled, 'the button never came back on');
  panel.querySelector('.ia-submit').click();
  await p.waitFor(() => panel.querySelector('.ia-done')?.textContent === 'Question sent', 'the second try never went');
  p.acts('note:A').querySelector('[data-ia="ask"]').click();
  p.type(panel.querySelector('.ia-text'), 'Did it arrive?');
  panel.querySelector('.ia-submit').click();
  await p.waitFor(() => p.server.posts.filter(([u]) => u === 'ask').length === 2, 'the next question never went');
  const keys = p.server.requests.filter((r) => r.operation === 'Ask').map((r) => r.variables.key);
  assert.equal(keys.length, 3);
  assert.ok(keys[0], 'a key goes with the first send');
  assert.equal(keys[1], keys[0], 'the retry has the same key');
  assert.notEqual(keys[2], keys[0], 'the same words asked again after it arrived are a new question');
});

test('the keyboard: Ctrl+Enter sends from the panel, plain Enter is a new line, and a second press sends nothing more', async () => {
  const p = await page();
  p.acts('note:A').querySelector('[data-ia="ask"]').click();
  const box = p.panel().querySelector('.ia-text');
  p.type(box, 'One?');
  p.key(box, 'Enter');
  assert.equal(p.server.posts.length, 0);
  p.key(box, 'Enter', { ctrlKey: true });
  p.key(box, 'Enter', { metaKey: true });
  await p.waitFor(() => p.server.posts.some(([u]) => u === 'ask'), 'the question was never sent');
  await settle(10); // a second send, if there were one, would be on its way
  assert.equal(p.server.posts.filter(([u]) => u === 'ask').length, 1);
  // the hint is for keyboards only
  assert.match(ITEM_ACTIONS_CSS, /@media \(hover: none\), \(pointer: coarse\) \{ \.ia-key \{ display: none; \} \}/);
  assert.match(ITEM_ACTIONS_CSS, /\.ia-form:focus-within \.ia-key \{ visibility: visible; \}/);
});

test('a reply is new until its thread is opened; the marker says so, and opening marks it read with the server', async () => {
  const q = { id: 'q1', note: 'A', text: 'Why?', status: 'answered', asked: '2026-12-01T00:00:00Z', replied: 'r1', replyHtml: '<p>Because <code>HEAD</code>.</p>', replyFoot: 'Answered by sonnet.' };
  const p = await page({ state: { ...STATE, questions: [q] } });
  const mark = p.acts('note:A').querySelector('.ia-mark');
  assert.ok(mark.classList.contains('ia-new'));
  assert.equal(mark.querySelector('.ia-new-tag').textContent, 'new');
  assert.equal(mark.getAttribute('aria-label'), 'Show 1 question, 1 new on choice Pick A');
  mark.click();
  await p.waitFor(() => p.server.posts.some(([u]) => u === 'markSeen') && !mark.classList.contains('ia-new'), 'the reply was never marked read');
  const panel = p.panel();
  assert.equal(panel.getAttribute('aria-label'), 'What you said on choice Pick A');
  assert.equal(panel.querySelector('.th-reply .th-body').innerHTML, '<p>Because <code>HEAD</code>.</p>');
  assert.equal(panel.querySelector('.th-reply .th-new').textContent, 'new', 'still said while it is shown');
  assert.deepEqual(p.server.posts.filter(([u]) => u === 'markSeen'), [['markSeen', { marks: { q1: 'r1' } }]]);
  assert.equal(mark.classList.contains('ia-new'), false);
  assert.equal(p.d.activeElement, panel.querySelector('[data-mode="ask"]'));
  // a click elsewhere closes it while nothing is being typed
  p.d.body.dispatchEvent(new p.w.Event('pointerdown', { bubbles: true }));
  assert.equal(panel.hidden, true);
});

test('a mark the server refuses is sent once while the thread is open, not again and again; opening it again tries once more', async () => {
  const q = { id: 'q1', note: 'A', text: 'Why?', status: 'answered', asked: '2026-12-01T00:00:00Z', replied: 'r1', replyHtml: '<p>Because.</p>' };
  const p = await page({ state: { ...STATE, questions: [q] } });
  p.server.refuseSeen = new CommandError('UNAVAILABLE', 'seen.yaml cannot be read');
  const sent = () => p.server.posts.filter(([u]) => u === 'markSeen').length;
  const mark = p.acts('note:A').querySelector('.ia-mark');
  mark.click();
  await p.waitFor(() => sent() >= 1, 'the mark was never sent');
  // the refusal takes the optimistic mark back: the reply is new again
  await p.waitFor(() => mark.classList.contains('ia-new'), 'the refused mark was never taken back');
  await settle(300);
  assert.equal(sent(), 1, 'sent once, not in a loop');
  p.d.body.dispatchEvent(new p.w.Event('pointerdown', { bubbles: true }));
  assert.equal(p.panel().hidden, true);
  mark.click();
  await p.waitFor(() => sent() >= 2, 'opening it again never tried again');
  await settle(300);
  assert.equal(sent(), 2);
});

test('an outcome under a note shows after its controls and counts as read once on screen', async () => {
  const p = await page({ state: { ...STATE, answers: [{ note: 'A', verdict: 'overrule', outcome: 'Done.', outcomeHtml: '<p>Done.</p>', resolved: 't1' }] } });
  const block = p.q('#note-a > [data-ia-outcome] > .ia-outcome');
  assert.ok(block, 'under the note');
  assert.equal(block.querySelector('.th-outcome .th-who').textContent, 'Outcome');
  assert.equal(block.querySelector('.th-body').innerHTML, '<p>Done.</p>');
  assert.equal(block.querySelector('.th-new'), null);
  // jsdom has no IntersectionObserver: read at once
  await p.waitFor(() => p.server.posts.some(([u]) => u === 'markSeen'), 'the outcome was never marked read');
  assert.deepEqual(p.server.posts.filter(([u]) => u === 'markSeen'), [['markSeen', { marks: { 'o:note:A': 't1' } }]]);
  assert.equal(p.acts('note:A').querySelector('.ia-mark').getAttribute('aria-label'), 'Show the outcome on choice Pick A');
});

test('a proposed answer: Use records it on the server; a refusal is said as it is; Edit first fills the comment box, recording nothing', async () => {
  const pv = { fp: 'f1', status: 'open', kind: 'answer', replace: false, elsewhere: false, targetName: 'the note “Pick A”', fields: { verdict: 'overrule', comment: 'A template is enough.' }, recorded: {}, target: { note: 'A' } };
  const q = { id: 'q1', note: 'A', text: 'Overrule it?', status: 'answered', replied: 'r1', replyHtml: '<p>Yes.</p>', proposalView: pv };
  const p = await page({ state: { ...STATE, seen: { q1: 'r1' }, questions: [q] } });
  let answer = () => { throw new CommandError('CONFLICT', 'it has changed since the page showed it'); };
  p.server.proposal = (b) => answer(b);
  p.acts('note:A').querySelector('.ia-mark').click();
  const panel = p.panel();
  assert.match(panel.querySelector('.th-prop-on').textContent, /^Would record on the note “Pick A”:$/);
  panel.querySelector('[data-prop="use"]').click();
  await p.waitFor(() => panel.querySelector('.th-prop-status')?.textContent.startsWith('Not recorded'), 'the refusal was never said');
  assert.deepEqual(p.server.posts.at(-1), ['actOnProposal', { question: 'q1', action: 'use', fp: 'f1' }]);
  assert.equal(panel.querySelector('.th-prop-status').textContent, 'Not recorded: it has changed since the page showed it.');
  answer = () => ({ entry: { note: 'A', verdict: 'overrule', comment: 'A template is enough.', 'proposed-by': 'q1' }, question: { ...q, proposalView: { ...pv, status: 'used' } } });
  panel.querySelector('[data-prop="use"]').click();
  await p.waitFor(() => panel.querySelector('.th-prop-done'), 'the proposal was never shown as recorded');
  assert.match(panel.querySelector('.th-prop-done').textContent, /^Recorded\. Nothing else was changed\.$/);
  assert.equal(panel.querySelector('.th-comment .th-text').textContent, 'A template is enough.', 'the entry recorded shows at once');
  // Edit first on an open one: into the comment box, with what it means
  const p2 = await page({ state: { ...STATE, seen: { q1: 'r1' }, questions: [q] } });
  p2.acts('note:A').querySelector('.ia-mark').click();
  p2.panel().querySelector('[data-prop="edit"]').click();
  assert.equal(p2.panel().querySelector('.ia-text').value, 'A template is enough.');
  assert.equal(p2.panel().querySelector('.ia-hint').textContent, 'Proposed verdict: Overrule. Nothing is recorded yet: Save comment records it with the comment.');
  const carry = p2.panel().querySelector('.ia-carry input');
  assert.equal(carry.checked, true, 'the proposed verdict comes along, ticked');
  assert.match(p2.panel().querySelector('.ia-carry').textContent, /Also record the verdict: Overrule/);
  assert.equal(p2.server.posts.filter(([u]) => u !== 'markSeen').length, 0, 'nothing recorded');
  // Save records the comment and the verdict together
  p2.panel().querySelector('.ia-submit').click();
  await p2.waitFor(() => /^Comment saved, with the verdict Overrule/.test(p2.panel().querySelector('.ia-done')?.textContent ?? ''), 'the save never said the verdict went with it');
  assert.deepEqual(p2.server.posts.filter(([u]) => u !== 'markSeen').at(-1), ['answer', { note: 'A', comment: 'A template is enough.', verdict: 'overrule' }]);
});

test('the progress widget opens a question on something gone by its pill, to read only', async () => {
  const q = { id: 'q9', note: 'gone', text: 'Old?', status: 'answered', replied: 'r9', replyHtml: '<p>Was.</p>' };
  const p = await page({ state: { ...STATE, seen: { q9: 'r9' }, questions: [q], stale: { questions: [{ id: 'q9', reason: 'its note is gone' }] } } });
  p.q('.pw-pill').click();
  p.q('#pw-tab-qs').click();
  p.q('[data-id="q9"]').click();
  const panel = p.panel();
  assert.equal(panel.hidden, false);
  assert.equal(panel.querySelector('.ia-p-title').textContent, 'no longer in the plan: gone');
  assert.equal(panel.querySelector('.ia-p-acts').hidden, true, 'nothing to add to it');
  assert.equal(p.d.activeElement, panel.querySelector('.ia-close'));
  assert.equal(panel.style.position, 'fixed', 'held in the window');
});

test('the panel opens beside its item when there is room, and never under the bars at the top', async () => {
  const layout = (w) => {
    Object.defineProperty(w.HTMLHtmlElement.prototype, 'clientWidth', { configurable: true, get: () => 1200 });
    Object.defineProperty(w.HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.classList.contains('ia-panel') ? 450 : 0; } });
    const rect = (l, t, r, b) => ({ left: l, top: t, right: r, bottom: b, width: r - l, height: b - t, x: l, y: t });
    w.HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.id === 'note-a') return rect(100, 480, 500, 580);
      if (this.closest('#note-a')) return rect(400, 500, 480, 520);
      return rect(0, 0, 0, 0);
    };
  };
  const p = await page({ before: layout });
  p.acts('note:A').querySelector('[data-ia="comment"]').click();
  const panel = p.panel();
  assert.equal(panel.style.left, '512px', 'beside the note, which stays readable');
  assert.equal(panel.style.top, '310px', 'and within the window');
  // narrower: above its opener, as no room is below
  p.key(p.d.body, 'Escape');
  Object.defineProperty(p.d.documentElement, 'clientWidth', { configurable: true, get: () => 600 });
  p.acts('note:A').querySelector('[data-ia="comment"]').click();
  assert.equal(panel.style.top, '44px');
  assert.equal(panel.style.width, '448px');
  // with a bar pinned at the top, never under it
  p.key(p.d.body, 'Escape');
  p.d.documentElement.style.setProperty('--conn-h', '60px');
  p.acts('note:A').querySelector('[data-ia="comment"]').click();
  assert.equal(panel.style.top, '68px');
});

test('the reader\'s place is put back once, after the first state is applied and the actions are drawn', async () => {
  const calls = [];
  const p = await page({
    before(w) {
      w.reviewPage = { savePlace() {}, jumpTo() {}, restoreScroll: () => calls.push(w.document.querySelectorAll('.ia-acts').length) };
    },
  });
  assert.deepEqual(calls, [4], 'once, with the actions in place');
  await p.push({ ...STATE, version: 'v2' });
  await settle(40);
  assert.deepEqual(calls, [4], 'not again on a later state');
});

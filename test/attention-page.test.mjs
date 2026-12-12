// The level pill and factor popup on the page (src/ui/Attention.jsx, in the
// browser bundle), in jsdom against a stand-in server whose event stream
// sends each new state.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { clientBundleTag } from '../src/client-tag.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';

const windows = [];
after(() => { for (const w of windows) w.close(); });

const f = (value, why) => ({ value, why });
const ITEM = {
  ref: 'parts.runner', level: 'review', page: 'high', route: 'reviewer', rated: { level: 'review', route: 'reviewer' }, corrections: null, decision: null,
  factors: { decided: f('no', 'Not settled'), uncertainty: f('medium', 'A guess'), impact: f('high', 'All use it'), leverage: f('high', 'Your call') },
};
const mark = '<span class="lvl" data-level-mark>Review</span>';
const BODY = `
<article data-target="on:parts.runner" data-accepts="comment"><h4 data-target-head>runner ${mark}</h4></article>
<aside data-target="note:about-runner" data-accepts="verdict" data-about="on:parts.runner"><p data-target-head>Choice ${mark}</p></aside>
<aside data-target="note:about-other" data-accepts="verdict" data-about="on:parts.other"><p data-target-head>Choice ${mark}</p></aside>
<aside data-target="note:on-nothing" data-accepts="verdict"><p data-target-head>Choice ${mark}</p></aside>
<div data-preview id="preview"></div>`;
const enc = new TextEncoder();
const reply = (json) => ({ ok: true, status: 200, json: async () => json });

async function page(attention = { canCorrect: true, correctable: ['decided', 'impact', 'leverage'], items: { 'on:parts.runner': ITEM } }, answer = () => new Promise(() => {})) {
  const posts = [];
  let stream;
  const state = () => ({ version: 'v1', attention: structuredClone(attention), questions: [] });
  const fetch = async (url, opts = {}) => {
    const p = new URL(url, 'http://127.0.0.1:1/').pathname;
    if (p === '/api/events') return { ok: true, status: 200, body: new ReadableStream({ start(c) { stream = c; } }) };
    if (p === '/api/state') return reply(state());
    posts.push([opts.method, p, JSON.parse(opts.body)]);
    return answer(p, JSON.parse(opts.body));
  };
  let ready = false; // the bundle puts the reader's place back once the first state is drawn
  const { w: window, d: doc, errors } = loadPage(`<!doctype html><body>${BODY}${clientBundleTag()}</body>`, { fetch, before: (w) => { w.REVIEW_SERVER = { error: false }; w.reviewPage = { savePlace() {}, jumpTo() {}, restoreScroll() { ready = true; } }; } });
  windows.push(window);
  await waitFor(() => ready, { message: 'the first state was never drawn' });
  assert.deepEqual(errors, []);
  return {
    doc, posts, window,
    again: async () => { stream.enqueue(enc.encode(`event: state\ndata: ${JSON.stringify(state())}\n\n`)); await settle(30); },
    at: (id) => doc.querySelector(`[data-target="${id}"]`),
    pop: () => doc.querySelector('.rv-att-pop'),
  };
}

test('a rated item: the pill opens the factors, and the page\'s own mark is not shown beside it', async () => {
  const p = await page();
  const a = p.at('on:parts.runner');
  assert.equal(a.querySelector('[data-level-mark]').style.display, 'none');
  a.querySelector('.rv-att-pill').click();
  for (const { why } of Object.values(ITEM.factors)) assert.ok(p.pop().textContent.includes(why), why);
  assert.equal(p.pop().querySelectorAll('select').length, 3, 'uncertainty is shown, not editable');
  a.querySelector('.rv-att-pill').click();
  assert.equal(p.pop(), null);
});

test('the popup says whether the specialist has reviewed, needs approval, or is done', async () => {
  for (const [specialistState, text, chip] of [
    [{ state: 'waiting', specialist: 'security' }, /The security specialist hasn’t reviewed this yet/, 'Specialist: security'],
    [{ state: 'needs-approval', specialist: 'security', decision: 'No off switch', date: '2026-12-09' }, /has reviewed this \(2026-12-09\)\. Their decision is waiting for your approval\.Their decision: No off switch/, 'Needs your approval'],
    [{ state: 'cant-decide', specialist: 'security', why: 'Policy question' }, /couldn’t decide, so it’s yours to decide\.Policy question/, 'Specialist: security'],
    [{ state: 'decided', specialist: 'security' }, /reviewed and decided this\. Nothing to approve/, 'Specialist: security'],
    [{ state: 'agreed', specialist: 'security' }, /agrees with your decision/, 'Specialist: security'],
  ]) {
    const p = await page({ canCorrect: false, items: { 'on:parts.runner': { ...ITEM, route: 'specialist:security', specialistState } } });
    p.at('on:parts.runner').querySelector('.rv-att-pill').click();
    assert.match(p.pop().textContent, text);
    assert.equal(p.pop().querySelector('.rv-att-route').textContent, chip);
  }
});

test('a note marked Review: the mark is a button that opens, and corrects, the rating of the item it is about', async () => {
  const p = await page();
  const b = p.at('note:about-runner').querySelector('[data-level-mark]');
  assert.equal(b.tagName, 'BUTTON');
  assert.equal(b.textContent, 'Review');
  assert.ok(b.classList.contains('lvl'));
  b.click();
  assert.match(p.pop().textContent, /the rater hasn’t rated it\. It is about runner, rated below/);
  assert.ok(p.pop().textContent.includes('All use it'));
  const impact = p.pop().querySelector('select[aria-label="Impact"]');
  impact.value = 'low';
  impact.dispatchEvent(new p.window.Event('change', { bubbles: true }));
  assert.deepEqual(p.posts.map(([m, u, d]) => [m, u, { ...d }]), [['POST', '/api/factors', { target: 'on:parts.runner', factor: 'impact', value: 'low' }]]);
});

test('a marked note with no rating behind it says so, with or without a ratings file, and survives new state', async () => {
  for (const p of [await page(), await page(null)]) {
    for (const id of ['note:about-other', 'note:on-nothing']) {
      p.at(id).querySelector('[data-level-mark]').click();
      await p.again();
      assert.match(p.pop().textContent, /no factors to show/, id);
      p.doc.body.click();
      assert.equal(p.pop(), null);
    }
  }
});

test('pills and marks copied by the page, into a card or a preview, work too', async () => {
  const p = await page();
  for (const [id, sel] of [['on:parts.runner', '.rv-att-pill'], ['note:about-runner', '[data-level-mark]']]) {
    for (const into of [p.doc.body, p.doc.getElementById('preview')]) {
      const copy = p.at(id).cloneNode(true);
      into.appendChild(copy);
      await p.again();
      copy.querySelector(sel).click();
      assert.ok(p.pop()?.textContent.includes('All use it'), `${id} in ${into.id || 'the page'}`);
      p.doc.body.click();
    }
  }
});

test('a page reloaded without the rating shows its own mark again', async () => {
  const p = await page(null);
  assert.equal(p.at('on:parts.runner').querySelector('[data-level-mark]').style.display, '');
  assert.equal(p.doc.querySelector('.rv-att-pill'), null);
});

test('a saved correction re-rates the pill and the popup; a refused one says why beside the factor', async () => {
  const p = await page(undefined, async (path, body) => (body.value === 'low'
    ? reply({ attention: { level: 'skip', page: 'low', route: 'reviewer', step: 4 }, entry: { factors: { impact: 'low' } } })
    : { ok: false, status: 409, json: async () => ({ error: 'It changed' }) }));
  const pill = p.at('on:parts.runner').querySelector('.rv-att-pill');
  pill.click();
  const pick = async (label, value) => {
    const s = p.pop().querySelector(`select[aria-label="${label}"]`);
    s.value = value;
    s.dispatchEvent(new p.window.Event('change', { bubbles: true }));
    await until();
  };
  let until = () => waitFor(() => pill.textContent === 'Skip', { message: 'the pill never changed' });
  await pick('Impact', 'low');
  assert.equal(pill.textContent, 'Skip');
  assert.equal(pill.getAttribute('data-level'), 'skip');
  assert.equal(p.at('on:parts.runner').getAttribute('data-attention'), 'low');
  assert.match(p.pop().textContent, /^Skip Reviewer rated Review before your corrections/);
  assert.match(p.pop().textContent, /low corrected from high/);
  until = () => waitFor(() => p.pop().querySelectorAll('.rv-att-status')[3]?.textContent.startsWith(' Not saved'), { message: 'the refusal was never said' });
  await pick('Reviewer leverage', 'medium');
  assert.match(p.pop().querySelectorAll('.rv-att-status')[3].textContent, /^ Not saved: /);
});

test('already decided set to yes asks where it was said, and Never mind puts the panel away', async () => {
  const p = await page();
  p.at('on:parts.runner').querySelector('.rv-att-pill').click();
  const s = p.pop().querySelector('select[aria-label="Already decided"]');
  s.value = 'yes';
  s.dispatchEvent(new p.window.Event('change', { bubbles: true }));
  await waitFor(() => p.pop().querySelector('.rv-att-find'), { message: 'the question was never asked' });
  assert.deepEqual(p.posts, [['POST', '/api/decided', { target: 'on:parts.runner', action: 'find', text: '' }]]);
  const find = p.pop().querySelector('.rv-att-find');
  assert.equal(find.getAttribute('aria-label'), 'Where you decided it');
  assert.match(find.textContent, /You say you already decided this\.Asking where you said it…/);
  assert.equal(p.pop().querySelector('select[aria-label="Already decided"]').value, 'yes');
  [...find.querySelectorAll('button')].find((b) => /Never mind/.test(b.textContent)).click();
  await waitFor(() => !p.pop().querySelector('.rv-att-find'), { message: 'the panel never went' });
  assert.equal(p.pop().querySelector('.rv-att-find'), null);
  assert.equal(p.pop().querySelector('select[aria-label="Already decided"]').value, 'no');
});

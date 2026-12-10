// The level pill and factor popup on the page (attention.js), in jsdom.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

const SCRIPT = readFileSync(new URL('../src/attention.js', import.meta.url), 'utf8');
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

function page(attention = { canCorrect: true, correctable: ['decided', 'impact', 'leverage'], items: { 'on:parts.runner': ITEM } }) {
  const dom = new JSDOM(`<body>${BODY}</body>`, { runScripts: 'outside-only' });
  const { window } = dom;
  const doc = window.document;
  const posts = [];
  let tell;
  window.reviewServer = {
    onState: (fn) => { tell = fn; fn({ attention: structuredClone(attention), questions: [] }); },
    api: (method, path, body) => { posts.push([method, path, body]); return new Promise(() => {}); },
  };
  window.eval(SCRIPT);
  return {
    doc, posts, window,
    again: () => tell({ attention: structuredClone(attention), questions: [] }),
    at: (id) => doc.querySelector(`[data-target="${id}"]`),
    pop: () => doc.querySelector('.rv-att-pop'),
  };
}

test('a rated item: the pill opens the factors, and the page\'s own mark is not shown beside it', () => {
  const p = page();
  const a = p.at('on:parts.runner');
  assert.equal(a.querySelector('[data-level-mark]').style.display, 'none');
  a.querySelector('.rv-att-pill').click();
  for (const { why } of Object.values(ITEM.factors)) assert.ok(p.pop().textContent.includes(why), why);
  assert.equal(p.pop().querySelectorAll('select').length, 3, 'uncertainty is shown, not editable');
  a.querySelector('.rv-att-pill').click();
  assert.equal(p.pop(), null);
});

test('the popup says whether the specialist has reviewed, needs approval, or is done', () => {
  for (const [specialistState, text, chip] of [
    [{ state: 'waiting', specialist: 'security' }, /The security specialist hasn’t reviewed this yet/, 'Specialist: security'],
    [{ state: 'needs-approval', specialist: 'security', decision: 'No off switch', date: '2026-12-09' }, /has reviewed this \(2026-12-09\)\. Their decision is waiting for your approval\.Their decision: No off switch/, 'Needs your approval'],
    [{ state: 'cant-decide', specialist: 'security', why: 'Policy question' }, /couldn’t decide, so it’s yours to decide\.Policy question/, 'Specialist: security'],
    [{ state: 'decided', specialist: 'security' }, /reviewed and decided this\. Nothing to approve/, 'Specialist: security'],
    [{ state: 'agreed', specialist: 'security' }, /agrees with your decision/, 'Specialist: security'],
  ]) {
    const p = page({ canCorrect: false, items: { 'on:parts.runner': { ...ITEM, route: 'specialist:security', specialistState } } });
    p.at('on:parts.runner').querySelector('.rv-att-pill').click();
    assert.match(p.pop().textContent, text);
    assert.equal(p.pop().querySelector('.rv-att-route').textContent, chip);
  }
});

test('a note marked Review: the mark is a button that opens, and corrects, the rating of the item it is about', () => {
  const p = page();
  const b = p.at('note:about-runner').querySelector('[data-level-mark]');
  assert.equal(b.tagName, 'BUTTON');
  assert.equal(b.textContent, 'Review');
  assert.ok(b.classList.contains('lvl'));
  b.click();
  assert.match(p.pop().textContent, /the rater hasn’t rated it\. It is about runner, rated below/);
  assert.ok(p.pop().textContent.includes('All use it'));
  const impact = p.pop().querySelector('select[aria-label="Impact"]');
  impact.value = 'low';
  impact.dispatchEvent(new p.window.Event('change'));
  assert.deepEqual(p.posts.map(([m, u, d]) => [m, u, { ...d }]), [['POST', '/api/factors', { target: 'on:parts.runner', factor: 'impact', value: 'low' }]]);
});

test('a marked note with no rating behind it says so, with or without a ratings file, and survives new state', () => {
  for (const p of [page(), page(null)]) {
    for (const id of ['note:about-other', 'note:on-nothing']) {
      p.at(id).querySelector('[data-level-mark]').click();
      p.again();
      assert.match(p.pop().textContent, /no factors to show/, id);
      p.doc.body.click();
      assert.equal(p.pop(), null);
    }
  }
});

test('pills and marks copied by the page, into a card or a preview, work too', () => {
  const p = page();
  for (const [id, sel] of [['on:parts.runner', '.rv-att-pill'], ['note:about-runner', '[data-level-mark]']]) {
    for (const into of [p.doc.body, p.doc.getElementById('preview')]) {
      const copy = p.at(id).cloneNode(true);
      into.appendChild(copy);
      p.again();
      copy.querySelector(sel).click();
      assert.ok(p.pop()?.textContent.includes('All use it'), `${id} in ${into.id || 'the page'}`);
      p.doc.body.click();
    }
  }
});

test('a page reloaded without the rating shows its own mark again', () => {
  const p = page(null);
  assert.equal(p.at('on:parts.runner').querySelector('[data-level-mark]').style.display, '');
  assert.equal(p.doc.querySelector('.rv-att-pill'), null);
});

// An items block grouped by level (group: 'level'): high items and those
// with a line to check on show, normal ones in a fold (a quiet one when
// nothing else is there), low ones folded as "N rated Skip"; the detail
// control opens and closes the folds.
import assert from 'node:assert/strict';
import test from 'node:test';
import { renderDoc } from '../src/review-doc.mjs';
import { loadPage, waitFor } from './jsdom-page.mjs';

const it = (id, level, over = {}) => ({ id, kind: 'need', title: id, level, body: `${id} body.`, target: { on: id }, ...over });
const flagged = it('f1', 'low', { fields: [{ label: 'Owns', value: [{ text: 'x', mark: 'check' }] }] });
const doc = (items, block = {}) => ({ title: 'Groups', sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', group: 'level', noun: ['need', 'needs'], items, ...block }] }] });
const main = (html) => html.slice(html.indexOf('<main>'), html.indexOf('</main>'));
const ids = (html) => [...html.matchAll(/<article class="doc-item[^"]*" id="([^"]+)"/g)].map((m) => m[1]);

test('high first, then flagged; normal on show (in a quiet fold, for Review only); low in a closed "rated Skip" fold', () => {
  const html = main(renderDoc(doc([it('n1', 'normal'), it('l1', 'low'), it('h1', 'high'), flagged, it('n2')])));
  assert.deepEqual(ids(html), ['need-h1', 'need-f1', 'need-n1', 'need-n2', 'need-l1']);
  assert.match(html, /<div class="doc-level-groups"><div class="doc-items"><article class="doc-item doc-need doc-lv" id="need-h1"/);
  assert.match(html, /<details class="doc-level-fold doc-level-quiet" data-fold="normal" open=""><summary>2 more needs<\/summary><div class="doc-items">/);
  assert.match(html, /<details class="doc-level-fold" data-fold="low"><summary><svg[^]*?<\/svg>1 need rated Skip<\/summary><div class="doc-items"><article class="doc-item doc-need doc-lv" id="need-l1"/);
  assert.doesNotMatch(html, /doc-show/, 'the folds do what "show" does elsewhere');
});

test('normal items alone sit in a quiet fold; without high ones the fold does not say "more"; a plural noun', () => {
  assert.match(main(renderDoc(doc([it('n1'), it('n2')]))), /<details class="doc-level-fold doc-level-quiet" data-fold="normal" open=""><summary>2 needs<\/summary>/);
  assert.match(main(renderDoc(doc([it('n1'), it('l1', 'low')]))), /data-fold="normal" open=""><summary>1 need<\/summary>/);
  assert.match(main(renderDoc(doc([it('l1', 'low'), it('l2', 'low')], { noun: 'notes' }))), /<\/svg>2 notes rated Skip<\/summary>/);
  assert.match(main(renderDoc(doc([it('l1', 'low')], { noun: undefined }))), /<\/svg>1 item rated Skip<\/summary>/);
});

test('copies group by the level of the item they show', () => {
  const d = doc([it('h1', 'high'), it('l1', 'low')]);
  d.sections.push({ key: 't', title: 'T', blocks: [{ block: 'items', group: 'level', items: [{ ref: 'l1', compact: true }, { ref: 'h1', compact: true }] }] });
  const t = main(renderDoc(d)).split('id="section-t"')[1];
  assert.match(t, /<div class="doc-level-groups"><div class="doc-items"><article class="doc-item doc-need doc-occurrence doc-lv" data-target="on:h1"[\s\S]*<details class="doc-level-fold" data-fold="low"><summary><svg[^]*?<\/svg>1 item rated Skip<\/summary><div class="doc-items"><article class="doc-item doc-need doc-occurrence doc-lv" data-target="on:l1"/);
});

test('live: Review only closes the normal fold, Everything opens the low one', async () => {
  const { d } = loadPage(renderDoc(doc([it('h1', 'high'), it('n1'), it('l1', 'low')])));
  const ctl = await waitFor(() => d.querySelector('[data-island="sidebar"] .view-ctl'));
  const normal = d.querySelector('details[data-fold="normal"]');
  const low = d.querySelector('details[data-fold="low"]');
  assert.deepEqual([normal.open, low.open], [true, false]);
  ctl.querySelector('[data-view="high"]').click();
  await waitFor(() => !normal.open, { message: 'Review only closes the normal fold' });
  assert.equal(low.open, false);
  ctl.querySelector('[data-view="all"]').click();
  await waitFor(() => normal.open && low.open, { message: 'Everything opens both' });
  ctl.querySelector('[data-view="default"]').click();
  await waitFor(() => normal.open && !low.open, { message: 'Default is as drawn' });
});

test('a ruled block is a plain list with rules between, and a heading field is a small-caps label over its text', () => {
  const html = main(renderDoc(doc([it('a1', 'high'), it('a2', 'normal')], { ruled: true })));
  assert.match(html, /<div class="doc-items doc-ruled"><article class="doc-item doc-need doc-lv" id="need-a1"/);
  assert.match(html, /<div class="doc-items doc-ruled"><article class="doc-item doc-need doc-lv" id="need-a2"/);
  assert.doesNotMatch(main(renderDoc(doc([it('a1', 'high')]))), /doc-ruled/, 'only a block that asks is ruled');
  const fields = [{ label: 'Owns', value: ['x'], col: true }, { label: 'Why separate', value: 'Because.', heading: true }, { label: 'Breaking', value: 'No' }];
  const item = renderDoc({ title: 'T', sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', items: [{ id: 'c', kind: 'component', title: 'c', fields }] }] }] });
  assert.match(item, /<div class="doc-headed"><div class="doc-col"><h5>Why separate<\/h5>Because\.<\/div><\/div>/);
  assert.match(item, /<dl class="doc-fields"><dt>Breaking<\/dt>/, 'other fields keep their label beside the value');
});

test('a group with everything rated Skip says its empty text; an item kept on show is never folded as Skip', () => {
  const html = main(renderDoc(doc([it('l1', 'low'), it('l2', 'low')], { empty: 'Nothing needs your decision' })));
  assert.match(html, /<p class="doc-empty">Nothing needs your decision<\/p><details class="doc-level-fold" data-fold="low">/);
  assert.doesNotMatch(main(renderDoc(doc([it('h1', 'high'), it('l1', 'low')], { empty: 'Nothing needs your decision' }))), /doc-empty/);
  const shown = main(renderDoc(doc([it('l1', 'low', { shown: true }), it('l2', 'low')])));
  assert.equal(shown.indexOf('id="need-l1"') < shown.indexOf('data-fold="low"'), true, 'l1 is outside the Skip fold');
});

test('a list whose rows name items marks each row for its state and its count for the open ones', () => {
  const html = renderDoc({
    title: 'x',
    topBlocks: [{ block: 'list', callout: true, title: 'First', count: 2, rows: [{ tag: 'requirement', icon: 'requirement', text: 'a', target: 'on:a' }, { text: 'b' }] }],
    sections: [],
  });
  assert.match(html, /<li data-state-row="on:a"><span class="doc-state" data-state-of="on:a"><\/span><span class="doc-kind"><svg/);
  assert.match(html, /<span class="doc-list-count" data-open-count="">2<\/span>/);
  assert.match(html, /<li><span class="doc-tag">|<li>b/);
});

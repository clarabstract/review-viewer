// ReviewDoc items with more structure: tags with tones, a why, a body that
// folds under a brief line, marked lines in fields (to check, routine),
// link values, the lines to check beneath a closed body, and blocks inside
// an item (a labelled list of items, a folded one).
import assert from 'node:assert/strict';
import test from 'node:test';
import { rateDoc } from '../src/attention.mjs';
import { docTargets, itemsOf, renderDoc } from '../src/review-doc.mjs';
import { loadPage, waitFor } from './jsdom-page.mjs';

const part = (over = {}) => ({
  id: 'p1', kind: 'part', title: 'p1', code: true, dom: 'part-p1', level: 'high', target: { on: 'parts.p1' },
  tags: [{ text: 'service' }, { text: 'build', tone: 'strong' }],
  why: 'Nobody has decided {r1}.',
  brief: { text: 'Keeps the records.', counts: '2 owns, 1 requirement', flag: '1 line to check' },
  fields: [
    { label: 'Owns', value: ['records', { text: 'the `audit` log', mark: 'check', why: 'Shared with {r1}?' }, { text: 'backups', mark: 'routine', why: 'As `always`.' }] },
    { label: 'Does not', value: [], empty: 'none' },
    { label: 'Location', value: { href: 'https://example.com/repo' } },
    { label: 'Path', value: { href: 'packages/p1' } },
  ],
  blocks: [
    { block: 'items', label: 'Requirements', items: [{ id: 'r1', kind: 'need', title: 'r1', dom: 'need-r1', body: 'It must.', target: { on: 'needs.r1' } }] },
    { block: 'items', lead: true, folded: '1 remark', items: [{ id: 'n1', kind: 'remark', title: 'A remark', target: { note: 'n1' } }] },
  ],
  ...over,
});
// the page's main column, without the style sheet
const main = (html) => html.slice(html.indexOf('<main>'), html.indexOf('</main>'));
const doc = (p = part()) => ({ title: 'Items', sections: [{ key: 'parts', title: 'Parts', blocks: [{ block: 'items', items: [p] }] }] });

test('an item: tags with tones, a why under the head, the body folded under its brief, open when high', () => {
  const html = renderDoc(doc());
  const entry = html.match(/<article class="doc-item doc-part" id="part-p1"[\s\S]*?<\/article>(?=<\/div><\/section>)/)[0];
  assert.match(entry, /<span class="doc-tag">service<\/span><span class="doc-tag doc-tag-strong">build<\/span>/);
  assert.match(entry, /<\/div><div class="doc-why-line"><p>Nobody has decided <a class="ref" href="#need-r1"><code>r1<\/code><\/a>\.<\/p><\/div>/);
  assert.match(entry, /<details class="doc-body" data-body="high" open=""><summary class="doc-brief"><span class="doc-brief-text">Keeps the records\.<\/span> <span class="doc-brief-counts">2 owns, 1 requirement<\/span> <span class="doc-to-check">1 line to check<\/span><\/summary><div class="doc-body-inner"><dl class="doc-fields">/);
  const low = renderDoc(doc(part({ level: 'low' })));
  assert.match(low, /<details class="doc-body" data-body="normal"><summary class="doc-brief">/);
});

test('fields: lines to check and routine lines, an empty list, link values', () => {
  const html = renderDoc(doc());
  assert.match(html, /<li>records<\/li><li class="doc-line-check"><span class="doc-level-mark">Check<\/span> <span class="doc-line-text">the <code>audit<\/code> log<\/span> <span class="doc-line-why">Shared with <a class="ref" href="#need-r1"><code>r1<\/code><\/a>\?<\/span><\/li><li class="doc-line-routine" title="Routine: As always\."><span class="doc-sr-only">Routine: <\/span>backups<\/li>/);
  assert.match(html, /<dt>Does not<\/dt><dd><span class="doc-empty">none<\/span><\/dd>/);
  assert.match(html, /<dt>Location<\/dt><dd><a href="https:\/\/example\.com\/repo">https:\/\/example\.com\/repo<\/a><\/dd><dt>Path<\/dt><dd><code>packages\/p1<\/code><\/dd>/);
  assert.doesNotMatch(renderDoc(doc(part({ fields: [{ label: 'X', value: { href: 'javascript:alert(1)' } }] }))), /href="javascript/);
});

test('the lines to check also show beneath the body, with their field', () => {
  const html = renderDoc(doc());
  assert.match(html, /<\/details><ul class="doc-flags"><li class="doc-line-check"><span class="doc-level-mark">Check<\/span> <span class="doc-line-list">Owns:<\/span> <span class="doc-line-text">the <code>audit<\/code> log<\/span> <span class="doc-line-why">/);
  assert.doesNotMatch(main(renderDoc(doc(part({ brief: undefined })))), /doc-flags/, 'without a brief the fields are on show');
});

test('blocks inside an item: a lead block before the body, labelled and folded blocks; their items are items too', () => {
  const html = renderDoc(doc());
  assert.match(html, /<\/p><\/div><details class="doc-marker"><summary>1 remark<\/summary><div class="doc-marker-body"><div class="doc-items"><aside class="doc-item doc-remark" id="remark-n1" data-target="note:n1"[\s\S]*?<\/aside><\/div><\/div><\/details><details class="doc-body"/);
  assert.match(html, /<div class="doc-labelled"><h5 class="doc-block-label">Requirements<\/h5><div class="doc-items"><article class="doc-item doc-need" id="need-r1" data-target="on:needs\.r1"/);
  assert.deepEqual(itemsOf(doc()).map((e) => [e.dom, e.parent?.id ?? null]), [['part-p1', null], ['need-r1', 'p1'], ['remark-n1', 'p1']]);
  const t = docTargets(doc());
  assert.deepEqual(t.items.map((i) => i.on), ['parts.p1', 'needs.r1']);
  assert.deepEqual(t.notes.map((n) => n.note), ['n1']);
  // the sidebar lists only the section's own items
  const nav = JSON.parse(html.match(/<script type="application\/json" id="review-doc-nav">(.*?)<\/script>/)[1]);
  assert.deepEqual(nav.sections[0].items.map((i) => i.dom), ['part-p1']);
  // ratings reach items inside items
  const rated = rateDoc(doc(), { ratings: { items: { 'needs.r1': { level: 'skip' } } }, targetOf: (ref) => `on:${ref}` });
  assert.equal(rated.sections[0].blocks[0].items[0].blocks[0].items[0].level, 'low');
});

test('a copy of an item with blocks draws them as copies: no id twice on the page', () => {
  const d = doc();
  d.sections.push({ key: 'again', title: 'Again', blocks: [{ block: 'items', items: [{ ref: 'p1' }] }] });
  const html = renderDoc(d);
  for (const id of ['part-p1', 'need-r1', 'remark-n1']) assert.equal(html.split(`id="${id}"`).length, 2, id);
  assert.equal(html.split('data-target="on:needs.r1"').length, 3, 'the copy keeps its markers');
});

test('live: the detail control opens and closes folded bodies', async () => {
  const d = doc(part({ level: 'low' }));
  d.sections[0].blocks[0].items.push({ id: 'p2', kind: 'part', title: 'p2', level: 'high', brief: { text: 'Two.' }, target: { on: 'parts.p2' } });
  const { d: page } = loadPage(renderDoc(d));
  const ctl = await waitFor(() => page.querySelector('[data-island="sidebar"] .view-ctl'));
  const [low, high] = page.querySelectorAll('details[data-body]');
  assert.equal(low.open, false);
  assert.equal(high.open, true);
  ctl.querySelector('[data-view="all"]').click();
  await waitFor(() => low.open, { message: 'Everything opens every body' });
  ctl.querySelector('[data-view="high"]').click();
  await waitFor(() => !low.open, { message: 'Review only closes it again' });
  assert.equal(high.open, true);
});

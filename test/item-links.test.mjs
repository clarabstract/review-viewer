// Links to things on the page (src/doc/ItemLink.jsx), wherever they are:
// each has the icon of the kind of thing it goes to, which says the kind in
// words, and previews it on hover, focus or a first tap.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { compareDocs } from '../src/doc-diff.mjs';
import { markdown } from '../src/markdown.mjs';
import { changesTags, docTargets, renderDoc } from '../src/review-doc.mjs';
import { closeDocPages, docPage } from './doc-browser.mjs';
import { settle, waitFor } from './jsdom-page.mjs';
import { closeReviewPages, reviewPage } from './review-page.mjs';

after(() => { closeDocPages(); closeReviewPages(); });

// every kind the two skills' pages have
const KINDS = ['finding', 'provisional', 'export', 'requirement', 'operation', 'entity', 'lifecycle', 'rule', 'definition', 'scalar', 'value-type', 'argument', 'variable', 'input', 'output', 'exit-code', 'call', 'promise', 'note', 'connection', 'constraint', 'no-go', 'error', 'type', 'flow'];
const COMPONENTS = ['service', 'script', 'skill', 'library', 'ui', 'mobile', 'workflow'];

const item = (kind, id, over = {}) => ({ kind, id, title: id, code: true, dom: `${kind}-${id}`, body: `About ${id}.`, ...over });
const page = (items, text = '') => ({ title: 'Links', sections: [{ key: 'all', title: 'All of it', text, blocks: [{ block: 'items', items }] }] });

const SLUG = 'expiry-judged-before-key-fetch';
const finding = item('finding', `finding:${SLUG}`, { title: SLUG, dom: `finding-${SLUG}`, target: { finding: SLUG }, body: 'The expiry is judged before `fetchKey` has run, so {claims} can be stale. A slow key fetch makes it worse.' });
const before = page([item('export', 'claims'), item('export', 'kept'), item('rule', 'old-rule', { title: 'old-rule', body: 'It said this.', fields: [{ label: 'Holds', value: 'always' }] }), item('finding', 'was-found', { target: { finding: 'was-found' }, body: 'A token is never refreshed. It should be.' })]);
const now = page([item('export', 'claims', { body: 'About claims, now.' }), item('export', 'kept'), finding]);
const changed = async (over = {}) => {
  const p = await docPage(renderDoc(now, { bodyEnd: changesTags({ mode: 'static', comparison: { ...compareDocs(before, now), ...over } }) }));
  await waitFor(() => p.q('.chg-strip li'), { message: 'the list of changes never showed' });
  return p;
};
const pop = (p) => p.q('[data-preview]');
const shows = (p) => waitFor(() => !pop(p).hidden, { message: 'no preview' });
const pointer = (p, type, el, pointerType = 'mouse') => el.dispatchEvent(new p.w.PointerEvent(type, { bubbles: true, cancelable: true, pointerType }));
const iconOf = (el) => el.querySelector(':scope > .kind-icon');
const drawingOf = (p, el) => p.d.getElementById(iconOf(el).querySelector('use').getAttribute('href').slice(1));
const row = (p, re) => [...p.d.querySelectorAll('.chg-strip li')].find((li) => re.test(li.textContent));

test('a link in the list of changes previews what it names, on hover and on focus; Escape closes it', async () => {
  const p = await changed();
  assert.deepEqual(p.errors, []);
  const link = p.q('.chg-strip a[href="#export-claims"]');
  pointer(p, 'pointerover', link);
  await shows(p);
  assert.match(pop(p).textContent, /About claims, now\./);
  pointer(p, 'pointerout', link);
  await waitFor(() => pop(p).hidden, { message: 'it stayed' });
  link.focus();
  await shows(p);
  link.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await waitFor(() => pop(p).hidden, { message: 'Escape did nothing' });
  assert.equal(p.d.activeElement, link);
});

test('every kind has an icon of its own, said in words; a kind nobody knows has a plain one', async () => {
  const items = [...KINDS.map((k) => item(k, 'x')), ...COMPONENTS.map((c) => item('component', c, { tags: [{ icon: c, text: c }] })), item('gizmo', 'x'), item('constructor', 'x')];
  for (const i of items) i.id = `${i.kind}.${i.id}`;
  const p = await docPage(renderDoc(page(items, items.map((i) => `{${i.id}}`).join(' '))));
  assert.deepEqual(p.errors, []);
  const links = items.map((i) => p.q(`main p > a[href="#${i.dom}"]`));
  const drawings = links.map((a) => drawingOf(p, a).innerHTML);
  const known = drawings.slice(0, -2);
  assert.ok(known.every((d) => d.includes('<')), 'each is drawn');
  // a choice the person made and one made provisionally are one kind of thing; nothing else shares
  assert.equal(new Set(known).size, known.length);
  assert.equal(drawings.at(-1), drawings.at(-2));
  assert.ok(!known.includes(drawings.at(-1)));
  const words = Object.fromEntries(items.map((i, n) => [i.dom, iconOf(links[n]).getAttribute('aria-label')]));
  assert.equal(words['provisional-x'], 'provisional choice');
  assert.equal(words['exit-code-x'], 'exit code');
  assert.equal(words['component-service'], 'service component');
  assert.equal(words['component-mobile'], 'mobile app component');
  assert.equal(words['gizmo-x'], 'gizmo');
  assert.ok(links.every((a) => iconOf(a).getAttribute('role') === 'img'));
  links[0].focus();
  await shows(p);
  assert.equal(pop(p).querySelector('.doc-peek-kind').textContent, 'finding', 'the preview says it too');
});

test('a finding in the list of changes goes by what it says; its slug is in the preview', async () => {
  const p = await changed();
  const added = row(p, /^\+ Finding added/);
  assert.equal(added.textContent, '+ Finding added: The expiry is judged before fetchKey has run, so claims can be stale');
  const link = added.querySelector('a');
  assert.equal(link.getAttribute('href'), `#finding-${SLUG}`);
  assert.equal(link.querySelector('a'), null, 'no link in a link');
  link.focus();
  await shows(p);
  assert.match(pop(p).querySelector('h4').textContent, new RegExp(SLUG));
  // the others keep their names
  assert.equal(row(p, /claims changed/).textContent, '• claims changed');
});

test('what was removed has its icon, no link, and a preview of what it said, when the comparison has that', async () => {
  const p = await changed();
  const gone = row(p, /old-rule/).querySelector('.ref-gone');
  assert.equal(row(p, /old-rule/).querySelector('a'), null);
  assert.equal(iconOf(gone).getAttribute('aria-label'), 'rule');
  assert.equal(gone.tabIndex, 0);
  gone.focus();
  await shows(p);
  assert.equal(pop(p).querySelector('.doc-peek-kind').textContent, 'rule, removed');
  assert.match(pop(p).textContent, /old-rule.*It said this\..*Holds.*always/);
  assert.equal(row(p, /^− Finding/).textContent, '− Finding removed: A token is never refreshed');
  // on touch a tap shows it and another puts it away
  gone.blur();
  await waitFor(() => pop(p).hidden, { message: 'it stayed' });
  for (const hidden of [false, true]) {
    pointer(p, 'pointerdown', gone, 'touch');
    await settle(0);
    gone.click();
    await waitFor(() => pop(p).hidden === hidden, { message: `a tap left it ${hidden ? 'open' : 'closed'}` });
  }

  const bare = await changed({ gone: [{ key: 'component:mailer', kind: 'component', title: 'mailer', code: true }] });
  bare.q('.ref-gone').focus();
  await shows(bare);
  assert.equal(pop(bare).querySelector('.doc-peek-kind').textContent, 'component, removed');
  assert.match(pop(bare).textContent, /What it said is not in this comparison/);
});

test('the contents: an icon on each item, a preview on hover, and a tap goes straight there', async () => {
  const p = await docPage(renderDoc(now));
  const link = p.q('.toc-nav a[href="#export-kept"]');
  assert.equal(iconOf(link).getAttribute('aria-label'), 'export');
  const section = p.q('.toc-nav a[href="#section-all"]');
  assert.equal(iconOf(section), null, 'its number and place say it is a section');
  assert.equal(section.getAttribute('aria-description'), 'section');
  pointer(p, 'pointerover', link);
  await shows(p);
  assert.match(pop(p).textContent, /About kept/);
  pointer(p, 'pointerdown', link, 'touch');
  await settle(0);
  link.click();
  assert.equal(p.w.location.hash, '#export-kept');
  await waitFor(() => pop(p).hidden, { message: 'it stayed' });
});

test('no second icon where one sits beside the link: the head of an item shown again', async () => {
  const doc = page([item('requirement', 'a', { tags: [{ icon: 'requirement', title: 'requirement' }] }), item('export', 'b')]);
  doc.sections.push({ key: 'again', title: 'Again', blocks: [{ block: 'items', items: [{ ref: 'a', compact: true }, { ref: 'b', compact: true }] }] });
  const p = await docPage(renderDoc(doc));
  const title = (dom) => p.q(`.doc-occurrence .doc-head h4 a[href="#${dom}"]`);
  assert.equal(iconOf(title('requirement-a')), null);
  assert.equal(title('requirement-a').getAttribute('aria-description'), 'requirement');
  assert.equal(iconOf(title('export-b')).getAttribute('aria-label'), 'export');
});

test('a long list is cut short in a preview', async () => {
  const doc = page(Array.from({ length: 40 }, (_, i) => item('export', `e${i}`)));
  doc.sections.push({ key: 'other', title: 'Other', text: 'See [all]. {section}.', blocks: [] });
  const p = await docPage(renderDoc(doc, { bodyEnd: changesTags({ mode: 'static', comparison: { items: [], gone: [], sections: [{ key: 'all', dom: 'section-all', title: 'All of it', change: 'changed', fields: [] }], counts: { added: 0, changed: 0, removed: 0 } } }) }));
  await waitFor(() => p.q('.chg-strip a[href="#section-all"]'), { message: 'the list of changes never showed' });
  p.q('.chg-strip a[href="#section-all"]').focus();
  await shows(p);
  assert.equal(pop(p).querySelectorAll('.doc-item').length, 6);
  assert.match(pop(p).textContent, /and 34 more/);
});

test('served: a link in a reply is the page\'s own, with its icon and preview', async () => {
  const doc = page([item('note', 'n', { target: { note: 'n' } }), item('export', 'claims')]);
  const t = docTargets(doc);
  const names = { claims: { dom: 'export-claims', label: 'claims' } };
  const state = {
    version: 'v1', solution: 'sol', reviewer: 'clara', seen: {}, items: [], findings: [], walkthrough: [], stale: {},
    notes: t.notes.map(({ note, kind, name, dom }) => ({ note, kind, name, dom })),
    answers: [{ note: 'n', outcome: 'x', outcomeTree: markdown('See `claims` and [the list](#section-all) <b>now</b>.', (n) => names[n] ?? null), resolved: 't' }], questions: [],
  };
  const p = await reviewPage({ state, doc });
  await p.waitFor(() => p.q('.ia-outcome a[href="#export-claims"]'), 'the outcome never showed');
  const link = p.q('.ia-outcome a[href="#export-claims"]');
  assert.equal(iconOf(link).getAttribute('aria-label'), 'export');
  assert.equal(iconOf(p.q('.ia-outcome a[href="#section-all"]')).getAttribute('aria-label'), 'section');
  assert.match(p.q('.ia-outcome').textContent, /<b>now<\/b>/, 'HTML in it is text');
  link.focus();
  await p.waitFor(() => !p.q('[data-preview]').hidden, 'no preview');
  assert.match(p.q('[data-preview]').textContent, /About claims/);
});

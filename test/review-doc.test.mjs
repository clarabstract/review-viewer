import assert from 'node:assert/strict';
import test from 'node:test';
import { docAdapter, docTargets, renderDoc } from '../src/review-doc.mjs';
import { markdown } from '../src/markdown.mjs';

const doc = {
  title: 'Widgets',
  summary: 'Uses {make}.',
  sections: [
    { key: 'choices', title: 'Choices', blocks: [{ block: 'items', items: [{ id: 'c:limit', kind: 'provisional', title: 'LIMIT', target: { note: 'LIMIT' } }] }] },
    { key: 'exports', title: 'Exports', blocks: [
      { block: 'items', items: [{ id: 'make', kind: 'export', title: 'make', code: true, target: { on: 'make' } }] },
      { block: 'diagram', diagram: { kind: 'states', layers: [[{ id: 's:a', name: 'a' }], [{ id: 's:b', name: 'b' }]], conns: [{ key: 't1', from: 's:a', to: 's:b', label: 'go' }], caption: 'by {make}' } },
    ] },
  ],
};

test('targets: notes, items and sections', () => {
  const t = docTargets(doc);
  assert.deepEqual(t.notes.map((n) => [n.note, n.accepts]), [['LIMIT', ['verdict', 'comment']]]);
  assert.deepEqual(t.items.map((i) => [i.on, i.dom, i.accepts]), [['make', 'export-make', ['comment']]]);
  assert.deepEqual(t.walkthrough.map((w) => w.at), ['choices', 'exports']);
  assert.deepEqual(t.resolve('make'), { on: 'make' });
  assert.ok(t.resolve('nope').error);
});

test('page: markers, links and a state diagram', () => {
  const html = renderDoc(doc, { bodyEnd: '<!--end-->' });
  assert.match(html, /<aside [^>]*id="provisional-c-limit" data-target="note:LIMIT" data-accepts="verdict comment"/);
  assert.match(html, /<article [^>]*id="export-make" data-target="on:make" data-accepts="comment"/);
  assert.match(html, /data-target="at:exports" data-accepts="comment"><h2 data-target-head="">/);
  assert.match(html, /<a class="ref" href="#export-make"><code>make<\/code><\/a>/);
  assert.match(html, /<svg class="map"[^>]*aria-label="State diagram"/);
  assert.match(html, /shape-state/);
  assert.match(html, /data-progress-after/);
  assert.match(html, /<!--end--><\/body>/);
});

test('docAdapter fills render, title and targets', () => {
  const a = docAdapter({ name: 'x', doc: (m) => ({ ...doc, title: m.title }) });
  const model = { title: 'T' };
  assert.equal(a.title(model), 'T');
  assert.equal(a.targets(model).items.length, 1);
  assert.throws(() => a.compare(), (e) => a.isLoadError(e));
});

test('code wraps line by line under its own indentation', async () => {
  const { codeLines } = await import('../src/highlight.mjs');
  const html = codeLines('a\n    <span class="c">/* x\n  y */</span>\n\n\tz');
  assert.equal(
    html,
    '<span class="cl">a</span>'
      + '<span class="cl" style="--i:4">    <span class="c">/* x</span></span>'
      + '<span class="cl" style="--i:2"><span class="c">  y */</span></span>'
      + '<span class="cl"></span>'
      + '<span class="cl" style="--i:2">\tz</span>',
  );
  const page = renderDoc({ ...doc, sections: [{ key: 's', title: 'S', blocks: [{ block: 'code', text: 'x', language: 'json' }] }] });
  assert.match(page, /<pre class="doc-pre wrap"><code><span class="cl">/);
});

test('phone menu: the bar comes with the contents; the panel is the bundle\'s', () => {
  const html = renderDoc(doc);
  assert.match(html, /<body><div class="menu-bar"><button type="button" class="menu-btn" aria-label="Menu"/);
  assert.doesNotMatch(html, /<dialog class="menu-dialog"/);
  assert.doesNotMatch(html, /side\.matches/, 'no menu script of its own');
  assert.doesNotMatch(renderDoc({ title: 'Empty', sections: [] }), /<div class="menu-bar">/);
});

test('detail control renders only when items carry levels', () => {
  assert.doesNotMatch(renderDoc(doc), /view-ctl" role="radiogroup"/);
  const leveled = { ...doc, sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', items: [{ id: 'a', kind: 'export', title: 'a', level: 'low', target: { on: 'a' } }] }] }] };
  const html = renderDoc(leveled);
  assert.match(html, /<nav class="toc-nav" aria-label="Contents"><div class="toc-island" data-island="sidebar"><div class="view-ctl" role="radiogroup" aria-label="Detail"/);
  assert.match(html, /<script type="application\/json" id="review-doc-nav">\{"view":"ctl"/);
  assert.match(html, /<button type="button" class="doc-show">show<\/button>/);
  assert.match(html, /data-attention="low"/);
});

test('the built React files are up to date with src/doc', async () => {
  const { stale } = await import('../scripts/build.mjs');
  assert.deepEqual(await stale(), [], 'run npm run build');
});

// ---- inline code that names an item ---------------------------------------

const named = {
  title: 'Guard',
  sections: [{
    key: 'api', title: 'API',
    blocks: [{ block: 'items', items: [
      { id: 'WallCheck', kind: 'export', title: 'WallCheck', code: true, refs: ['login_is_superuser', 'WallCheck'], target: { on: 'WallCheck' } },
      { id: 'login_is_superuser', kind: 'export', title: 'x', body: 'own id' },
      { id: 'finding:f1', kind: 'finding', title: 'f1', body: 'Compare `login_is_superuser` with `WallCheck`, not `Nothing`, and {WallCheck}.\n\nSee `make` in a block.' },
    ] }],
  }],
};

test('code in prose that is exactly an item\'s id or ref links to the item; other code stays plain', () => {
  const html = renderDoc(named);
  const body = /Compare[^]*?<\/p>/.exec(html)[0];
  // an id wins over another item's ref
  assert.match(body, /<a class="ref" href="#export-login-is-superuser"><code>login_is_superuser<\/code><\/a>/);
  assert.match(body, /<a class="ref" href="#export-wallcheck"><code>WallCheck<\/code><\/a>, not <code>Nothing<\/code>/);
  // {WallCheck} still shows the item's title, and is a single link
  assert.equal((body.match(/<a /g) || []).length, 3);
});

test('a member name in a reply links to the item holding it; fenced code and unknown names stay plain', () => {
  const rich = docAdapter({ doc: () => named, load: () => ({ model: {} }), files: {}, words: {} }).richText({});
  assert.equal(markdown('Plain `scope` stays, **here** too.', rich), '<p>Plain <code>scope</code> stays, <strong>here</strong> too.</p>', 'spaces around code and bold are kept');
  const html = markdown('Is `login_is_superuser` one of `Other`?\n\n```\n`WallCheck`\n```', rich);
  assert.match(html, /<a class="ref" href="#export-login-is-superuser"><code>login_is_superuser<\/code><\/a>/);
  assert.match(html, /<code>Other<\/code>/);
  assert.doesNotMatch(html, /<a[^>]*><code>WallCheck/);
});

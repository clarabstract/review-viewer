// The browser bundle (src/build/client.js): inlined exactly once in every
// page, served or not; within its size budget; and when
// it runs, the contents are live, and the bundle puts nothing on window.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { docAdapter, renderDoc } from '../src/review-doc.mjs';
import { startServer } from '../src/review-server.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';
import stub from './stub-adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
function folder() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-bundle-'));
  temps.push(dir);
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  return dir;
}
const count = (html) => (html.match(/<script data-review-client>/g) || []).length;
async function served(dir, adapter) {
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false });
  try {
    return await (await fetch(s.url)).text();
  } finally {
    await s.close();
  }
}

const doc = {
  title: 'Widgets',
  sections: [
    { key: 'choices', title: 'Choices', blocks: [{ block: 'items', items: [{ id: 'c:limit', kind: 'provisional', title: 'LIMIT', level: 'high', target: { note: 'LIMIT' } }] }] },
    { key: 'exports', title: 'Exports', blocks: [{ block: 'items', items: [{ id: 'make', kind: 'export', title: 'make', code: true, level: 'low', target: { on: 'make' } }] }] },
  ],
};
// the stub adapter's folder, drawn as a ReviewDoc
const docStub = docAdapter({ ...stub, render: undefined, targets: undefined, doc: () => doc });

test('a ReviewDoc page carries the bundle once, and no phone menu script; one without contents too', () => {
  const html = renderDoc(doc);
  assert.equal(count(html), 1);
  assert.ok(!html.includes('var menuBtn'), 'the bundle draws the menu');
  assert.equal(count(renderDoc({ title: 'Empty', sections: [] })), 1);
});

test('served: a page and the error page have the bundle once', async () => {
  assert.equal(count(await served(folder(), stub)), 1);
  const broken = folder();
  writeFileSync(path.join(broken, 'doc', 'notes.txt'), 'not a note line\n');
  const error = await served(broken, stub);
  assert.match(error, /can’t be rendered/);
  assert.equal(count(error), 1);
});

test('a page its adapter drew itself is refused, saying why: it has no document to draw controls and counts from', async () => {
  const own = { ...stub, render: (model, { bodyEnd = '' } = {}) => `<!doctype html><title>Mine</title><main data-target="on:doc" data-accepts="comment">Mine</main>${bodyEnd}` };
  const said = [];
  const s = await startServer(folder(), { adapter: own, out: () => {}, log: (l) => said.push(l), watchFiles: false });
  try {
    const r = await fetch(s.url);
    assert.equal(r.status, 500);
    const html = await r.text();
    assert.match(html, /The stub&#x27;s render gave a page with no document in it: it has to be drawn by renderDoc/);
    assert.ok(!html.includes('<title>Mine'), 'nothing of it is served');
  } finally {
    await s.close();
  }
});

test('the bundle stays within its size budget (Apollo Client, rxjs and graphql-js are about 225 KB of it)', () => {
  const size = readFileSync(path.join(HERE, '..', 'src', 'build', 'client.js')).length;
  assert.ok(size < 810 * 1024, `${Math.round(size / 1024)} KB`);
});

test('run in a browser: the contents are live, in the one tree, and the bundle puts nothing on window', async () => {
  const { w, d, errors } = loadPage(renderDoc(doc));
  await waitFor(() => d.querySelector('.toc-nav .view-ctl:not([hidden])'), { message: 'the contents never went live' });
  assert.deepEqual(errors, []);
  assert.deepEqual([...d.querySelectorAll('.toc-nav')].map((n) => n.closest('#root') !== null), [true]);
  const ctl = d.querySelector('.toc-nav .view-ctl');
  assert.ok(ctl && !ctl.hidden, 'the detail control shows once live');
  assert.equal(ctl.querySelector('[aria-checked="true"]').getAttribute('data-view'), 'default');
  ctl.querySelector('[data-view="high"]').click();
  await waitFor(() => ctl.querySelector('[aria-checked="true"]').getAttribute('data-view') === 'high', { message: 'the detail never changed' });
  assert.equal(ctl.querySelector('[aria-checked="true"]').getAttribute('data-view'), 'high', 'and it answers');
  for (const name of ['reviewPage', 'reviewerSettings']) assert.equal(w[name], undefined, name);
});

test('a list row naming a target the page doesn\'t have gets no state icon, and one it has does', async () => {
  const named = { ...doc, topBlocks: [{ block: 'list', callout: true, title: 'First', count: 2, rows: [{ text: 'known', target: 'note:LIMIT' }, { text: 'ghost', target: 'note:ghost' }] }] };
  const s = await startServer(folder(), { adapter: docAdapter({ ...stub, render: undefined, targets: undefined, doc: () => named }), out: () => {}, log: () => {}, watchFiles: false });
  let closing = null;
  try {
    const html = await (await fetch(s.url)).text();
    const { w, d, errors } = loadPage(html, { url: s.url, fetch: (u, o) => fetch(new URL(u, s.url), o) });
    closing = w;
    await waitFor(() => d.querySelector('[data-state-of="note:LIMIT"] svg'), { message: 'the known row never got its icon' });
    assert.deepEqual(errors, []);
    assert.equal(d.querySelector('[data-state-of="note:ghost"]').children.length, 0);
    assert.equal(d.querySelector('[data-state-of="note:ghost"]').hasAttribute('data-state'), false);
  } finally {
    closing?.close(); // its event stream would hold the server open
    await s.close();
  }
});

test('build/ui.mjs draws the parts without a browser: the notice has its message and buttons, a hidden one hidden', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { UpdateNotice } = await import('../src/build/ui.mjs');
  const html = renderToStaticMarkup(createElement(UpdateNotice, { text: 'Newer.', actions: [{ label: 'Reload' }, { label: 'Other', className: 'x', hidden: true }] }));
  assert.equal(html, '<span class="rv-update-msg">Newer.</span><button type="button" class="rv-btn">Reload</button><button type="button" class="rv-btn x" hidden="">Other</button>');
});

test('served: a ReviewDoc page carries the bundle as read for that request, after the bundle changes', async () => {
  const dir = folder();
  const clientDir = path.join(dir, 'client-copy');
  const file = path.join(clientDir, 'build', 'client.js');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, 'window.FIRST_BUNDLE = 1;');
  // a script or markup of the adapter's own is no part of the page
  const adapter = { ...docStub, clientFiles: { 'own.js': path.join(dir, 'none.js') }, changesTags: () => '<script>window.OWN = 1;</script>' };
  const s = await startServer(dir, { adapter, clientDir, out: () => {}, log: () => {}, watchFiles: false });
  try {
    const first = await (await fetch(s.url)).text();
    assert.ok(first.includes('window.FIRST_BUNDLE = 1;'));
    assert.ok(!first.includes('window.OWN'));
    writeFileSync(file, 'window.SECOND_BUNDLE = 2;');
    const second = await (await fetch(s.url)).text();
    assert.ok(second.includes('window.SECOND_BUNDLE = 2;'));
    assert.ok(!second.includes('FIRST_BUNDLE'));
    assert.equal(count(second), 1);
    const changes = await (await fetch(`${s.url}${s.url.includes('?') ? '&' : '?'}changes=none`)).text();
    assert.ok(changes.includes('SECOND_BUNDLE') && !changes.includes('review-client-bundle'));
  } finally {
    await s.close();
  }
});

test('the server draws the page without the parts only a browser uses: every command loads what it loads', () => {
  const page = readFileSync(path.join(HERE, '..', 'src', 'build', 'doc-page.mjs'), 'utf8');
  const loads = [...new Set([...page.matchAll(/^(?:import|export)[^;]*? from "([^"]+)";/gm)].map((m) => m[1]))].sort();
  assert.deepEqual(loads, ['hast-util-to-jsx-runtime', 'lucide-react', 'react', 'react/jsx-runtime', 'use-local-storage-state']);
});

// The "All reviews" link at the top of a ReviewDoc page's sidebar: there
// when the shared server serves the page (it has an index at /), not on a
// server of its own or in a static copy.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { renderDoc } from '../src/review-doc.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';

const windows = [];
after(() => { for (const w of windows) w.close(); });

const doc = { title: 'Widgets', sections: [{ key: 'choices', title: 'Choices', blocks: [{ block: 'items', items: [{ id: 'c:limit', kind: 'provisional', title: 'LIMIT', level: 'high', target: { note: 'LIMIT' } }] }] }] };

async function link(server) {
  const page = loadPage(renderDoc(doc), { before: (w) => { w.matchMedia = () => ({ matches: true, addEventListener() {} }); if (server) w.REVIEW_SERVER = server; } });
  windows.push(page.w);
  await waitFor(() => page.d.readyState === 'complete', { message: 'the page never finished loading' });
  await settle(30);
  return page.d.querySelector('.toc-index a');
}

test('on the shared server the sidebar links back to the index', async () => {
  const a = await link({ error: false, hub: true });
  assert.equal(a?.getAttribute('href'), '/');
  assert.match(a.textContent, /All reviews/);
});

test('on a server of its own, or in a static copy, there is no link', async () => {
  assert.equal(await link({ error: false }), null);
  assert.equal(await link(null), null);
});

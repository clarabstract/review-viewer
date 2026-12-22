// The shared server's index page and its API (/hub/graphql): the page draws
// the list and carries it for the browser; the API answers the list and
// sends it again when a folder changes, comes or goes; and it refuses what a
// folder's API refuses.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { startHub } from '../src/review-hub.mjs';
import { statusOf } from '../src/build/hub-page.mjs';

const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = () => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-index-'));
  dirs.push(d);
  return d;
};

async function hub() {
  const dir = tmp();
  const h = await startHub({ start: async () => { throw new Error('no folders register here'); }, port: 0, file: path.join(dir, 'hub.json'), log: () => {} });
  return h;
}
const folder = (summary, open = 0) => ({ dir: tmp(), title: () => 'pg-tenant-guard', open: () => open, summary: () => summary });
const ask = (h, body, headers = {}) => fetch(`${h.url}hub/graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const REVIEWS = '{ reviews { name title kind status { text draft } left open } }';

test('the index page draws each review, carries the list for the browser, and lets its script run', async () => {
  const h = await hub();
  try {
    h.api.mount('pg', () => {}, folder({ kind: 'Library contract', status: { text: 'Draft', draft: true }, left: 2 }, 1));
    const res = await fetch(h.url);
    const html = await res.text();
    assert.match(res.headers.get('content-security-policy'), /script-src 'unsafe-inline'/);
    assert.match(res.headers.get('content-security-policy'), /connect-src 'self'/);
    assert.match(html, /<a class="card-link" href="\/pg\/">/);
    assert.match(html, /2 left to decide/);
    assert.match(html, /1 open question</);
    assert.match(html, /<script type="application\/json" id="hub-data">\[\{"name":"pg"/);
    assert.match(html, /<noscript><meta http-equiv="refresh" content="15"><\/noscript>/);
    assert.doesNotMatch(html, /<meta http-equiv="refresh" content="15">\s*<title>/, 'no refresh for a page with scripts');
  } finally {
    await h.close();
  }
});

test('the API answers the list, and refuses GET, another content type and another origin', async () => {
  const h = await hub();
  try {
    h.api.mount('pg', () => {}, folder({ kind: 'Library contract', status: { text: 'Approved', draft: false }, left: 0 }));
    const r = await (await ask(h, { query: REVIEWS })).json();
    assert.deepEqual(r.data.reviews, [{ name: 'pg', title: 'pg-tenant-guard', kind: 'Library contract', status: { text: 'Approved', draft: false }, left: 0, open: 0 }]);
    assert.equal((await fetch(`${h.url}hub/graphql`)).status, 405);
    assert.equal((await fetch(`${h.url}hub/graphql`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ query: REVIEWS }) })).status, 415);
    assert.equal((await ask(h, { query: REVIEWS }, { Origin: 'https://example.com' })).status, 403);
    assert.ok((await (await ask(h, { query: 'mutation { x }' })).json()).errors?.length, 'nothing writes: there is no Mutation');
  } finally {
    await h.close();
  }
});

test('the subscription sends the list at once, then again when a folder changes or comes', async () => {
  const h = await hub();
  try {
    let left = 3;
    h.api.mount('pg', () => {}, { ...folder(null), summary: () => ({ kind: 'Library contract', status: { text: 'Draft', draft: true }, left }) });
    const res = await ask(h, { query: 'subscription { reviews { name left } }' }, { Accept: 'text/event-stream' });
    assert.match(res.headers.get('content-type'), /event-stream/);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    const next = async () => {
      for (;;) {
        const m = /event: next\r?\ndata: (.*)\r?\n\r?\n/.exec(buf);
        if (m) {
          buf = buf.slice(m.index + m[0].length);
          return JSON.parse(m[1]).data.reviews;
        }
        const { value, done } = await reader.read();
        if (done) throw new Error('the stream ended');
        buf += decoder.decode(value, { stream: true });
      }
    };
    assert.deepEqual(await next(), [{ name: 'pg', left: 3 }]);
    left = 0;
    h.api.changed('pg');
    assert.deepEqual(await next(), [{ name: 'pg', left: 0 }]);
    h.api.mount('jwt', () => {}, folder({ kind: 'Library contract', status: null, left: 1 }));
    assert.deepEqual(await next(), [{ name: 'pg', left: 0 }, { name: 'jwt', left: 1 }]);
    await reader.cancel();
  } finally {
    await h.close();
  }
});

test('a draft with nothing left to decide says it is with the agent, so the lag to Approved reads as such', () => {
  assert.equal(statusOf({ status: { text: 'Draft', draft: true }, left: 2 }).text, 'Draft');
  assert.equal(statusOf({ status: { text: 'Draft', draft: true }, left: 0 }).text, 'Draft, with the agent');
  assert.equal(statusOf({ status: { text: 'Approved', draft: false }, left: 0 }).text, 'Approved');
  assert.equal(statusOf({ status: null, left: 0 }), null);
});

test('the index page bundle stays within its budget', async () => {
  const { statSync } = await import('node:fs');
  const size = statSync(new URL('../src/build/hub.js', import.meta.url)).size;
  assert.ok(size < 500 * 1024, `src/build/hub.js is ${Math.round(size / 1024)} KB, over 500 KB`);
});

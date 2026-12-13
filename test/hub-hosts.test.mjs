// The shared server's host and origin checks, as each folder's allowed
// Tailscale names add to them and take them away.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { startHub } from '../src/review-hub.mjs';

const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
async function hub() {
  const d = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-hub-hosts-'));
  temps.push(d);
  return startHub({ start: async () => { throw new Error('not used'); }, file: path.join(d, 'hub.json'), log: () => {} });
}

test('a write may come from https://<name>, or https://<name>:<port> when that is the Host it came in by', async () => {
  const h = await hub();
  try {
    h.api.mount('a', () => {}, { allowHosts: ['pc.example.ts.net'] });
    const ok = (o, host) => h.api.originAllowed(o, host);
    assert.equal(ok(`http://127.0.0.1:${h.port}`, `127.0.0.1:${h.port}`), true);
    assert.equal(ok('https://pc.example.ts.net', 'pc.example.ts.net'), true);
    assert.equal(ok('https://pc.example.ts.net:8443', 'pc.example.ts.net:8443'), true);
    assert.equal(ok('https://pc.example.ts.net:8443', 'pc.example.ts.net'), false);
    assert.equal(ok('https://pc.example.ts.net:9443', 'pc.example.ts.net:8443'), false);
    assert.equal(ok('http://pc.example.ts.net:8443', 'pc.example.ts.net:8443'), false);
    assert.equal(ok('https://other.example.ts.net:8443', 'other.example.ts.net:8443'), false);
  } finally {
    await h.close();
  }
});

test('the shared server\'s own page keeps other origins out: no framing, no opener, no embedding', async () => {
  const h = await hub();
  try {
    const r = await fetch(h.url);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.equal(r.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
  } finally {
    await h.close();
  }
});

test('a folder that leaves takes its allowed names with it, unless another folder still has them', async () => {
  const h = await hub();
  try {
    h.api.mount('a', () => {}, { allowHosts: ['pc.example.ts.net', 'a.example.ts.net'] });
    h.api.mount('b', () => {}, { allowHosts: ['pc.example.ts.net'] });
    h.api.unmount('a');
    assert.equal(h.api.hostAllowed('a.example.ts.net'), false);
    assert.equal(h.api.originAllowed('https://a.example.ts.net', 'a.example.ts.net'), false);
    assert.equal(h.api.hostAllowed('pc.example.ts.net'), true, 'b still has it');
    h.api.unmount('b');
    assert.equal(h.api.hostAllowed('pc.example.ts.net'), false);
    assert.equal(h.api.hostAllowed(`127.0.0.1:${h.port}`), true);
  } finally {
    await h.close();
  }
});

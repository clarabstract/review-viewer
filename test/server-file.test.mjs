// review/server.json says where a running server has the folder (its port,
// path and the agent-side secret, new each start), review/server-token is
// only read (for old links, never written), and a stale running-marker never
// fools `watch`. Ported from the solution planner's tests, against the stub
// adapter.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startServer } from '../src/review-server.mjs';
import { WatchError, readServerFile } from '../src/review-watch.mjs';
import adapter from './stub-adapter.mjs';

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture');

const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
function copy() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-file-'));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}
const start = (dir, opts = {}) => startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false, serverFile: true, ...opts });
const serverFile = (dir) => path.join(dir, 'review', 'server.json');
const tokenFile = (dir) => path.join(dir, 'review', 'server-token');

test('server.json holds the port, the folder\'s path and a secret that is new each start; no token file is written', async () => {
  const dir = copy();
  const a = await start(dir);
  let first;
  try {
    const info = readServerFile(dir);
    assert.equal(info.port, a.port);
    assert.equal(info.base, `/${a.name}/`);
    assert.equal(info.url, a.url);
    assert.equal(info.secret, a.secret);
    assert.ok(info.secret.length >= 24);
    first = info.secret;
  } finally {
    await a.close();
  }
  assert.ok(!existsSync(serverFile(dir)), 'the running-marker goes with the server');
  assert.ok(!existsSync(tokenFile(dir)), 'no token is kept');
  const b = await start(dir);
  try {
    assert.notEqual(readServerFile(dir).secret, first);
    assert.equal(b.url.replace(/:\d+\//, ':0/'), a.url.replace(/:\d+\//, ':0/'), 'the same path');
  } finally {
    await b.close();
  }
});

test('an old token file is only read: the link with it still leads to the page, and the file is left as it is', async () => {
  const dir = copy();
  const old = 'a-given-token_0123456789ABCDEF';
  mkdirSync(path.dirname(tokenFile(dir)), { recursive: true });
  writeFileSync(tokenFile(dir), `${old}\n`);
  const s = await start(dir);
  try {
    const r = await fetch(`http://127.0.0.1:${s.port}/?token=${old}`, { redirect: 'manual' });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), `/${s.name}/`);
  } finally {
    await s.close();
  }
  assert.equal(readFileSync(tokenFile(dir), 'utf8'), `${old}\n`);
});

test('a stale running-marker does not fool watch; a live one does not get removed by another stop', async () => {
  const dir = copy();
  await (await start(dir)).close();
  // a server that crashed: its marker is left behind, with a pid that is gone
  writeFileSync(serverFile(dir), JSON.stringify({ port: 1, base: '/x/', secret: 'x'.repeat(32), pid: 2 ** 22 - 3 }));
  assert.throws(() => readServerFile(dir), (e) => e instanceof WatchError && /no longer running/.test(e.message));
  // one without a secret (from before) is not one watch can use
  writeFileSync(serverFile(dir), JSON.stringify({ port: 1, token: 'x'.repeat(32), pid: process.pid }));
  assert.throws(() => readServerFile(dir), (e) => e instanceof WatchError && /no port and secret/.test(e.message));
  // a new server replaces it with its own
  const b = await start(dir);
  try {
    assert.equal(readServerFile(dir).port, b.port);
  } finally {
    await b.close();
  }
  assert.throws(() => readServerFile(dir), WatchError);
});

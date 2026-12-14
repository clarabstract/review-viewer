// A slow reader of a stream the server sends (a GraphQL subscription, the
// agent's watch stream) holds up its own stream instead of filling the
// server's memory. First the helpers on fake responses, then the real
// streams on a running server, whose responses are made to look full.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { WATCH_BUFFER_MAX, pipeToResponse, startServer, writeOrDrop } from '../src/review-server.mjs';
import { query } from './gql.mjs';
import stub from './stub-adapter.mjs';

// a response whose buffer is full after every write until 'drain'
function slowResponse() {
  const res = new EventEmitter();
  res.destroyed = false;
  res.written = [];
  res.write = (c) => { res.written.push(c); return false; };
  res.destroy = () => { res.destroyed = true; res.emit('close'); };
  return res;
}
const tick = () => new Promise((r) => { setImmediate(r); });

test('the next chunk waits for the response to drain', async () => {
  let pulled = 0;
  async function* body() {
    for (let i = 0; i < 5; i++) {
      pulled++;
      yield `chunk ${i}`;
    }
  }
  const res = slowResponse();
  const done = pipeToResponse(body(), res);
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(pulled, 1, 'nothing more taken from the stream while the response is full');
  assert.deepEqual(res.written, ['chunk 0']);
  res.emit('drain');
  for (let i = 0; i < 5; i++) await tick();
  assert.deepEqual(res.written, ['chunk 0', 'chunk 1']);
  res.destroy();
  await done;
  assert.ok(pulled < 5, 'a closed response stops the copying');
});

test('a watch stream with too much unread is dropped', () => {
  const res = slowResponse();
  res.writableLength = 0;
  writeOrDrop(res, 'a');
  assert.deepEqual(res.written, ['a']);
  res.writableLength = WATCH_BUFFER_MAX + 1;
  writeOrDrop(res, 'b');
  assert.deepEqual(res.written, ['a']);
  assert.equal(res.destroyed, true);
});

// ---- The real streams --------------------------------------------------------
// A real client on a real socket. Its responses on the server are made to
// look full (writableLength past the limit for a watch stream; write()
// returning false after each event of a subscription, until the test sends
// 'drain'), which a
// socket can't be made to do on cue without waiting on the OS's buffers.

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const restores = [];
const sockets = [];
afterEach(() => { for (const r of restores.splice(0)) r(); });

async function serve(opts = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-backpressure-'));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  const reviewerEnv = { REVIEW_VIEWER_SETTINGS: path.join(dir, 'no-settings.json') };
  return startServer(dir, { adapter: stub, watchFiles: false, reviewerEnv, out: () => {}, log: () => {}, ...opts });
}

// a raw request whose answer is collected as it comes; `closed` resolves when the server drops it
function open(port, head, body = '') {
  const sock = net.connect(port, '127.0.0.1');
  sockets.push(sock);
  const c = { text: '', sock };
  c.closed = new Promise((resolve) => sock.on('close', resolve));
  sock.setEncoding('utf8');
  sock.on('data', (d) => { c.text += d; });
  sock.on('error', () => {});
  sock.write(`${head}\r\nHost: 127.0.0.1:${port}\r\n${body ? `Content-Length: ${Buffer.byteLength(body)}\r\n` : ''}\r\n${body}`);
  return c;
}
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function until(f, what, ms = 5000) {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(10);
  }
}
const within = (p, ms, what) => Promise.race([p, sleep(ms).then(() => { throw new Error(`timed out waiting for ${what}`); })]);

// watch streams' responses report more than WATCH_BUFFER_MAX unread once `full.on`
function fillWatchStreams() {
  // ServerResponse's own, over OutgoingMessage's (which can't be redefined)
  const proto = http.ServerResponse.prototype;
  const real = Object.getOwnPropertyDescriptor(http.OutgoingMessage.prototype, 'writableLength');
  const full = { on: false };
  Object.defineProperty(proto, 'writableLength', {
    configurable: true,
    get() { return full.on && this.req?.url === '/api/watch' ? WATCH_BUFFER_MAX + 1 : real.get.call(this); },
  });
  restores.push(() => { delete proto.writableLength; });
  return full;
}
const watch = (s) => open(s.port, `GET /api/watch HTTP/1.1\r\nX-Review-Secret: ${s.secret}`);

test('a real watch stream that has too much unread is dropped when a question is sent to it', async () => {
  const full = fillWatchStreams();
  const s = await serve();
  try {
    const c = watch(s);
    await until(() => c.text.includes(': connected'), 'the watch stream');
    full.on = true;
    const r = await query(s, 'mutation { ask(target: "note:second", text: "Why?") { id } }');
    assert.equal(r.errors, null);
    await within(c.closed, 3000, 'the stream to be dropped');
    assert.doesNotMatch(c.text, /event: question/, 'the question was never written to it');
  } finally {
    for (const k of sockets.splice(0)) k.destroy();
    await s.close();
  }
});

test('a real watch stream that has too much unread is dropped by its keep-alive', async () => {
  const full = fillWatchStreams();
  const s = await serve({ heartbeatMs: 20 });
  try {
    const c = watch(s);
    await until(() => c.text.includes(': connected'), 'the watch stream');
    full.on = true;
    await within(c.closed, 3000, 'the stream to be dropped');
  } finally {
    for (const k of sockets.splice(0)) k.destroy();
    await s.close();
  }
});

test('a real subscription waits for its response to drain before it sends the next event', async () => {
  const proto = http.ServerResponse.prototype;
  const realWrite = proto.write;
  const held = new Set();
  proto.write = function write(...args) {
    const ok = realWrite.apply(this, args);
    // full after each event (a comment the stream starts with goes through as it is)
    if (!/event-stream/.test(this.req?.headers?.accept ?? '') || !Buffer.from(args[0]).toString().includes('event: next')) return ok;
    held.add(this);
    return false;
  };
  restores.push(() => { proto.write = realWrite; });
  const s = await serve({ heartbeatMs: 20 });
  try {
    const body = JSON.stringify({ query: 'subscription { events { __typename } }' });
    const c = open(s.port, 'POST /graphql HTTP/1.1\r\nAccept: text/event-stream\r\nContent-Type: application/json', body);
    const events = () => (c.text.match(/event: next/g) || []).length;
    await until(() => events() >= 1, 'the first event').catch((e) => { throw new Error(`${e.message}: ${c.text}`); });
    // heartbeats come every 20 ms; none gets through while the response is full
    await sleep(300);
    assert.equal(events(), 1);
    assert.equal(held.size, 1);
    const [res] = held;
    res.emit('drain');
    await until(() => events() >= 2, 'the next event after drain');
    await sleep(100);
    assert.equal(events(), 2, 'one event for each drain');
  } finally {
    for (const k of sockets.splice(0)) k.destroy();
    await s.close();
  }
});

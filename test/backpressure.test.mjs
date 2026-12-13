// A slow reader of a stream the server sends (a GraphQL subscription, the
// agent's watch stream) holds up its own stream instead of filling the
// server's memory.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { WATCH_BUFFER_MAX, pipeToResponse, writeOrDrop } from '../src/review-server.mjs';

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

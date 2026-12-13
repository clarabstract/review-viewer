// The page's request time limit (fetchWithin in src/client/apollo.mjs), on
// the path for browsers without AbortSignal.any: a request that already has
// a signal is still given up after the limit, and still follows that signal.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { fetchWithin } from '../src/client/apollo.mjs';

const realAny = AbortSignal.any;
afterEach(() => { AbortSignal.any = realAny; });

// a fetch that never answers, and ends only when its signal aborts
function hangingFetch() {
  const calls = [];
  const fetch = (uri, init) => {
    calls.push(init);
    return new Promise((_, reject) => {
      const s = init.signal;
      if (s.aborted) return reject(s.reason);
      s.addEventListener('abort', () => reject(s.reason));
    });
  };
  return { fetch, calls };
}

test('without AbortSignal.any, a request with a signal is given up after the limit', async () => {
  AbortSignal.any = undefined;
  const { fetch, calls } = hangingFetch();
  const apollo = new AbortController();
  const started = Date.now();
  await assert.rejects(fetchWithin(100, fetch)('http://x/graphql', { signal: apollo.signal, method: 'POST' }), (e) => e.name === 'TimeoutError');
  assert.ok(Date.now() - started >= 90, 'not before the limit');
  assert.notEqual(calls[0].signal, apollo.signal, 'a signal of its own');
  assert.equal(calls[0].method, 'POST', 'the rest of the request as it was');
});

test('without AbortSignal.any, the request still ends when the incoming signal aborts, before the limit', async () => {
  AbortSignal.any = undefined;
  const { fetch } = hangingFetch();
  const apollo = new AbortController();
  const p = fetchWithin(10000, fetch)('http://x/graphql', { signal: apollo.signal });
  apollo.abort(new Error('cancelled by Apollo'));
  await assert.rejects(p, /cancelled by Apollo/);
  // a signal already aborted ends it at once
  const gone = new AbortController();
  gone.abort(new Error('already gone'));
  await assert.rejects(fetchWithin(10000, fetch)('http://x/graphql', { signal: gone.signal }), /already gone/);
});

test('with AbortSignal.any, the limit and the incoming signal are combined', async () => {
  const { fetch } = hangingFetch();
  const apollo = new AbortController();
  await assert.rejects(fetchWithin(100, fetch)('http://x/graphql', { signal: apollo.signal }), (e) => e.name === 'TimeoutError');
});

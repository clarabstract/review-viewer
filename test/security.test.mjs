// The server's defences, against the stub adapter (it has no page token): Host
// checks, the allowed Tailscale host, the agent-side secret, cross-origin writes, content types, body size, and paths
// in the request. Ported from the solution planner's review-server tests.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { GRAPHQL_MAX_BODY, startServer as start } from '../src/review-server.mjs';
import adapter from './stub-adapter.mjs';

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const startServer = (dir, opts = {}) => start(dir, { adapter, watchFiles: false, ...opts });

function copyFixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-sec-'));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}

async function serve(dir = copyFixture(), opts = {}) {
  const out = [];
  const log = [];
  const s = await startServer(dir, { out: (l) => out.push(l), log: (l) => log.push(l), ...opts });
  const base = `http://127.0.0.1:${s.port}`;
  const headers = {};
  const api = async (method, p, body, extra = {}) => {
    const r = await fetch(base + p, {
      method,
      headers: { ...headers, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...extra },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: r.status, headers: r.headers, body: await r.json().catch(() => null) };
  };
  return { ...s, dir, out, log, base, headers, api };
}

// A raw request, so nothing normalizes the path or fills in the Host.
function raw({ port, method = 'GET', path: p = '/', headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers, setHost: false }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

// the answer mutation as a request body
const ANSWER = 'mutation($input: AnswerInput!) { answer(input: $input) { target } }';
const answerBody = (input) => JSON.stringify({ query: ANSWER, variables: { input } });
const askBody = (target, text) => JSON.stringify({ query: 'mutation($t: ID!, $x: String!) { ask(target: $t, text: $x) { id } }', variables: { t: target, x: text } });
const answersFile = (s) => path.join(s.dir, 'review', 'answers.yaml');
const questionsFile = (s) => path.join(s.dir, 'review', 'questions.yaml');
const yamlOf = (f) => parse(readFileSync(f, 'utf8'));

test('security: a Host other than 127.0.0.1 or localhost on this port is refused', async () => {
  const s = await serve();
  try {
    for (const host of [`evil.example:${s.port}`, `127.0.0.1.nip.io:${s.port}`, `127.0.0.1:${s.port + 1}`, '127.0.0.1', `[::1]:${s.port}`]) {
      const r = await raw({ port: s.port, path: '/', headers: { Host: host } });
      assert.equal(r.status, 421, host);
      assert.doesNotMatch(r.body, /<html/);
    }
    // Node's parser refuses an HTTP/1.1 request with no Host itself (400)
    const none = await raw({ port: s.port, path: '/' });
    assert.ok([400, 421].includes(none.status), `no Host at all: ${none.status}`);
    for (const host of [`127.0.0.1:${s.port}`, `localhost:${s.port}`]) {
      assert.equal((await raw({ port: s.port, path: '/', headers: { Host: host } })).status, 200, host);
    }
  } finally {
    await s.close();
  }
});

test('security: --allow-host lets a Tailscale name through, and nothing else', async () => {
  const s = await serve(copyFixture(), { allowHosts: ['review.example.ts.net'] });
  try {
    assert.ok(s.log.some((l) => /Also answering to review\.example\.ts\.net \(through tailscale serve/.test(l)), 'printed at start-up');
    const get = (host) => raw({ port: s.port, path: '/', headers: { Host: host } });
    assert.equal((await get('review.example.ts.net')).status, 200);
    assert.equal((await get('Review.Example.TS.Net:443')).status, 200, 'any port, any case');
    for (const host of ['evil.example', 'review.example.ts.net.evil.example', 'xreview.example.ts.net', 'review.example.ts.net:443:1', 'example.ts.net']) {
      assert.equal((await get(host)).status, 421, host);
    }
    const post = (origin, host = 'review.example.ts.net') => raw({ port: s.port, method: 'POST', path: '/graphql', headers: { Host: host, Origin: origin, 'Content-Type': 'application/json' }, body: answerBody({ target: 'note:first', verdict: 'accept' }) });
    assert.equal((await post('https://review.example.ts.net')).status, 200);
    assert.equal((await post('http://review.example.ts.net')).status, 403, 'only https from tailscale serve');
    assert.equal((await post('https://evil.example')).status, 403);
    // tailscale serve --https=8443: the page is https://<name>:8443, and so is its Origin
    assert.equal((await post('https://review.example.ts.net:8443', 'review.example.ts.net:8443')).status, 200, 'the port the page came in on');
    assert.equal((await post('https://review.example.ts.net:8443', 'Review.Example.ts.net:8443')).status, 200, 'any case in Host');
    assert.equal((await post('https://review.example.ts.net:9443', 'review.example.ts.net:8443')).status, 403, 'not another port');
    assert.equal((await post('http://review.example.ts.net:8443', 'review.example.ts.net:8443')).status, 403, 'only https');
    assert.equal((await post('https://review.example.ts.net:8443')).status, 403, 'not a port the request did not come in on');
  } finally {
    await s.close();
  }
  for (const h of ['http://x/', 'review.example.net']) await assert.rejects(() => startServer(copyFixture(), { allowHosts: [h], out: () => {}, log: () => {} }), /only takes a Tailscale name/);
});

test('security: the page and its API need no token; the agent-side routes need the folder\'s secret', async () => {
  const s = await serve();
  try {
    assert.equal((await fetch(s.base + '/')).status, 200);
    assert.equal((await fetch(s.url)).status, 200);
    assert.equal((await fetch(s.base + '/api/state')).status, 404, 'the REST state is gone');
    assert.equal((await fetch(`${s.url}graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"query":"{ review { version } }"}' })).status, 200);
    assert.equal((await fetch(s.base + '/nope')).status, 404);
    for (const p of ['/api/watch', '/api/watch/presence']) {
      assert.equal((await fetch(s.base + p)).status, 403, p);
      assert.equal((await fetch(s.base + p, { headers: { 'X-Review-Secret': 'x'.repeat(32) } })).status, 403, `${p}, a wrong secret`);
    }
    assert.equal((await fetch(s.base + '/api/watch/presence', { headers: { 'X-Review-Secret': s.secret } })).status, 200);
    assert.equal((await s.api('POST', '/api/watch/heartbeat', {})).status, 403);
    assert.equal((await s.api('POST', '/api/watch/heartbeat', {}, { 'X-Review-Secret': s.secret })).status, 200);
  } finally {
    await s.close();
  }
});

test('security: a cross-origin POST writes nothing', async () => {
  const s = await serve();
  try {
    const body = answerBody({ target: 'note:first', verdict: 'overrule' });
    for (const type of ['application/json', 'text/plain']) {
      const r = await raw({ port: s.port, method: 'POST', path: '/graphql', headers: { Host: `127.0.0.1:${s.port}`, Origin: 'http://evil.example', 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) }, body });
      assert.equal(r.status, type === 'text/plain' ? 415 : 403, type);
    }
    // nor through fetch from another origin
    const r = await s.api('POST', '/graphql', { query: ANSWER, variables: { input: { target: 'note:first', verdict: 'overrule' } } }, { Origin: 'http://evil.example' });
    assert.equal(r.status, 403);
    // a same-origin one is fine
    assert.equal((await s.api('POST', '/graphql', { query: ANSWER, variables: { input: { target: 'note:first', verdict: 'accept' } } }, { Origin: `http://localhost:${s.port}` })).status, 200);
    assert.deepEqual(yamlOf(answersFile(s)).answers, [{ note: 'first', verdict: 'accept', 'verdict-of': 'ZKTWaG-Fyb0pw-0S' }]);
  } finally {
    await s.close();
  }
});

test('security: a write must be JSON; no CORS headers anywhere; OPTIONS is not answered with any', async () => {
  const s = await serve();
  try {
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'application/jsonx']) {
      const r = await s.api('POST', '/graphql', answerBody({ target: 'note:first', verdict: 'accept' }), { 'Content-Type': type });
      assert.equal(r.status, 415, type);
    }
    assert.equal((await s.api('POST', '/graphql', '{not json')).status, 400);
    // a mutation over GET is refused, and writes nothing
    const viaGet = await fetch(`${s.url}graphql?query=${encodeURIComponent('mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }')}`);
    assert.equal(viaGet.status, 405);
    assert.ok(!existsSync(answersFile(s)));
    const opt = await raw({ port: s.port, method: 'OPTIONS', path: '/graphql', headers: { Host: `127.0.0.1:${s.port}`, Origin: 'http://evil.example', 'Access-Control-Request-Method': 'POST'} });
    assert.equal(opt.status, 405);
    const all = [opt, await raw({ port: s.port, path: '/', headers: { Host: `127.0.0.1:${s.port}`, Origin: 'http://evil.example' } })];
    all.push(await raw({ port: s.port, path: '/graphql?query=%7Breview%7Bversion%7D%7D', headers: { Host: `127.0.0.1:${s.port}`} }));
    for (const r of all) assert.deepEqual(Object.keys(r.headers).filter((h) => h.startsWith('access-control')), []);
    assert.match(all[1].headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(all[1].headers['referrer-policy'], 'no-referrer');
    for (const r of all) {
      assert.equal(r.headers['cross-origin-opener-policy'], 'same-origin');
      assert.equal(r.headers['cross-origin-resource-policy'], 'same-origin');
    }
  } finally {
    await s.close();
  }
});

test('security: a body over 1 MB is refused, by its length or as it streams', async () => {
  const s = await serve();
  try {
    const big = answerBody({ target: 'note:first', verdict: 'accept', comment: 'x'.repeat(GRAPHQL_MAX_BODY) });
    const r1 = await s.api('POST', '/graphql', big);
    assert.equal(r1.status, 413);
    // chunked, with no length up front
    const r2 = await new Promise((resolve) => {
      const req = http.request({ host: '127.0.0.1', port: s.port, method: 'POST', path: '/graphql', headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', () => resolve('reset'));
      const chunk = 'x'.repeat(64 * 1024);
      for (let i = 0; i < Math.ceil(GRAPHQL_MAX_BODY / chunk.length) + 1; i++) req.write(chunk);
      req.end();
    });
    assert.equal(r2, 413);
    assert.ok(!existsSync(answersFile(s)));
    assert.ok(!existsSync(questionsFile(s)));
    // just under the cap is fine
    const ok = await s.api('POST', '/graphql', answerBody({ target: 'note:first', verdict: 'accept', comment: 'y'.repeat(7000) }));
    assert.equal(ok.status, 200);
    assert.equal(ok.body.errors, undefined);
  } finally {
    await s.close();
  }
});

test('security: nothing is served or written from a path in the request', async () => {
  const s = await serve();
  try {
    await s.api('POST', '/graphql', answerBody({ target: 'note:first', verdict: 'accept' }));
    const host = { Host: `127.0.0.1:${s.port}`};
    for (const p of ['/../doc/notes.txt', '/%2e%2e/doc/notes.txt', '/api/../review/answers.yaml', '/review/answers.yaml', '/doc/notes.txt', '//api/state', '/api/state/../../doc', '/index.html', '/..%5c..%5cdoc%5cnotes.txt', `/../../../../Windows/win.ini`]) {
      const r = await raw({ port: s.port, path: p, headers: host });
      assert.equal(r.status, 404, p);
      assert.doesNotMatch(r.body, /verdict|The first note|\[fonts\]/, p);
    }
    // a target that isn't a reference is refused, and only the two files are ever written
    for (const on of ['../../etc/passwd', '..\\..\\x', 'solution-spec.components.../x', 'C:/Windows/win.ini']) {
      const a = await s.api('POST', '/graphql', answerBody({ target: `on:${on}`, comment: 'x' }));
      assert.equal(a.body.errors[0].extensions.code, 'BAD_INPUT', on);
      const q = await s.api('POST', '/graphql', askBody(`on:${on}`, 'x'));
      assert.equal(q.body.errors[0].extensions.code, 'BAD_INPUT', on);
    }
    for (const target of ['at:../answers', 'note:../../x']) {
      const r = await s.api('POST', '/graphql', answerBody({ target, verdict: 'accept', comment: 'x' }));
      assert.equal(r.body.errors[0].extensions.code, 'BAD_INPUT', target);
    }
    assert.deepEqual(readdirSync(path.join(s.dir, 'review')).sort(), ['answers.yaml']);
  } finally {
    await s.close();
  }
});

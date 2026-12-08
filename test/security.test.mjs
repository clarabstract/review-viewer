// The server's defences, against the stub adapter: Host and token checks, the
// allowed proxy host, cross-origin writes, content types, body size, and paths
// in the request. Ported from the solution planner's review-server tests.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { MAX_BODY, startServer as start } from '../src/review-server.mjs';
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
  const headers = { 'X-Review-Token': s.token };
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

const answersFile = (s) => path.join(s.dir, 'review', 'answers.yaml');
const questionsFile = (s) => path.join(s.dir, 'review', 'questions.yaml');
const yamlOf = (f) => parse(readFileSync(f, 'utf8'));

test('security: a Host other than 127.0.0.1 or localhost on this port is refused, token or not', async () => {
  const s = await serve();
  try {
    for (const host of [`evil.example:${s.port}`, `127.0.0.1.nip.io:${s.port}`, `127.0.0.1:${s.port + 1}`, '127.0.0.1', `[::1]:${s.port}`]) {
      const r = await raw({ port: s.port, path: `/?token=${s.token}`, headers: { Host: host } });
      assert.equal(r.status, 421, host);
      assert.doesNotMatch(r.body, /<html/);
    }
    // Node's parser refuses an HTTP/1.1 request with no Host itself (400)
    const none = await raw({ port: s.port, path: `/?token=${s.token}` });
    assert.ok([400, 421].includes(none.status), `no Host at all: ${none.status}`);
    for (const host of [`127.0.0.1:${s.port}`, `localhost:${s.port}`]) {
      assert.equal((await raw({ port: s.port, path: `/?token=${s.token}`, headers: { Host: host } })).status, 200, host);
    }
  } finally {
    await s.close();
  }
});

test('security: --allow-host lets a forwarding proxy\'s hostname through, and nothing else; the token is still needed', async () => {
  const s = await serve(copyFixture(), { allowHosts: ['review.example.net'] });
  try {
    assert.ok(s.log.some((l) => /Also answering to review\.example\.net/.test(l)), 'printed at start-up');
    const get = (host, withToken = true) => raw({ port: s.port, path: withToken ? `/?token=${s.token}` : '/', headers: { Host: host } });
    assert.equal((await get('review.example.net')).status, 200);
    assert.equal((await get('Review.Example.Net:443')).status, 200, 'any port, any case');
    for (const host of ['evil.example', 'review.example.net.evil.example', 'xreview.example.net', 'review.example.net:443:1', 'example.net']) {
      assert.equal((await get(host)).status, 421, host);
    }
    assert.equal((await get('review.example.net', false)).status, 403, 'an allowed host without the token');
    const post = (origin, token = s.token) => raw({ port: s.port, method: 'POST', path: '/api/answer', headers: { Host: 'review.example.net', Origin: origin, 'Content-Type': 'application/json', 'X-Review-Token': token }, body: JSON.stringify({ note: 'first', verdict: 'accept' }) });
    assert.equal((await post('https://review.example.net')).status, 200);
    assert.equal((await post('http://review.example.net')).status, 403, 'only https from the proxy');
    assert.equal((await post('https://evil.example')).status, 403);
    assert.equal((await post('https://review.example.net', 'wrong')).status, 403);
  } finally {
    await s.close();
  }
  await assert.rejects(() => startServer(copyFixture(), { allowHosts: ['http://x/'], out: () => {}, log: () => {} }), /takes a hostname/);
});

test('security: the token is needed on every request, in the URL only for the page', async () => {
  const s = await serve();
  try {
    assert.equal((await fetch(s.base + '/')).status, 403);
    assert.equal((await fetch(s.base + '/?token=wrong')).status, 403);
    assert.equal((await fetch(`${s.base}/?token=${s.token}x`)).status, 403);
    assert.equal((await fetch(`${s.base}/api/state?token=${s.token}`)).status, 403, 'not in the URL for the API');
    assert.equal((await fetch(s.base + '/api/state')).status, 403);
    assert.equal((await fetch(s.base + '/api/events')).status, 403);
    assert.equal((await fetch(s.base + '/api/state', { headers: s.headers })).status, 200);
    assert.equal((await fetch(s.base + '/nope')).status, 403, 'even an unknown path asks for the token first');
  } finally {
    await s.close();
  }
});

test('security: a cross-origin POST without the token writes nothing', async () => {
  const s = await serve();
  try {
    const body = JSON.stringify({ note: 'first', verdict: 'overrule' });
    for (const type of ['application/json', 'text/plain']) {
      const r = await raw({ port: s.port, method: 'POST', path: '/api/answer', headers: { Host: `127.0.0.1:${s.port}`, Origin: 'http://evil.example', 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) }, body });
      assert.equal(r.status, 403);
    }
    // and with the token but from another origin, also refused
    const r = await s.api('POST', '/api/answer', { note: 'first', verdict: 'overrule' }, { Origin: 'http://evil.example' });
    assert.equal(r.status, 403);
    // a same-origin one is fine
    assert.equal((await s.api('POST', '/api/answer', { note: 'first', verdict: 'accept' }, { Origin: `http://localhost:${s.port}` })).status, 200);
    assert.deepEqual(yamlOf(answersFile(s)).answers, [{ note: 'first', verdict: 'accept' }]);
  } finally {
    await s.close();
  }
});

test('security: a write must be JSON; no CORS headers anywhere; OPTIONS is not answered with any', async () => {
  const s = await serve();
  try {
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'application/jsonx']) {
      const r = await s.api('POST', '/api/answer', JSON.stringify({ note: 'first', verdict: 'accept' }), { 'Content-Type': type });
      assert.equal(r.status, 415, type);
    }
    assert.equal((await s.api('POST', '/api/answer', '{not json')).status, 400);
    assert.ok(!existsSync(answersFile(s)));
    const opt = await raw({ port: s.port, method: 'OPTIONS', path: '/api/answer', headers: { Host: `127.0.0.1:${s.port}`, Origin: 'http://evil.example', 'Access-Control-Request-Method': 'POST', 'X-Review-Token': s.token } });
    assert.equal(opt.status, 405);
    const all = [opt, await raw({ port: s.port, path: `/?token=${s.token}`, headers: { Host: `127.0.0.1:${s.port}`, Origin: 'http://evil.example' } })];
    all.push(await raw({ port: s.port, path: '/api/state', headers: { Host: `127.0.0.1:${s.port}`, 'X-Review-Token': s.token } }));
    for (const r of all) assert.deepEqual(Object.keys(r.headers).filter((h) => h.startsWith('access-control')), []);
    assert.match(all[1].headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(all[1].headers['referrer-policy'], 'no-referrer');
  } finally {
    await s.close();
  }
});

test('security: a body over 64 KB is refused, by its length or as it streams', async () => {
  const s = await serve();
  try {
    const big = JSON.stringify({ note: 'first', verdict: 'accept', comment: 'x'.repeat(MAX_BODY) });
    const r1 = await s.api('POST', '/api/answer', big);
    assert.equal(r1.status, 413);
    // chunked, with no length up front
    const r2 = await new Promise((resolve) => {
      const req = http.request({ host: '127.0.0.1', port: s.port, method: 'POST', path: '/api/question', headers: { 'X-Review-Token': s.token, 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', () => resolve('reset'));
      const chunk = 'x'.repeat(16 * 1024);
      for (let i = 0; i < 8; i++) req.write(chunk);
      req.end();
    });
    assert.equal(r2, 413);
    assert.ok(!existsSync(answersFile(s)));
    assert.ok(!existsSync(questionsFile(s)));
    // just under the cap is fine
    const ok = await s.api('POST', '/api/answer', { note: 'first', verdict: 'accept', comment: 'y'.repeat(7000) });
    assert.equal(ok.status, 200);
  } finally {
    await s.close();
  }
});

test('security: nothing is served or written from a path in the request', async () => {
  const s = await serve();
  try {
    await s.api('POST', '/api/answer', { note: 'first', verdict: 'accept' });
    const host = { Host: `127.0.0.1:${s.port}`, 'X-Review-Token': s.token };
    for (const p of ['/../doc/notes.txt', '/%2e%2e/doc/notes.txt', '/api/../review/answers.yaml', '/review/answers.yaml', '/doc/notes.txt', '//api/state', '/api/state/../../doc', '/index.html', '/..%5c..%5cdoc%5cnotes.txt', `/../../../../Windows/win.ini`]) {
      const r = await raw({ port: s.port, path: p, headers: host });
      assert.equal(r.status, 404, p);
      assert.doesNotMatch(r.body, /verdict|The first note|\[fonts\]/, p);
    }
    // a target that isn't a reference is refused, and only the two files are ever written
    for (const on of ['../../etc/passwd', '..\\..\\x', 'solution-spec.components.../x', 'C:/Windows/win.ini']) {
      assert.equal((await s.api('POST', '/api/answer', { on, comment: 'x' })).status, 400, on);
      assert.equal((await s.api('POST', '/api/question', { on, text: 'x' })).status, 400, on);
    }
    assert.equal((await s.api('POST', '/api/answer', { at: '../answers', comment: 'x' })).status, 400);
    assert.equal((await s.api('POST', '/api/answer', { note: '../../x', verdict: 'accept' })).status, 400);
    assert.deepEqual(readdirSync(path.join(s.dir, 'review')).sort(), ['answers.yaml']);
  } finally {
    await s.close();
  }
});

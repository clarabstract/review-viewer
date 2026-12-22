// Folders by path, and no page token: a folder is served at /<name>/, the
// shared server's root lists them, the page and its API (REST and GraphQL)
// need no token, the agent-side routes need the folder's secret, old token
// links are sent on to the readable URL, and the server won't start where
// something other than this machine or Tailscale could reach it.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { StartError, folderName, startServer as start } from '../src/review-server.mjs';
import { startHub, joinHub } from '../src/review-hub.mjs';
import { readServerFile, watchServer } from '../src/review-watch.mjs';
import { query } from './gql.mjs';
import { loadPage, waitFor } from './jsdom-page.mjs';
import adapter from './stub-adapter.mjs';

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true, maxRetries: 10 }); });
const quiet = { out: () => {}, log: () => {} };
const startServer = (dir, opts = {}) => start(dir, { adapter, watchFiles: false, ...quiet, ...opts });

const temp = (p = 'review-viewer-urls-') => {
  const d = mkdtempSync(path.join(os.tmpdir(), p));
  temps.push(d);
  return d;
};
// the fixture in a folder called `name`
function folder(name = 'pg-tenant-guard') {
  const dir = path.join(temp(), name);
  cpSync(FIXTURE, dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  return dir;
}
const hubFile = () => path.join(temp('review-viewer-urls-hub-'), 'hub.json');

function raw({ port, method = 'GET', path: p = '/', headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: `127.0.0.1:${port}`, ...headers }, setHost: false }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}
// a query POSTed to the GraphQL endpoint at `path`
const rawQuery = ({ headers = {}, ...rest }) => raw({ ...rest, method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{"query":"{ review { version } }"}' });
const OLD = 'old-stable-token-aaaaaaaaaaaaaaaaaaaa';

test('folderName: the folder\'s own name as a path segment', () => {
  assert.equal(folderName('/x/pg-tenant-guard'), 'pg-tenant-guard');
  assert.equal(folderName('/x/My Plan_v2'), 'my-plan-v2');
  assert.equal(folderName('/x/Café --- déjà'), 'cafe-deja');
  assert.equal(folderName('/x/__'), 'review');
});

test('urls: a server of its own serves the folder at /<name>/ and at /, with no token, and says so', async () => {
  const out = [];
  const dir = folder();
  const s = await startServer(dir, { out: (l) => out.push(l), serverFile: true });
  try {
    assert.equal(s.url, `http://127.0.0.1:${s.port}/pg-tenant-guard/`);
    assert.deepEqual(out, [`SERVING ${s.url}`]);
    for (const p of ['/pg-tenant-guard/', '/']) {
      const r = await raw({ port: s.port, path: p });
      assert.equal(r.status, 200, p);
      assert.match(r.body, /<html/i);
    }
    assert.equal((await rawQuery({ port: s.port, path: '/pg-tenant-guard/graphql' })).status, 200);
    const noSlash = await raw({ port: s.port, path: '/pg-tenant-guard?changes=x' });
    assert.equal(noSlash.status, 302);
    assert.equal(noSlash.headers.location, '/pg-tenant-guard/?changes=x');
    // a write needs no token either: JSON, from this origin or none
    const w = await fetch(`${s.url}graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${s.port}` }, body: JSON.stringify({ query: 'mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }' }) });
    assert.equal(w.status, 200);
    const g = await query(s, '{ review { answers { target verdict } } }');
    assert.equal(g.status, 200);
    assert.deepEqual(g.data.review.answers, [{ target: 'note:first', verdict: 'accept' }]);
    // the server file says where the folder is, for watch
    const info = readServerFile(dir);
    assert.equal(info.base, '/pg-tenant-guard/');
    assert.equal(info.url, s.url);
    assert.equal(typeof info.secret, 'string');
    assert.equal(info.token, undefined);
  } finally {
    await s.close();
  }
});

test('urls: --name overrides the folder\'s own name, and must be a path segment that isn\'t the server\'s', async () => {
  const s = await startServer(folder(), { name: 'tenants' });
  try {
    assert.equal(s.url, `http://127.0.0.1:${s.port}/tenants/`);
    assert.equal((await rawQuery({ port: s.port, path: '/tenants/graphql' })).status, 200);
  } finally {
    await s.close();
  }
  await assert.rejects(() => startServer(folder(), { name: 'Not A Name' }), (e) => e instanceof StartError && /lowercase letters, digits and dashes/.test(e.message));
  await assert.rejects(() => startServer(folder(), { name: 'hub' }), (e) => e instanceof StartError && /server's own paths/.test(e.message));
  await assert.rejects(() => startServer(folder('api')), (e) => e instanceof StartError && /--name/.test(e.message));
});

test('urls: the server refuses to start with an --allow-host that isn\'t a Tailscale name, or a bind beyond this machine', async () => {
  for (const h of ['review.example.net', 'ts.net', 'example.ts.net', 'example.ts.net.evil.example', 'http://x.example.ts.net/']) {
    await assert.rejects(() => startServer(folder(), { allowHosts: [h] }), (e) => e instanceof StartError && /only takes a Tailscale name/.test(e.message) && /no token/.test(e.message), h);
  }
  for (const b of ['0.0.0.0', '::', '192.168.1.5', '100.64.0.1']) {
    await assert.rejects(() => startServer(folder(), { bind: b }), (e) => e instanceof StartError && /only listens on this machine/.test(e.message) && /tailscale serve/.test(e.message), b);
  }
  // the IPv6 loopback is this machine too, but not where the server listens: refused, not ignored
  for (const b of ['::1', '[::1]']) {
    await assert.rejects(() => startServer(folder(), { bind: b }), (e) => e instanceof StartError && /127\.0\.0\.1 only/.test(e.message), b);
  }
  const s = await startServer(folder(), { allowHosts: ['my-pc.example.ts.net'], bind: 'localhost' });
  try {
    const r = await rawQuery({ port: s.port, path: '/pg-tenant-guard/graphql', headers: { Host: 'my-pc.example.ts.net' } });
    assert.equal(r.status, 200);
    assert.equal((await rawQuery({ port: s.port, path: '/pg-tenant-guard/graphql', headers: { Host: 'evil.example' } })).status, 421);
  } finally {
    await s.close();
  }
});

test('urls: without a token, a cross-origin write, a non-JSON POST and GET are all refused', async () => {
  const dir = folder();
  const s = await startServer(dir);
  try {
    const mutation = JSON.stringify({ query: 'mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }' });
    for (const p of ['/pg-tenant-guard/graphql']) {
      const b = mutation;
      for (const origin of ['http://evil.example', 'null', 'https://my-pc.example.ts.net']) {
        assert.equal((await raw({ port: s.port, method: 'POST', path: p, headers: { Origin: origin, 'Content-Type': 'application/json' }, body: b })).status, 403, `${p} ${origin}`);
      }
      for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
        assert.equal((await raw({ port: s.port, method: 'POST', path: p, headers: { 'Content-Type': type }, body: b })).status, 415, `${p} ${type}`);
      }
    }
    const m = encodeURIComponent('mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }');
    assert.equal((await raw({ port: s.port, path: `/pg-tenant-guard/graphql?query=${m}`, headers: { Accept: 'application/json' } })).status, 405);
    assert.equal(existsSync(path.join(dir, 'review', 'answers.yaml')), false);
  } finally {
    await s.close();
  }
});

test('urls: a link with the folder\'s old token is sent on to its readable URL', async () => {
  const dir = folder();
  writeFileSync(path.join(dir, 'review', 'server-token'), `${OLD}\n`);
  const s = await startServer(dir);
  try {
    const r = await raw({ port: s.port, path: `/?token=${OLD}&changes=git:HEAD` });
    assert.equal(r.status, 302);
    assert.equal(r.headers.location, '/pg-tenant-guard/?changes=git%3AHEAD');
    // open tabs keep working: following it gets the page
    assert.equal((await fetch(`http://127.0.0.1:${s.port}/?token=${OLD}`)).status, 200);
  } finally {
    await s.close();
  }
});

test('urls: the shared server lists its folders at /, serves each at /<name>/, and sends old token links on', async () => {
  const file = hubFile();
  const hub = await startHub({ file, start: startServer, log: () => {} });
  const a = folder('pg-tenant-guard');
  const b = folder('framework-plan');
  writeFileSync(path.join(a, 'review', 'server-token'), `${OLD}\n`);
  const sa = await startServer(a, { host: hub.api });
  const sb = await startServer(b, { host: hub.api });
  try {
    assert.equal(hub.url, `http://127.0.0.1:${hub.port}/`);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).token, undefined);
    assert.equal(sa.url, `http://127.0.0.1:${hub.port}/pg-tenant-guard/`);
    const index = await raw({ port: hub.port, path: '/' });
    assert.equal(index.status, 200);
    assert.match(index.body, /href="\/pg-tenant-guard\/"/);
    assert.match(index.body, /href="\/framework-plan\/"/);
    // each folder by its path, and only its own
    await fetch(`${sa.url}graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }' }) });
    assert.deepEqual((await query(sa, '{ review { answers { target } } }')).data.review.answers, [{ target: 'note:first' }]);
    assert.deepEqual((await query(sb, '{ review { answers { target } } }')).data.review.answers, []);
    assert.equal((await raw({ port: hub.port, path: '/graphql?query=%7Breview%7Bversion%7D%7D' })).status, 404, 'the root has no folder API');
    assert.equal((await raw({ port: hub.port, path: '/graphql', method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"query":"{ review { version } }"}' })).status, 404);
    assert.equal((await raw({ port: hub.port, path: '/nope/' })).status, 404);
    const noSlash = await raw({ port: hub.port, path: '/framework-plan' });
    assert.equal(noSlash.status, 302);
    assert.equal(noSlash.headers.location, '/framework-plan/');
    // old links
    const old = await raw({ port: hub.port, path: `/?token=${OLD}` });
    assert.equal(old.status, 302);
    assert.equal(old.headers.location, '/pg-tenant-guard/');
    const unknown = await raw({ port: hub.port, path: '/?token=someone-elses-token-bbbbbbbbbbbbbbbb' });
    assert.equal(unknown.status, 302);
    assert.equal(unknown.headers.location, '/');
  } finally {
    await sa.close();
    await sb.close();
    await hub.close();
  }
});

test('urls: two folders with the same name on the shared server: the second is refused, and --name serves it', async () => {
  const hub = await startHub({ file: hubFile(), start: startServer, log: () => {} });
  const first = folder('plan');
  const second = folder('plan');
  const sa = await startServer(first, { host: hub.api });
  try {
    await assert.rejects(() => startServer(second, { host: hub.api }), (e) => e instanceof StartError && e.message.includes(`Another folder, ${first}, is already served as /plan/`) && /--name/.test(e.message));
    const sb = await startServer(second, { host: hub.api, name: 'plan-two' });
    try {
      assert.equal(sb.url, `http://127.0.0.1:${hub.port}/plan-two/`);
      assert.equal((await rawQuery({ port: hub.port, path: '/plan-two/graphql' })).status, 200);
    } finally {
      await sb.close();
    }
  } finally {
    await sa.close();
    await hub.close();
  }
});

test('urls: the agent-side routes still need their secret: watch, heartbeat, presence and registering', async () => {
  const hub = await startHub({ file: hubFile(), start: startServer, log: () => {} });
  const dir = folder();
  const s = await startServer(dir, { host: hub.api, serverFile: true });
  try {
    const p = (r) => `/pg-tenant-guard${r}`;
    const asked = [
      await raw({ port: hub.port, path: p('/api/watch') }),
      await raw({ port: hub.port, path: p('/api/watch/presence') }),
      await raw({ port: hub.port, method: 'POST', path: p('/api/watch/heartbeat'), headers: { 'Content-Type': 'application/json' }, body: '{}' }),
      await raw({ port: hub.port, path: p('/api/watch/presence'), headers: { 'X-Review-Secret': 'wrong' } }),
      await raw({ port: hub.port, path: p('/api/watch/presence'), headers: { 'X-Review-Secret': hub.secret } }),
    ];
    for (const r of asked) assert.equal(r.status, 403);
    const ok = await raw({ port: hub.port, path: p('/api/watch/presence'), headers: { 'X-Review-Secret': s.secret } });
    assert.equal(ok.status, 200);
    assert.deepEqual(JSON.parse(ok.body), { present: false });
    // watch finds the folder's path and secret in review/server.json
    const ac = new AbortController();
    const watching = watchServer(dir, { out: () => {}, log: () => {}, signal: ac.signal });
    const present = async () => JSON.parse((await raw({ port: hub.port, path: p('/api/watch/presence'), headers: { 'X-Review-Secret': s.secret } })).body).present;
    for (let i = 0; !(await present()); i++) {
      if (i > 100) throw new Error('watch never connected');
      await new Promise((r) => setTimeout(r, 50));
    }
    ac.abort();
    await watching;
    // registering needs the hub's secret
    const reg = await raw({ port: hub.port, method: 'POST', path: '/hub/register', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(reg.status, 403);
    const r = await joinHub({ port: hub.port, secret: 'wrong' }, { dir: folder('other'), adapterUrl: adapter.url, out: () => {}, log: () => {} });
    assert.equal(r.status, 'unreachable');
  } finally {
    await s.close();
    await hub.close();
  }
});

test('urls: a folder\'s page works at /<name>/ on the shared server, the bundle\'s API calls included', async () => {
  const hub = await startHub({ file: hubFile(), start: startServer, log: () => {} });
  const s = await startServer(folder(), { host: hub.api });
  const asked = [];
  const ac = new AbortController();
  try {
    const html = await (await fetch(s.url)).text();
    const { w } = loadPage(html, {
      url: s.url,
      fetch: (url, opts = {}) => {
        const u = new URL(url, s.url);
        asked.push(u.pathname);
        return fetch(u, { ...opts, signal: opts.signal ?? ac.signal });
      },
    });
    try {
      await waitFor(() => asked.includes('/pg-tenant-guard/graphql') && w.document.querySelector('.pw-pill'), { timeout: 10000, message: `asked ${asked}` });
      assert.ok(asked.every((p) => p.startsWith('/pg-tenant-guard/')), asked.join(', '));
      const state = await fetch(`${s.url}graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"query":"{ review { version } }"}' });
      assert.equal(state.status, 200);
    } finally {
      w.close();
    }
  } finally {
    ac.abort();
    await s.close();
    await hub.close();
  }
});

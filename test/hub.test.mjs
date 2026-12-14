// The shared server (review-hub.mjs): the first folder's command becomes it,
// later ones register with it, each folder is served at its own path and keeps its own
// server.json, the shared page lists them, a folder it can't serve falls back
// to a server of its own, and when the shared server stops another folder
// takes over on the same port.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compatible, joinHub, readHub } from '../src/review-hub.mjs';
import { resolveSharedPort } from '../src/review-server.mjs';
import { query } from './gql.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'fixture');
const CLI = path.join(HERE, 'stub-cli.mjs');
const temps = [];
const children = [];
after(() => {
  for (const c of children) if (c.exitCode === null) c.kill();
  for (const d of temps) rmSync(d, { recursive: true, force: true });
});

const temp = (p = 'review-viewer-hub-') => {
  const d = mkdtempSync(path.join(os.tmpdir(), p));
  temps.push(d);
  return d;
};
function copyFixture() {
  const dir = temp('review-viewer-hub-folder-');
  cpSync(FIXTURE, dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  return dir;
}

// Starts the stub's command line on `dir`, sharing the hub file `hub`.
// Resolves once it prints SERVING, with its lines so far and more to come.
function run(dir, hub, extra = [], env = {}) {
  const child = spawn(process.execPath, [CLI, dir, ...extra], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, REVIEW_VIEWER_HUB: hub, REVIEW_VIEWER_OWN_SERVER: '', ...env } });
  children.push(child);
  const lines = { out: [], err: [] };
  const wait = (re, ms = 10000) =>
    new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timed out waiting for ${re}\nstdout: ${lines.out.join('\n')}\nstderr: ${lines.err.join('\n')}`)), ms);
      const check = () => {
        const hit = [...lines.out, ...lines.err].find((l) => re.test(l));
        if (hit) {
          clearTimeout(t);
          resolve(hit);
          return true;
        }
        return false;
      };
      if (check()) return;
      const on = () => { if (check()) { child.stdout.off('data', on); child.stderr.off('data', on); } };
      child.stdout.on('data', on);
      child.stderr.on('data', on);
    });
  for (const [stream, into] of [[child.stdout, lines.out], [child.stderr, lines.err]]) {
    let buf = '';
    stream.setEncoding('utf8');
    stream.on('data', (c) => {
      buf += c;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        into.push(buf.slice(0, i).replace(/\r$/, ''));
        buf = buf.slice(i + 1);
      }
    });
  }
  return { child, lines, wait, serving: wait(/^SERVING /) };
}

const serverFile = (dir) => JSON.parse(readFileSync(path.join(dir, 'review', 'server.json'), 'utf8'));
// a path under a folder's own (its server.json's url, http://127.0.0.1:<port>/<name>/)
const get = (s, p) => fetch(new URL(p.replace(/^\//, ''), s.url));
// the folder's review over GraphQL: the HTTP status, and the solution it answers with
const review = async (s) => {
  const r = await query(s, '{ review { solution } }');
  return { status: r.status, solution: r.data?.review?.solution };
};
const exited = (child) => new Promise((r) => (child.exitCode !== null ? r() : child.once('exit', r)));

test('compatible: the same major, or before 1.0 the same minor', () => {
  assert.equal(compatible('0.6.0', '0.6.3'), true);
  assert.equal(compatible('0.6.0', '0.7.0'), false);
  assert.equal(compatible('1.2.0', '1.9.1'), true);
  assert.equal(compatible('1.2.0', '2.0.0'), false);
  assert.equal(compatible('nonsense', '0.6.0'), false);
});

test('two folders on one port: each at its own path, both listed on the shared page', async () => {
  const hub = path.join(temp(), 'hub.json');
  const a = copyFixture();
  const b = copyFixture();
  const ra = run(a, hub);
  await ra.serving;
  await ra.wait(/^Shared review server: /);
  const rb = run(b, hub);
  await rb.serving;
  await rb.wait(/^On the shared review server/);
  const sa = serverFile(a);
  const sb = serverFile(b);
  assert.equal(sa.port, sb.port, 'one port');
  assert.equal(sa.url, `http://127.0.0.1:${sa.port}/${path.basename(a).toLowerCase()}/`);
  assert.notEqual(sa.url, sb.url, 'a path each');
  assert.notEqual(sa.secret, sb.secret, 'a secret each');
  assert.ok(ra.lines.out.includes(`SERVING ${sa.url}`));
  assert.ok(rb.lines.out.includes(`SERVING ${sb.url}`));
  assert.equal(sa.pid, ra.child.pid, 'the shared server is the first command');
  assert.equal(sb.pid, ra.child.pid);
  for (const s of [sa, sb]) {
    const page = await fetch(s.url);
    assert.equal(page.status, 200);
    assert.ok((await review(s)).solution, 'its own review');
  }
  const h = readHub(hub);
  assert.equal(h.port, sa.port);
  assert.ok(ra.lines.err.includes(`Shared review server: every folder it serves is listed at http://127.0.0.1:${h.port}/`));
  const list = await (await fetch(`http://127.0.0.1:${h.port}/`)).text();
  assert.ok(list.includes(a.replace(/&/g, '&amp;')) && list.includes(b.replace(/&/g, '&amp;')), 'both folders listed');
  assert.ok(list.includes(`href="/${path.basename(a).toLowerCase()}/"`), 'by their paths');
  assert.equal((await query({ url: `http://127.0.0.1:${h.port}/` }, '{ review { solution } }')).status, 404, 'the root is not a folder');

  // B stopping takes its folder off, and leaves A
  rb.child.stdin.end();
  await exited(rb.child);
  assert.equal((await review(sb)).status, 404);
  assert.equal(existsSync(path.join(b, 'review', 'server.json')), false);
  assert.equal((await review(sa)).status, 200);
  ra.child.stdin.end();
  await exited(ra.child);
  assert.equal(existsSync(hub), false, 'the hub file goes with the shared server');
});

test('the shared server stopping: a registered folder takes over on the same port, at the same path', async () => {
  const hub = path.join(temp(), 'hub.json');
  const a = copyFixture();
  const b = copyFixture();
  const ra = run(a, hub);
  await ra.serving;
  const rb = run(b, hub);
  await rb.serving;
  const before = serverFile(b);
  ra.child.stdin.end();
  await exited(ra.child);
  await rb.wait(/^Shared review server: /);
  const now = serverFile(b);
  assert.equal(now.port, before.port, 'the same port, so open pages reconnect');
  assert.equal(now.url, before.url);
  assert.equal(now.pid, rb.child.pid);
  assert.equal((await review(now)).status, 200);
  rb.child.stdin.end();
  await exited(rb.child);
});

test('a second folder with the same name is refused, and serves with --name', async () => {
  const hub = path.join(temp(), 'hub.json');
  const a = path.join(temp(), 'plan');
  const b = path.join(temp(), 'plan');
  for (const d of [a, b]) {
    cpSync(FIXTURE, d, { recursive: true });
    mkdirSync(path.join(d, 'review'), { recursive: true });
  }
  const ra = run(a, hub);
  await ra.serving;
  const rb = run(b, hub);
  rb.serving.catch(() => {}); // it never serves
  await rb.wait(/already served as \/plan\//);
  await exited(rb.child);
  assert.equal(rb.child.exitCode, 1);
  assert.ok(rb.lines.err.some((l) => l.includes(`Another folder, ${a}, is already served as /plan/ on the shared review server`) && l.includes('--name')), rb.lines.err.join('\n'));
  const rc = run(b, hub, ['--name', 'plan-b']);
  await rc.serving;
  assert.equal(serverFile(b).url, `http://127.0.0.1:${serverFile(a).port}/plan-b/`);
  rc.child.stdin.end();
  await exited(rc.child);
  ra.child.stdin.end();
  await exited(ra.child);
});

test('a folder the shared server cannot serve falls back to a server of its own', async () => {
  const hub = path.join(temp(), 'hub.json');
  const a = copyFixture();
  const ra = run(a, hub);
  await ra.serving;
  const h = readHub(hub);
  const adapterUrl = pathToFileURL(path.join(HERE, 'stub-adapter.mjs')).href;
  const r = await joinHub(h, { dir: copyFixture(), adapterUrl, version: '99.0.0', out: () => {}, log: () => {} });
  assert.equal(r.status, 'fallback');
  assert.match(r.reason, /review-viewer/);
  // another ATTENTION_RATER_DIR, through the command line
  const b = copyFixture();
  const rb = run(b, hub, [], { ATTENTION_RATER_DIR: temp() });
  await rb.serving;
  await rb.wait(/Not on the shared review server: .*ATTENTION_RATER_DIR/);
  assert.notEqual(serverFile(b).port, h.port, 'a port of its own');
  // and --own-server asks for one outright
  const c = copyFixture();
  const rc = run(c, hub, ['--own-server']);
  await rc.serving;
  assert.notEqual(serverFile(c).port, h.port);
  // the same folder twice is refused
  const again = await joinHub(h, { dir: a, adapterUrl, out: () => {}, log: () => {} });
  assert.equal(again.status, 'refused');
  for (const x of [ra, rb, rc]) x.child.stdin.end();
  await Promise.all([ra, rb, rc].map((x) => exited(x.child)));
});

// ---- the shared server's port is configured, never random --------------------

const freePort = async () => {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
};

test('resolveSharedPort: --port, then REVIEW_VIEWER_PORT, then settings.json, then 8787; never 0', () => {
  const none = { env: { REVIEW_VIEWER_SETTINGS: path.join(temp(), 'none.json') } };
  assert.equal(resolveSharedPort(none), 8787);
  const file = path.join(temp(), 'settings.json');
  writeFileSync(file, JSON.stringify({ port: 9101 }));
  assert.equal(resolveSharedPort({ env: { REVIEW_VIEWER_SETTINGS: file } }), 9101);
  assert.equal(resolveSharedPort({ env: { REVIEW_VIEWER_SETTINGS: file, REVIEW_VIEWER_PORT: '9102' } }), 9102);
  assert.equal(resolveSharedPort({ flag: '9103', env: { REVIEW_VIEWER_SETTINGS: file, REVIEW_VIEWER_PORT: '9102' } }), 9103);
  for (const bad of ['0', 'abc', '70000', '1.5']) assert.throws(() => resolveSharedPort({ flag: bad, env: {} }), /--port must be a port number/);
  assert.throws(() => resolveSharedPort({ env: { REVIEW_VIEWER_PORT: '0', REVIEW_VIEWER_SETTINGS: file } }), /REVIEW_VIEWER_PORT/);
});

test('no --port: the shared server listens on the configured port, from the environment or settings.json', async () => {
  const fromEnv = await freePort();
  const a = copyFixture();
  const ra = run(a, path.join(temp(), 'hub.json'), [], { REVIEW_VIEWER_PORT: String(fromEnv) });
  await ra.serving;
  assert.equal(serverFile(a).port, fromEnv);

  const fromSettings = await freePort();
  const settings = path.join(temp(), 'settings.json');
  writeFileSync(settings, JSON.stringify({ port: fromSettings }));
  const b = copyFixture();
  const rb = run(b, path.join(temp(), 'hub.json'), [], { REVIEW_VIEWER_PORT: '', REVIEW_VIEWER_SETTINGS: settings });
  await rb.serving;
  assert.equal(serverFile(b).port, fromSettings);
  for (const x of [ra, rb]) x.child.stdin.end();
  await Promise.all([ra, rb].map((x) => exited(x.child)));
});

test('a --port other than the running server\'s is ignored, and the folder joins', async () => {
  const hub = path.join(temp(), 'hub.json');
  const port = await freePort();
  const other = await freePort();
  const ra = run(copyFixture(), hub, [], { REVIEW_VIEWER_PORT: String(port) });
  await ra.serving;
  const b = copyFixture();
  const rb = run(b, hub, ['--port', String(other)]);
  await rb.serving;
  await rb.wait(new RegExp(`--port ${other} is ignored: the shared review server is on port ${port}`));
  assert.equal(serverFile(b).port, port);
  for (const x of [ra, rb]) x.child.stdin.end();
  await Promise.all([ra, rb].map((x) => exited(x.child)));
});

test('the configured port held by something else: exits with a message naming it, on no other port', async () => {
  const blocker = net.createServer();
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  const port = blocker.address().port;
  try {
    const hub = path.join(temp(), 'hub.json');
    const dir = copyFixture();
    const r = run(dir, hub, [], { REVIEW_VIEWER_PORT: String(port) });
    r.serving.catch(() => {});
    await exited(r.child);
    const code = r.child.exitCode;
    assert.equal(code, 1);
    const err = r.lines.err.join('\n');
    assert.match(err, new RegExp(`Port ${port} is in use`));
    assert.match(err, /--port/);
    assert.match(err, /REVIEW_VIEWER_PORT/);
    assert.equal(r.lines.out.some((l) => l.startsWith('SERVING')), false, 'serves nothing');
    assert.equal(existsSync(path.join(dir, 'review', 'server.json')), false);
    assert.equal(existsSync(hub), false);
  } finally {
    await new Promise((r) => blocker.close(r));
  }
});

test('the shared server stopping: the next folder re-hosts on the same configured port', async () => {
  const hub = path.join(temp(), 'hub.json');
  const port = await freePort();
  const env = { REVIEW_VIEWER_PORT: String(port) };
  const ra = run(copyFixture(), hub, [], env);
  await ra.serving;
  const b = copyFixture();
  const rb = run(b, hub, [], env);
  await rb.serving;
  assert.equal(serverFile(b).port, port);
  ra.child.stdin.end();
  await exited(ra.child);
  await rb.wait(/^Shared review server: /);
  assert.equal(serverFile(b).port, port);
  assert.equal(readHub(hub).port, port);
  rb.child.stdin.end();
  await exited(rb.child);
});

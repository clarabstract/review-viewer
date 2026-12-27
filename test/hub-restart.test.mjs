// Restarting the shared review server on the code on disk (hub-restart.mjs):
// a skill with a review-viewer of its own is updated under a running server,
// as `npm ci` and a commit do it, and the server is asked to restart.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { newestCli, versionAt } from '../src/hub-restart.mjs';
import { alive, readHub } from '../src/review-hub.mjs';
import { query } from './gql.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const temps = [];
const pids = new Set();
const stopAll = () => {
  for (const p of pids) try { process.kill(p); } catch {}
  pids.clear();
};
afterEach(stopAll);
after(() => {
  for (const d of temps) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
const temp = (at = path.join(os.tmpdir(), 'restart-test-')) => {
  const d = mkdtempSync(at);
  temps.push(d);
  return d;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, get, ms = 20000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) {
    const v = await get();
    if (v) return v;
  }
  throw new Error(`timed out waiting for ${what}`);
}

// A skill: its script and adapter, and a review-viewer installed beside them.
// Inside this package, so that what review-viewer itself needs is found.
function skill() {
  const dir = temp(path.join(ROOT, '.restart-test-'));
  const viewer = path.join(dir, 'node_modules', 'review-viewer');
  mkdirSync(viewer, { recursive: true });
  cpSync(path.join(ROOT, 'src'), path.join(viewer, 'src'), { recursive: true });
  cpSync(path.join(ROOT, 'package.json'), path.join(viewer, 'package.json'));
  for (const f of ['stub-adapter.mjs', 'stub-cli.mjs', 'state-doc.mjs', 'fake-rater.mjs']) {
    writeFileSync(path.join(dir, f), readFileSync(path.join(HERE, f), 'utf8').replaceAll("'../src/", "'./node_modules/review-viewer/src/"));
  }
  const edit = (rel, from, to) => {
    const file = path.join(dir, rel);
    const text = readFileSync(file, 'utf8');
    assert.ok(text.includes(from), `${rel} has ${from}`);
    writeFileSync(file, text.replace(from, to));
  };
  return {
    dir, viewer, cli: path.join(dir, 'stub-cli.mjs'), edit,
    // an update: another version, and pages with another title
    update(title, version = '0.999.0') {
      edit('stub-adapter.mjs', "title: 'Notes'", `title: '${title}'`);
      const file = path.join(viewer, 'package.json');
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), version }));
    },
  };
}
function folder() {
  const dir = temp();
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  return dir;
}
const freePort = async () => {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
};

async function place() {
  const file = path.join(temp(), 'hub.json');
  const port = await freePort();
  const env = { ...process.env, REVIEW_VIEWER_HUB: file, REVIEW_VIEWER_PORT: String(port), REVIEW_VIEWER_OWN_SERVER: '' };
  const start = (cli, args) => {
    const child = spawn(process.execPath, [cli, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    pids.add(child.pid);
    const said = { out: '', err: '' };
    child.stdout.on('data', (c) => { said.out += c; });
    child.stderr.on('data', (c) => { said.err += c; });
    const done = new Promise((r) => child.once('close', (code) => r({ code, ...said })));
    return { child, said, done };
  };
  const hub = () => {
    const h = readHub(file);
    if (h) pids.add(h.pid);
    return h;
  };
  const up = (ms) => until('the shared server', async () => hub() && (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) && hub(), ms);
  const restart = async (init = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}/hub/restart`, { method: 'POST', ...init });
    hub();
    return { status: r.status, ...(await r.json()) };
  };
  const at = (dir) => `http://127.0.0.1:${port}/${path.basename(dir).toLowerCase()}/`;
  const page = async (dir) => {
    const r = await fetch(at(dir)).catch(() => null);
    return r ? { status: r.status, text: await r.text() } : { status: 0, text: '' };
  };
  const serving = (p) => until('SERVING', () => /^SERVING /m.test(p.said.out));
  return { file, at, port, start, hub, up, restart, page, serving };
}
const titled = (page, title) => page.status === 200 && page.text.includes(`<title>${title}`);

test('an updated skill: the server restarts on the new code, on the same port, and the folders come back', async () => {
  const s = skill();
  const p = await place();
  const old = p.start(s.cli, ['hub']);
  const before = await p.up();
  const dir = folder();
  const review = p.start(s.cli, [dir]);
  await p.serving(review);
  assert.ok(titled(await p.page(dir), 'Notes'));
  s.update('Updated');
  assert.ok(titled(await p.page(dir), 'Notes'), 'the old code until it is asked');
  const r = await p.restart();
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.deepEqual({ restarted: r.restarted, version: r.version, unreadable: r.unreadable }, { restarted: true, version: '0.999.0', unreadable: [] });
  assert.notEqual(r.pid, before.pid);
  assert.equal(p.hub().pid, r.pid);
  assert.equal(p.hub().port, p.port);
  await until('the folder on the new code', async () => titled(await p.page(dir), 'Updated'));
  assert.equal((await old.done).code, 0, 'the old server ends');
  assert.equal(review.child.exitCode, null, 'the command that serves the folder goes on');
  assert.equal(JSON.parse(readFileSync(path.join(dir, 'review', 'server.json'), 'utf8')).pid, r.pid, 'not on a server of its own');
});

test('new code that does not work is never switched to', async () => {
  const s = skill();
  const p = await place();
  p.start(s.cli, ['hub']);
  const before = await p.up();
  const dir = folder();
  await p.serving(p.start(s.cli, [dir]));
  s.edit('stub-adapter.mjs', 'const doc = ({ notes }) =>', 'const doc = ({ notes }) => missing.function() ||');
  const r = await p.restart();
  assert.equal(r.status, 500);
  assert.equal(r.restarted, false);
  assert.match(r.error, /old one keeps running[^]*missing is not defined/);
  assert.equal(p.hub().pid, before.pid);
  assert.ok(titled(await p.page(dir), 'Notes'));
  const cmd = await p.start(s.cli, ['restart']).done;
  assert.equal(cmd.code, 1);
  assert.match(cmd.err, /NOT RESTARTED: .*missing is not defined/s);
});

test('a new server that does not come up: the old one takes the port back, its folders still on it', async () => {
  const s = skill();
  const p = await place();
  p.start(s.cli, ['hub']);
  const before = await p.up();
  const dir = folder();
  const review = p.start(s.cli, [dir]);
  await p.serving(review);
  s.edit('stub-cli.mjs', 'const commands = {', "if (process.argv[2] === 'hub' && !process.argv.includes('--check')) throw new Error('not today');\nconst commands = {");
  const r = await p.restart();
  assert.equal(r.status, 500);
  assert.match(r.error, /didn't start, so the old one keeps running/);
  assert.equal(p.hub().pid, before.pid);
  assert.ok(titled(await p.page(dir), 'Notes'));
  assert.equal(review.said.out.match(/^SERVING /gm).length, 1, 'the folder never left');
  assert.equal((await p.restart()).status, 500, 'and it can be asked again');
});

test('a folder\'s own command that became the shared server hands over, and goes on serving its folder', async () => {
  const s = skill();
  const p = await place();
  const dir = folder();
  const review = p.start(s.cli, [dir]);
  await p.serving(review);
  await p.up();
  s.update('Updated');
  const cmd = await p.start(s.cli, ['restart']).done;
  assert.equal(cmd.code, 0, `${cmd.err}\n${review.said.err}`);
  assert.match(cmd.out, /^RESTARTED \{"from":"[\d.]+","version":"0\.999\.0"/);
  await until('the folder on the new code', async () => titled(await p.page(dir), 'Updated'));
  assert.notEqual(p.hub().pid, review.child.pid);
  assert.equal(review.child.exitCode, null);
  review.child.kill();
  await until('the folder to go', async () => (await p.page(dir)).status === 404);
});

test('a folder left behind by a server that died starts the code on disk, not its own', async () => {
  const s = skill();
  const p = await place();
  const first = p.start(s.cli, ['hub']);
  await p.up();
  const dir = folder();
  const review = p.start(s.cli, [dir]);
  await p.serving(review);
  s.update('Updated');
  first.child.kill();
  await until('the folder on the new code', async () => titled(await p.page(dir), 'Updated'));
  assert.notEqual(p.hub().pid, review.child.pid);
});

test('the installed files gone, as they are during an install: the pages and the list are still served', async () => {
  const s = skill();
  const p = await place();
  p.start(s.cli, ['hub']);
  const before = await p.up();
  const dir = folder();
  await p.serving(p.start(s.cli, [dir]));
  rmSync(s.viewer, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  assert.ok(!existsSync(s.viewer));
  writeFileSync(path.join(dir, 'doc', 'notes.txt'), 'first: drawn again\n');
  await until('the changed page', async () => (await p.page(dir)).text.includes('drawn again'));
  assert.equal((await fetch(`http://127.0.0.1:${p.port}/`)).status, 200);
  assert.ok((await query({ url: p.at(dir) }, '{ review { build } }')).data.review.build);
  const r = await p.restart();
  assert.equal(r.restarted, false, 'half an install is not switched to');
  assert.equal(p.hub().pid, before.pid);
});

test('a restart waits for the question being answered', async () => {
  const s = skill();
  const p = await place();
  p.start(s.cli, ['hub']);
  await p.up();
  const dir = folder();
  const go = path.join(temp(), 'go');
  const answerer = path.join(temp(), 'answer.mjs');
  writeFileSync(answerer, `import { existsSync } from 'node:fs'; import { spawnSync } from 'node:child_process';
const t = setInterval(() => { if (!existsSync(${JSON.stringify(go)})) return; clearInterval(t);
process.exitCode = spawnSync(process.execPath, [${JSON.stringify(s.cli)}, 'reply', process.env.REVIEW_SOLUTION_DIR, process.env.REVIEW_QUESTION_ID, '--text', 'Here.'], { stdio: 'inherit' }).status; }, 50);`);
  await p.serving(p.start(s.cli, [dir, '--wake-command', `"${process.execPath}" "${answerer}"`]));
  const at = { url: p.at(dir) };
  const asked = await query(at, 'mutation { ask(target: "at:summary", text: "Why?") { __typename } }');
  assert.ok(!asked.errors && asked.data, JSON.stringify(asked));
  let done = false;
  const restarting = p.restart().then((r) => { done = true; return r; });
  await sleep(4000);
  assert.equal(done, false);
  const second = await p.restart();
  assert.deepEqual([second.status, second.busy], [409, true]);
  writeFileSync(go, '');
  assert.equal((await restarting).restarted, true);
  assert.match(readFileSync(path.join(dir, 'review', 'questions.yaml'), 'utf8'), /Here\./);
});

test('a folder that starts while the port is free: it is the new server, and no folder is left behind', async () => {
  const s = skill();
  const p = await place();
  const old = p.start(s.cli, ['hub']);
  await p.up();
  const dir = folder();
  await p.serving(p.start(s.cli, [dir]));
  // the new server comes late, so that another is sure to be there first
  s.edit('stub-cli.mjs', 'const commands = {', "if (process.argv[2] === 'hub' && !process.argv.includes('--check')) await new Promise((r) => setTimeout(r, 4000));\nconst commands = {");
  const restarting = p.restart();
  await until('the port to be free', async () => !readHub(p.file));
  const late = folder();
  const other = p.start(s.cli, [late]);
  const r = await restarting;
  assert.equal(r.restarted, true, JSON.stringify(r));
  assert.equal(r.pid, other.child.pid);
  assert.equal((await old.done).code, 0);
  await until('both folders', async () => titled(await p.page(dir), 'Notes') && titled(await p.page(late), 'Notes'));
});

test('two restart commands at once both succeed', async () => {
  const s = skill();
  const p = await place();
  p.start(s.cli, ['hub']);
  await p.up();
  const both = await Promise.all([p.start(s.cli, ['restart']).done, p.start(s.cli, ['restart']).done]);
  p.hub();
  assert.deepEqual(both.map((x) => x.code), [0, 0], JSON.stringify(both));
  assert.ok(await p.up());
});

test('a newer review-viewer that would turn away another skill\'s folder is refused, naming it', async () => {
  const [a, b] = [skill(), skill()];
  const p = await place();
  p.start(a.cli, ['hub']);
  const before = await p.up();
  const [da, db] = [folder(), folder()];
  await p.serving(p.start(a.cli, [da]));
  await p.serving(p.start(b.cli, [db]));
  b.update('B');
  const r = await p.restart();
  assert.equal(r.status, 409);
  assert.ok(r.error.includes(da) && !r.error.includes(db), r.error);
  assert.equal(p.hub().pid, before.pid);
  a.update('A');
  assert.equal((await p.restart()).restarted, true);
  await until('both on the new code', async () => titled(await p.page(da), 'A') && titled(await p.page(db), 'B'));
});

test('only a program on this machine can ask: not a page, not another name, not a GET', async () => {
  const s = skill();
  const p = await place();
  p.start(s.cli, ['hub']);
  const before = await p.up();
  assert.equal((await p.restart({ headers: { Origin: `http://127.0.0.1:${p.port}` } })).status, 403);
  assert.equal((await p.restart({ headers: { 'X-Forwarded-For': '100.64.0.1' } })).status, 403);
  assert.equal((await p.restart({ method: 'GET' })).status, 405);
  const other = await new Promise((resolve, reject) => {
    http.request({ host: '127.0.0.1', port: p.port, method: 'POST', path: '/hub/restart', headers: { Host: 'pc.example.ts.net' } }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject).end();
  });
  assert.ok([403, 421].includes(other));
  assert.equal(p.hub().pid, before.pid);
});

test('the restart command with no server running starts one', async () => {
  const s = skill();
  const p = await place();
  const cmd = await p.start(s.cli, ['restart']).done;
  assert.equal(cmd.code, 0, cmd.err);
  assert.match(cmd.out, /^STARTED /);
  assert.ok(alive((await p.up()).pid));
});

test('the shared server answers ahead of batch work, however low the priority it was started with', { skip: process.platform !== 'win32' }, async () => {
  const { PRIORITY_ABOVE_NORMAL, PRIORITY_BELOW_NORMAL } = os.constants.priority;
  const s = skill();
  const mine = os.getPriority();
  for (const args of [['hub'], [folder()]]) {
    const p = await place();
    os.setPriority(PRIORITY_BELOW_NORMAL); // a child gets it from this process
    try {
      p.start(s.cli, args);
    } finally {
      os.setPriority(mine);
    }
    const before = await p.up(60000); // it loads its code at the low priority
    assert.equal(os.getPriority(before.pid), PRIORITY_ABOVE_NORMAL, args[0]);
    const r = await p.restart();
    assert.equal(r.status, 200, JSON.stringify(r));
    const next = await until('the new server', async () => { const h = await p.up(); return h.pid !== before.pid && h; });
    assert.equal(os.getPriority(next.pid), PRIORITY_ABOVE_NORMAL, `${args[0]}, restarted`);
  }
});

test('the script to start: another skill\'s only when its review-viewer is newer', () => {
  const [a, b] = [skill(), skill()];
  assert.equal(newestCli(a.cli, [b.cli]).cli, a.cli);
  b.update('B', '0.1000.0');
  assert.deepEqual(newestCli(a.cli, [a.cli, b.cli]), { cli: b.cli, version: '0.1000.0' });
  assert.equal(newestCli(b.cli, [a.cli]).cli, b.cli);
  assert.equal(versionAt(b.cli), '0.1000.0');
  assert.equal(newestCli(a.cli, [path.join(b.dir, 'none.mjs'), null]).cli, a.cli);
});

// The specs the shared server always serves (spec-folders.mjs, review-hub.mjs):
// found in the folders the settings name, taken over by a review someone
// starts and served again when it ends, and what the index page says of them.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { VIEWS, viewOf } from '../src/client/hub/listing.mjs';
import { lastModified } from '../src/globs.mjs';
import { joinHub, readHub, startHub } from '../src/review-hub.mjs';
import { startServer } from '../src/review-server.mjs';
import { specFolders } from '../src/spec-folders.mjs';
import { waitingSince } from '../src/waiting-since.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ADAPTER = path.join(HERE, 'stub-adapter.mjs');
const temps = [];
const hubs = [];
const children = [];
after(async () => {
  for (const c of children) if (c.exitCode === null) c.kill();
  for (const h of hubs) await h.close();
  for (const d of temps) rmSync(d, { recursive: true, force: true, maxRetries: 5 });
});
const temp = () => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-specs-'));
  temps.push(d);
  return d;
};
// a folder of folders, each a copy of the fixture
function specs(...names) {
  const root = temp();
  for (const n of names) add(root, n);
  return root;
}
function add(root, name) {
  const dir = path.join(root, name);
  cpSync(path.join(HERE, 'fixture'), dir, { recursive: true });
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  return dir;
}
async function hub(settings) {
  const lines = [];
  const at = temp();
  const h = await startHub({ start: startServer, file: path.join(at, 'hub.json'), log: (l) => lines.push(l) });
  hubs.push(h);
  await h.serveSpecs({ settings });
  return { h, lines, at, hub: () => readHub(path.join(at, 'hub.json')) };
}
const names = async (h) => (await (await fetch(`${h.url}hub/graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{ reviews { name } }' }) })).json()).data.reviews.map((r) => r.name).sort();
const until = async (fn, what) => {
  for (let i = 0; i < 200; i++) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail(`never happened: ${what}`);
};
const status = async (h, name) => (await fetch(`${h.url}${name}/`)).status;

test('every spec in the settings\u2019 folders is served; dot folders, exceptions and folders with no spec are not', async () => {
  const root = specs('one', 'two', 'left-out', '.hidden');
  mkdirSync(path.join(root, 'no-spec'));
  const { h, lines } = await hub(() => ({ specFolders: [{ in: root, adapter: ADAPTER, except: ['left-out'] }] }));
  assert.deepEqual(await names(h), ['one', 'two']);
  assert.equal(await status(h, 'one'), 200);
  assert.equal(await status(h, 'left-out'), 404);
  assert.deepEqual(lines, []);
});

test('a review someone starts takes the folder over, and the page outlives the review', async () => {
  const root = specs('one', 'two');
  const { h, hub: file } = await hub(() => ({ specFolders: [{ in: root, adapter: ADAPTER }] }));
  const dir = path.join(root, 'one');
  const secret = () => JSON.parse(readFileSync(path.join(dir, 'review', 'server.json'), 'utf8')).secret;
  const before = secret();
  const out = [];
  const url = pathToFileURL(ADAPTER).href;
  const r = await joinHub(file(), { dir, adapterUrl: url, out: (l) => out.push(l), log: () => {} });
  assert.equal(r.status, 'joined', r.reason);
  assert.equal(out[0], `SERVING ${h.url}one/`);
  assert.notEqual(secret(), before, 'served by the review now');
  const during = secret();
  // a second review of the same folder is still refused
  assert.equal((await joinHub(file(), { dir, adapterUrl: url, out: () => {}, log: () => {} })).status, 'refused');
  assert.deepEqual(await names(h), ['one', 'two']);
  r.leave();
  await until(() => existsSync(path.join(dir, 'review', 'server.json')) && secret() !== during, 'the shared server serves it itself again');
  assert.equal(await status(h, 'one'), 200);
});

test('a review of another folder of the same name gets the name, and gives it back', async () => {
  const root = specs('plan');
  const other = path.join(specs('plan'), 'plan');
  const { h, lines, hub: file } = await hub(() => ({ specFolders: [{ in: root, adapter: ADAPTER }] }));
  const at = async () => (await (await fetch(h.url)).text()).includes(JSON.stringify(other).slice(1, -1));
  assert.equal(await at(), false);
  const r = await joinHub(file(), { dir: other, adapterUrl: pathToFileURL(ADAPTER).href, out: () => {}, log: () => {} });
  assert.equal(r.status, 'joined', r.reason);
  assert.equal(await at(), true);
  r.leave();
  await until(async () => (await names(h)).length === 1 && !(await at()), 'the found one is back');
  assert.ok(lines.every((l) => /already served as \/plan\//.test(l)), lines.join('\n'));
});

test('new, renamed and dropped folders follow without a restart, and a broken setting is said', async () => {
  const root = specs('one');
  let settings = { specFolders: [{ in: root, adapter: ADAPTER }] };
  const { h, lines } = await hub(() => settings);
  add(root, 'two');
  await h.serveSpecs({ settings: () => settings });
  assert.deepEqual(await names(h), ['one', 'two']);
  renameSync(path.join(root, 'two'), path.join(root, 'three')); // refused on Windows if the folder were watched
  await h.serveSpecs({ settings: () => settings });
  assert.deepEqual(await names(h), ['one', 'three']);
  rmSync(path.join(root, 'three', 'doc'), { recursive: true });
  await h.serveSpecs({ settings: () => settings });
  assert.deepEqual(await names(h), ['one', 'three'], 'one look without its spec may be an edit half done');
  await h.serveSpecs({ settings: () => settings });
  assert.deepEqual(await names(h), ['one']);
  settings = { specFolders: [{ in: root, adapter: ADAPTER }, { in: 'relative', adapter: ADAPTER }, { in: path.join(root, 'gone'), adapter: ADAPTER }] };
  await h.serveSpecs({ settings: () => settings });
  await h.serveSpecs({ settings: () => settings });
  assert.deepEqual(await names(h), ['one'], 'the good entry still counts');
  assert.equal(lines.filter((l) => /entry 2: "in" should be the full path/.test(l)).length, 1, 'said once');
  assert.equal(lines.filter((l) => /can't be looked through/.test(l)).length, 1);
  settings = {};
  await h.serveSpecs({ settings: () => settings });
  assert.deepEqual(await names(h), []);
});

test('a folder with a server of its own keeps that one\u2019s server.json; with none, the shared server writes it', async () => {
  const root = specs('one', 'fresh');
  rmSync(path.join(root, 'fresh', 'review'), { recursive: true });
  const { default: adapter } = await import('./stub-adapter.mjs');
  const dir = path.join(root, 'one');
  const own = await startServer(dir, { adapter, serverFile: true, out: () => {}, log: () => {}, watchFiles: false });
  // as another process would have written it
  const file = path.join(dir, 'review', 'server.json');
  const info = { ...JSON.parse(readFileSync(file, 'utf8')), pid: process.ppid };
  writeFileSync(file, JSON.stringify(info));
  const settings = () => ({ specFolders: [{ in: root, adapter: ADAPTER }] });
  const { h } = await hub(settings);
  const port = () => JSON.parse(readFileSync(file, 'utf8')).port;
  assert.equal(await status(h, 'one'), 200, 'it is still in the list');
  assert.equal(port(), info.port);
  await own.close();
  await h.serveSpecs({ settings });
  assert.equal(port(), h.port, 'taken on once the other is gone');
  assert.equal(existsSync(path.join(root, 'fresh', 'review')), false, 'no review folder is made');
  mkdirSync(path.join(root, 'fresh', 'review'));
  await h.serveSpecs({ settings });
  assert.ok(existsSync(path.join(root, 'fresh', 'review', 'server.json')));
});

test('a changed setting reaches the folders already served, and a link to a folder counts', async () => {
  const root = specs('one');
  symlinkSync(add(temp(), 'elsewhere'), path.join(root, 'linked'), 'junction');
  let allowHosts = [];
  const settings = () => ({ specFolders: [{ in: root, adapter: ADAPTER }], allowHosts });
  const { h } = await hub(settings);
  assert.deepEqual(await names(h), ['linked', 'one']);
  const { default: http } = await import('node:http');
  const code = () => new Promise((resolve) => http.get({ host: '127.0.0.1', port: h.port, path: '/one/', headers: { Host: 'pc.example.ts.net' } }, (r) => { r.resume(); resolve(r.statusCode); }));
  assert.equal(await code(), 421);
  allowHosts = ['pc.example.ts.net', 'example.com'];
  await h.serveSpecs({ settings });
  assert.equal(await code(), 200, 'the good name counts, the other is left out');
});

test('files made again where they were are read again', async () => {
  const root = specs('one');
  const { h } = await hub(() => ({ specFolders: [{ in: root, adapter: ADAPTER }] }));
  const page = async () => (await fetch(`${h.url}one/`)).text();
  assert.doesNotMatch(await page(), /Made again/);
  rmSync(path.join(root, 'one', 'doc'), { recursive: true });
  mkdirSync(path.join(root, 'one', 'doc'));
  writeFileSync(path.join(root, 'one', 'doc', 'notes.txt'), 'new: Made again\n');
  await until(async () => /Made again/.test(await page()), 'the new text');
});

test('settings that can\u2019t be read leave what is served as it is', async () => {
  const root = specs('one');
  let bad = false;
  const settings = () => { if (bad) throw new Error('settings.json is not JSON'); return { specFolders: [{ in: root, adapter: ADAPTER }] }; };
  const { h, lines } = await hub(settings);
  bad = true;
  await h.serveSpecs({ settings });
  assert.deepEqual(await names(h), ['one']);
  assert.match(lines.join('\n'), /not JSON/);
});

test('the hub command: serves the settings\u2019 specs only when its hub file is beside the settings, and a second one exits', async () => {
  const root = specs('one');
  const config = temp();
  const elsewhere = temp();
  writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ specFolders: [{ in: root, adapter: ADAPTER }] }));
  const run = (hubFile, port) => {
    const child = spawn(process.execPath, [path.join(HERE, 'stub-cli.mjs'), 'hub', '--port', String(port)], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, REVIEW_VIEWER_HUB: hubFile, REVIEW_VIEWER_SETTINGS: path.join(config, 'settings.json') } });
    children.push(child);
    let err = '';
    child.stderr.on('data', (c) => (err += c));
    return { child, err: () => err };
  };
  const port = async () => {
    const { createServer } = await import('node:net');
    const s = createServer();
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const p = s.address().port;
    await new Promise((r) => s.close(r));
    return p;
  };
  const p = await port();
  const a = run(path.join(config, 'hub.json'), p);
  await until(() => existsSync(path.join(config, 'hub.json')), 'the shared server');
  const at = { url: `http://127.0.0.1:${p}/` };
  await until(async () => (await names(at)).length === 1, 'its spec');
  const again = run(path.join(config, 'hub.json'), p);
  assert.equal(await new Promise((r) => again.child.once('exit', r)), 0);
  assert.match(again.err(), /already running/);
  const q = await port();
  run(path.join(elsewhere, 'hub.json'), q);
  await until(() => existsSync(path.join(elsewhere, 'hub.json')), 'the other');
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual(await names({ url: `http://127.0.0.1:${q}/` }), []);
  a.child.stdin.end();
  await new Promise((r) => a.child.once('exit', r));
  assert.equal(existsSync(path.join(root, 'one', 'review', 'server.json')), false);
});

test('specFolders: what can\u2019t be used is left out, and said', () => {
  const ok = { in: path.resolve('/x'), adapter: path.resolve('/a.mjs') };
  assert.deepEqual(specFolders({}), { folders: [], allowHosts: [], problems: [] });
  const r = specFolders({ specFolders: [ok, 3, { ...ok, adapter: 'a.mjs' }, { ...ok, except: 'x' }, { ...ok, wakeCommand: 1 }], allowHosts: 'x' });
  assert.equal(r.folders.length, 1);
  assert.equal(r.problems.length, 5);
  assert.deepEqual(specFolders({ allowHosts: ['a.b.ts.net', 'example.com'] }).allowHosts, ['a.b.ts.net']);
});

test('lastModified: the newest of the files the globs name, at any depth', () => {
  const dir = temp();
  mkdirSync(path.join(dir, 'spec', 'deep'), { recursive: true });
  mkdirSync(path.join(dir, 'review'));
  const put = (rel, s) => { writeFileSync(path.join(dir, rel), ''); utimesSync(path.join(dir, rel), s, s); };
  put('spec/a', 100);
  put('spec/deep/b', 200);
  put('review/server.json', 900);
  put('package.json', 50);
  assert.equal(lastModified(dir, ['spec/**', 'package.json']), 200_000);
  assert.equal(lastModified(dir, ['package.json']), 50_000);
  assert.equal(lastModified(dir, ['nothing/**']), 0);
});

test('waitingSince: from when the count goes up, kept over a restart', () => {
  const file = path.join(temp(), 'waiting.json');
  let t = 'T1';
  const open = () => waitingSince(file, { now: () => t });
  let since = open();
  assert.equal(since('/a', 2, 'M1'), 'M1', 'first seen: when its files changed');
  t = 'T2';
  assert.equal(since('/a', 1, 'M1'), 'M1', 'deciding something changes nothing');
  assert.equal(since('/a', null, 'M1'), 'M1', 'nor does a count that can\u2019t be read');
  assert.equal(since('/a', 3, 'M1'), 'T2', 'more to decide');
  assert.equal(since('/a', 0, 'M1'), null);
  t = 'T3';
  assert.equal(since('/a', 1, 'M1'), 'T3');
  since = open();
  assert.equal(since('/a', 1, 'M4'), 'T3', 'the same after a restart');
  since = open();
  assert.equal(since('/a', 2, 'M4'), 'M4', 'went up while no server ran');
});

test('the views: latest to need review, latest modified, by type, by solution', () => {
  const card = (name, over) => ({ name, title: name, kind: 'Library', left: 0, updated: '2026-01-01 00:00', waitingSince: null, whole: false, partOf: [], ...over });
  const cards = [
    card('plan-a', { kind: 'Plan', whole: true, left: 1, waitingSince: '2026-01-02 00:00' }),
    card('shared', { partOf: ['plan-a', 'plan-b'], updated: '2026-01-09 00:00' }),
    card('own', { kind: 'Service', partOf: ['plan-a'], left: 2, waitingSince: '2026-01-05 00:00' }),
    card('loose', { kind: null }),
  ];
  const shown = (key) => viewOf(key).list(cards).map((g) => [g.title, ...(g.whole ? [`(${g.whole.name})`] : []), ...g.cards.map((c) => c.name)]);
  assert.deepEqual(shown('review'), [['Needs your review', 'own', 'plan-a'], ['Nothing left to decide', 'shared', 'loose']]);
  assert.deepEqual(shown('modified'), [[undefined, 'shared', 'loose', 'own', 'plan-a']]);
  assert.deepEqual(shown('type'), [['Library', 'shared'], ['Plan', 'plan-a'], ['Service', 'own'], ['Can\u2019t be read', 'loose']]);
  assert.deepEqual(shown('solution'), [['plan-a', '(plan-a)', 'own', 'shared'], ['plan-b', 'shared'], ['In no solution', 'loose']]);
  assert.equal(viewOf('nonsense'), VIEWS[0]);
});

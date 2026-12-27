// Restarting the shared review server on the code that is on disk now, from
// one request: POST /hub/restart, or the `restart` command that sends it.
//
// The running server does it itself, so that whoever asks needs to know
// nothing about how it was started, and it stays until the new one answers:
//
//   1. It picks the script to start: its own, or that of a skill it serves
//      whose installed review-viewer is newer.
//   2. It has that script check itself (`hub --check`), in a process of its
//      own, on the folders it serves. Code that fails is never switched to.
//   3. It waits until no question is being answered, and no session is being
//      told that a review is finished.
//   4. It lets go of the port, starts the new server, and waits until that
//      one answers. If it doesn't, the old one takes the port back.
//   5. It closes. The folders registered with it join the new one.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { killTree } from './review-wake.mjs';
import { HUB_ENV, alive, compatible, installedVersion, readHub, startHub } from './review-hub.mjs';

export const RESTART_PATH = '/hub/restart';
const CHECK_MS = 60 * 1000;
const IDLE_MS = 3 * 60 * 1000; // under the five minutes fetch waits for an answer to begin
const START_MS = 30 * 1000;
const LOG_MAX = 1024 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The review-viewer version the script `cli` would run: the copy installed
// nearest to it, or this one when it has none (a script inside this package).
export function versionAt(cli) {
  for (let d = path.dirname(path.resolve(cli)); ; d = path.dirname(d)) {
    const file = path.join(d, 'node_modules', 'review-viewer', 'package.json');
    if (existsSync(file)) {
      try {
        return JSON.parse(readFileSync(file, 'utf8')).version ?? null;
      } catch {
        return null; // half installed
      }
    }
    if (path.dirname(d) === d) return installedVersion();
  }
}

const newer = (a, b) => {
  const [x, y] = [a, b].map((v) => String(v ?? '0').split(/[.-]/).map((n) => Number(n) || 0));
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

// The script to start the new server with: `own`, unless another has a newer review-viewer.
export function newestCli(own, others = []) {
  let best = { cli: own, version: versionAt(own) };
  for (const cli of new Set(others)) {
    if (!cli || !existsSync(cli)) continue;
    const version = versionAt(cli);
    if (newer(version, best.version)) best = { cli, version };
  }
  return best;
}

// Started by a process that ends at once, so that it is nobody's child: on
// Windows, stopping a command stops everything under it, and the server may be
// started by a folder's command. Inline, since the files may be being replaced.
const LAUNCH = `const { spawn } = require('node:child_process');
const [cli, port, log] = process.argv.slice(1);
const fd = require('node:fs').openSync(log, 'a');
const child = spawn(process.execPath, [cli, 'hub', '--port', port], { detached: true, windowsHide: true, stdio: ['ignore', fd, fd] });
child.once('error', (e) => { console.error(e.message); process.exit(1); });
child.once('spawn', () => { require('node:fs').writeSync(1, String(child.pid)); process.exit(0); });`;

// Starts `cli hub` as a process of its own, which outlives this one, and waits
// until it answers. What it says goes to hub.log beside the hub file. When
// another shared server was quicker, that one is as good. Resolves to
// { pid } of the one that answers, or { problem, pid } when none does.
export async function launchHub({ cli, port, file, env = process.env, ms = START_MS }) {
  mkdirSync(path.dirname(file), { recursive: true });
  const log = path.join(path.dirname(file), 'hub.log');
  if (existsSync(log) && statSync(log).size > LOG_MAX) rmSync(log, { force: true });
  // not in the script's folder: on Windows a folder a process sits in can't be replaced
  const r = await new Promise((resolve) => {
    const child = spawn(process.execPath, ['-e', LAUNCH, cli, String(port), log], { cwd: os.homedir(), env: { ...env, [HUB_ENV]: file }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (c) => { out += c; });
    child.stderr.on('data', (c) => { err += c; });
    child.once('error', (e) => resolve({ err: e.message }));
    child.once('exit', () => setImmediate(() => resolve({ pid: Number(out) || null, err })));
  });
  if (!r.pid) return { pid: null, problem: `it couldn't be started: ${r.err.trim()}` };
  let ended = 0;
  for (const until = Date.now() + ms; Date.now() < until; await sleep(100)) {
    const hub = readHub(file);
    if (hub && hub.pid !== process.pid && alive(hub.pid) && (hub.pid === r.pid || !alive(r.pid))) {
      if (await fetch(`http://127.0.0.1:${hub.port}/`, { signal: AbortSignal.timeout(5000) }).then((x) => x.body?.cancel().then(() => x.ok) ?? x.ok, () => false)) return { pid: hub.pid, port: hub.port };
    } else if (!alive(r.pid) && ++ended > 20) break; // another may be about to answer
  }
  return { pid: r.pid, problem: `${alive(r.pid) ? `it didn't answer within ${Math.round(ms / 1000)} seconds` : 'it ended'} (see ${log})` };
}

// Runs `cli hub --check` on `folders` ([{ dir, adapterUrl }]). Resolves to
// { problem } when the code can't be used, else { unreadable: [{ dir, why }] }.
export function checkCode({ cli, folders, env = process.env, ms = CHECK_MS }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cli, 'hub', '--check'], { cwd: os.homedir(), env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    let out = '';
    let err = '';
    let late = false;
    child.stdout.on('data', (c) => { out += c; });
    child.stderr.on('data', (c) => { err = (err + c).slice(-4000); });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(folders));
    const timer = setTimeout(() => { late = true; killTree(child); }, ms);
    child.on('error', (e) => { err ||= e.message; });
    child.on('close', (code) => {
      clearTimeout(timer);
      const line = out.split(/\r?\n/).find((l) => l.startsWith('CHECKED '));
      if (code === 0 && line) return resolve(JSON.parse(line.slice('CHECKED '.length)));
      resolve({ problem: late ? `its check took longer than ${Math.round(ms / 1000)} seconds` : err.trim() || `its check exited with code ${code}` });
    });
  });
}

// `hub --check`: whether this code can serve. Starts a shared server of its
// own on a free port, with a page of its own on it, asks for both, then loads
// and draws each of `folders`, writing nothing in them. Throws when the code
// is at fault. A folder its adapter says can't be read isn't the code failing:
// those are returned, for whoever asked to know.
export async function selfCheck(folders, { startServer, docAdapter }) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-check-'));
  const quiet = () => {};
  let hub = null;
  let page = null;
  try {
    hub = await startHub({ start: startServer, port: 0, file: path.join(tmp, 'hub.json'), log: quiet });
    const dir = path.join(tmp, 'page');
    mkdirSync(dir);
    const adapter = docAdapter({
      name: 'check', folderLabel: 'folder', url: import.meta.url, cli: fileURLToPath(import.meta.url),
      files: { watch: [], state: () => false, snapshot: () => [], drafts: () => [] },
      load: () => ({ model: {}, lines: [] }),
      doc: () => ({ title: 'Check', sections: [{ key: 'all', title: 'Everything', blocks: [{ block: 'prose', text: 'Drawn.' }] }] }),
    });
    page = await startServer(dir, { adapter, host: hub.api, out: quiet, log: quiet, watchFiles: false });
    for (const url of [hub.url, page.url]) {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${new URL(url).pathname} answered ${r.status}: ${(await r.text()).slice(0, 500)}`);
      await r.body?.cancel();
    }
    const api = await fetch(new URL('graphql', page.url), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{ review { build version } }' }) }).then((r) => r.json());
    if (!api.data?.review?.build) throw new Error(`the page's API failed: ${JSON.stringify(api.errors ?? api).slice(0, 500)}`);
  } finally {
    await page?.close();
    await hub?.close();
    rmSync(tmp, { recursive: true, force: true });
  }
  const unreadable = [];
  for (const { dir, adapterUrl } of folders) {
    const mod = await import(adapterUrl);
    const adapter = mod.default ?? mod.adapter;
    if (!adapter) throw new Error(`${adapterUrl} has no default export`);
    if (!existsSync(dir)) continue;
    try {
      adapter.render(adapter.load(dir).model);
    } catch (e) {
      if (!adapter.isLoadError(e)) throw new Error(`${dir} can't be drawn: ${e?.stack ?? e}`, { cause: e });
      unreadable.push({ dir, why: String(e.message).split('\n')[0] });
    }
  }
  return { unreadable };
}

// What a shared server does with a restart request: startHub's `onRestart`.
// `hub()` is the running server (startHub's result), `cli` the script this
// process was started with, and `leave()` closes this one once the new one
// answers. Resolves to { status, body } for whoever asked; `after`, when
// there, is what to do once they have been answered.
export function createRestarter({ hub, cli, file, leave, log, checkMs, idleMs = IDLE_MS, startMs }) {
  let busy = false;
  return async () => {
    if (busy) return { status: 409, body: { restarted: false, busy: true, error: 'the shared review server is restarting already' } };
    busy = true;
    let going = false;
    const kept = (status, error) => {
      log(`Not restarted: ${error}`);
      return { status, body: { restarted: false, version: hub().version, error } };
    };
    try {
      const h = hub();
      const next = newestCli(cli, h.clis());
      // a folder's command brings its skill's version, and would be turned away: its page would leave this address
      const behind = h.registered().filter((f) => f.cli && !compatible(versionAt(f.cli), next.version));
      if (behind.length) return kept(409, `${next.cli} has review-viewer ${next.version}, which can't serve ${behind.map((f) => `${f.dir} (${f.cli} has ${versionAt(f.cli)})`).join(', ')}. Give that skill the same review-viewer, then ask again`);
      const checked = await checkCode({ cli: next.cli, folders: h.drawn(), ...(checkMs ? { ms: checkMs } : {}) });
      if (checked.problem) return kept(500, `the new code doesn't work, so the old one keeps running: ${checked.problem}`);
      for (const until = Date.now() + idleMs; h.answering().length; await sleep(200)) {
        if (Date.now() > until) return kept(503, `a question is still being answered (${h.answering().join(', ')}). Ask again in a few minutes`);
      }
      h.pause();
      const started = await launchHub({ cli: next.cli, port: h.port, file, ...(startMs ? { ms: startMs } : {}) });
      if (started.problem) {
        if (alive(started.pid)) killTree(started.pid);
        await h.resume();
        return kept(500, `the new server didn't start, so the old one keeps running: ${started.problem}`);
      }
      going = true;
      log(`Restarted: the shared review server is now process ${started.pid}, on review-viewer ${next.version}.`);
      return { status: 200, body: { restarted: true, from: h.version, version: next.version, url: h.url, pid: started.pid, unreadable: checked.unreadable }, after: leave };
    } catch (e) {
      try {
        await hub().resume();
      } catch (x) {
        // out of reach, it would only keep its folders from being served: let them find or start another
        going = true;
        return { ...kept(500, `the port couldn't be taken back (${x.message}), so this server ends and its folders look for another. First: ${e?.message ?? e}`), after: leave };
      }
      return kept(500, e?.stack ?? String(e));
    } finally {
      if (!going) busy = false;
    }
  };
}

// The `restart` command: asks the shared server on `port` to restart, or
// starts one when none is running. Returns the exit code.
export async function restartCommand({ port, cli, file, out = (l) => console.log(l), err = (l) => console.error(l), tries = 60 }) {
  let refused = 0;
  for (let i = 0; ; i++) {
    let r;
    const running = readHub(file);
    if (running && alive(running.pid) && refused < 3) port = running.port; // wherever it was started
    try {
      r = await fetch(`http://127.0.0.1:${port}${RESTART_PATH}`, { method: 'POST' });
    } catch (e) {
      if (e.cause?.code !== 'ECONNREFUSED') {
        err(`The shared review server on port ${port} didn't answer: ${e.cause?.message ?? e.message}`);
        return 1;
      }
      if (++refused <= 5) { // between two servers, or starting
        await sleep(1000);
        continue;
      }
      err(`No shared review server was running on port ${port}: starting one.`);
      const started = await launchHub({ cli, port, file });
      if (started.problem) {
        err(`It didn't start: ${started.problem}`);
        return 1;
      }
      out(`STARTED ${JSON.stringify({ version: versionAt(cli), url: `http://127.0.0.1:${started.port}/`, pid: started.pid })}`);
      return 0;
    }
    const body = await r.json().catch(() => ({}));
    if (body.busy && i < tries) { // someone else's restart, which may have begun before this change was on disk
      await sleep(1000);
      continue;
    }
    if (body.restarted) {
      out(`RESTARTED ${JSON.stringify({ from: body.from, version: body.version, url: body.url, pid: body.pid })}`);
      for (const u of body.unreadable ?? []) err(`The new code can't read ${u.dir}, which the old one could: ${u.why}`);
      if (newer(versionAt(cli), body.version)) err(`It runs review-viewer ${body.version}, and this skill has ${versionAt(cli)}: the server serves no folder of this skill yet, so it doesn't know its script. Stop its process, then run this again.`);
      return 0;
    }
    if (r.status === 404) err(`The server on port ${port} is from before it could restart itself (review-viewer 0.40.0). Stop its process, then run the hub command.`);
    else err(`NOT RESTARTED: ${body.error ?? `HTTP ${r.status}`}`);
    return 1;
  }
}

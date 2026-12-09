// One review server for many folders.
//
// The first `review-server.mjs <folder>` to start becomes the shared server:
// it listens on one port, serves its own folder there, and writes a hub file
// (hub.json beside the reviewer settings, or REVIEW_VIEWER_HUB) saying where
// it is. Each later one registers its folder with it instead of listening on
// a port of its own, and stays running for as long as the folder should be
// served: the registration is a request held open, and the folder goes when
// it closes. Every folder keeps its own token, review/server.json, questions
// and wake command; a request reaches a folder by its token, so the page,
// `watch` and `reply` work as they do on a server of the folder's own.
//
// A folder falls back to a server of its own when the shared one can't serve
// it as it is: another review-viewer version (another major, or another
// minor before 1.0), another ATTENTION_RATER_DIR, or a skill whose code has
// changed since the shared server loaded it. When the shared server stops,
// the folders registered with it take over: one becomes the shared server,
// on the same port if it can, and the others register with it.
//
// The shared server's own page (its URL with the hub token) lists every
// folder it serves, with a link to each.

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { modulesHash } from './build-id.mjs';
import { settingsFile } from './reviewer.mjs';
import { esc } from './util.mjs';

export const HUB_ENV = 'REVIEW_VIEWER_HUB';
export const hubFile = (env = process.env) => env[HUB_ENV] || path.join(path.dirname(settingsFile(env)), 'hub.json');
// this copy's version; null when its package.json can't be read (a copy of
// the modules alone), which no folder is compatible with
export const VERSION = (() => {
  try {
    return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  } catch {
    return null;
  }
})();

const TOKEN_HEADER = 'x-review-token';
const MAX_REGISTRATION = 1024 * 1024; // the registrant's environment rides along
const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

// Whether a folder whose skill has review-viewer `a` can be served by `b`:
// the same major version, or before 1.0 the same minor.
export function compatible(a, b) {
  const [am, an] = String(a).split('.').map(Number);
  const [bm, bn] = String(b).split('.').map(Number);
  if (![am, an, bm, bn].every(Number.isInteger)) return false;
  return am === bm && (am !== 0 || an === bn);
}

export const alive = (pid) => {
  if (!Number.isInteger(pid)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

// The hub file as written, or null when there is none or it can't be read.
export function readHub(file = hubFile()) {
  try {
    const h = JSON.parse(readFileSync(file, 'utf8'));
    return Number.isInteger(h?.port) && typeof h.token === 'string' ? h : null;
  } catch {
    return null;
  }
}

// Another shared server already holds the hub file.
export class HubTakenError extends Error {}

const same = (a, b) => {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

// Starts the shared server. `start` is review-server.mjs's startServer (passed
// in, so neither module imports the other). Resolves once listening and the
// hub file is written, with { port, url, token, api, close }; `api` is what
// startServer takes as `host`. Rejects with EADDRINUSE, or HubTakenError when
// a live shared server wrote the hub file first.
export async function startHub({ start, port = 0, file = hubFile(), log = (l) => process.stderr.write(`${l}\n`), importAdapter = (url) => import(url) } = {}) {
  const token = randomBytes(24).toString('base64url');
  const folders = new Map(); // folder token -> { serve, info }
  const extra = new Set();
  const adapters = new Map(); // adapter url -> { adapter, hash }
  const leases = new Set(); // open registrations
  let actual = 0;
  let hosts = [];

  const hostAllowed = (h) => {
    if (typeof h !== 'string') return false;
    if (hosts.includes(h)) return true;
    const m = /^([^:]+)(?::(\d{1,5}))?$/.exec(h);
    return Boolean(m && extra.has(m[1].toLowerCase()));
  };
  const originAllowed = (o) => hosts.some((h) => o === `http://${h}`) || [...extra].some((h) => o === `https://${h}`);
  const api = {
    get port() {
      return actual;
    },
    hostAllowed,
    originAllowed,
    mount(t, serve, info = {}) {
      for (const other of folders.keys()) if (same(other, t)) throw new Error(`Another folder on the shared server has the same token`);
      for (const h of info.allowHosts ?? []) extra.add(h);
      folders.set(t, { serve, info });
    },
    unmount(t) {
      folders.delete(t);
    },
  };
  const folderOf = (given) => {
    for (const [t, f] of folders) if (same(given, t)) return f;
    return null;
  };

  const json = (res, status, body) => {
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };

  const readBody = (req) =>
    new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_REGISTRATION) {
          reject(Object.assign(new Error('The registration is too large'), { status: 413 }));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });

  // A folder registering: { dir, adapterUrl, version, env, options }. Answers
  // 409 { error, fallback: true } when this server can't serve it as it is,
  // or else a stream of JSON lines ({ out } | { log } | { error }) for as long
  // as the request stays open.
  async function register(req, res) {
    let data;
    try {
      data = JSON.parse(await readBody(req));
    } catch (e) {
      return json(res, e.status ?? 400, { error: e.status ? e.message : 'The body is not JSON' });
    }
    const { dir, adapterUrl, version, env = {}, options = {} } = data ?? {};
    if (typeof dir !== 'string' || !path.isAbsolute(dir) || typeof adapterUrl !== 'string' || !adapterUrl.startsWith('file:')) return json(res, 400, { error: 'A registration needs an absolute dir and a file: adapterUrl' });
    if (!compatible(version, VERSION)) return json(res, 409, { fallback: true, error: `the shared review server runs review-viewer ${VERSION}, and this skill has ${version}` });
    if ((env.ATTENTION_RATER_DIR || '') !== (process.env.ATTENTION_RATER_DIR || '')) return json(res, 409, { fallback: true, error: 'the shared review server was started with another ATTENTION_RATER_DIR' });
    const resolved = path.resolve(dir);
    for (const f of folders.values()) if (f.info.dir && path.relative(f.info.dir, resolved) === '') return json(res, 409, { error: `${dir} is already being reviewed on the shared review server` });
    let entry = adapters.get(adapterUrl);
    const hashNow = modulesHash([new URL('.', adapterUrl)]);
    if (entry && entry.hash !== hashNow) return json(res, 409, { fallback: true, error: "this skill's code has changed since the shared review server loaded it (stop the shared server to pick the change up)" });
    if (!entry) {
      try {
        const mod = await importAdapter(adapterUrl);
        entry = { adapter: mod.default ?? mod.adapter, hash: hashNow };
      } catch (e) {
        return json(res, 409, { fallback: true, error: `the shared review server could not load this skill's adapter: ${e.message}` });
      }
      if (!entry.adapter) return json(res, 409, { fallback: true, error: `${adapterUrl} has no default export` });
      adapters.set(adapterUrl, entry);
    }
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'application/x-ndjson; charset=utf-8' });
    const send = (o) => {
      if (!res.writableEnded) res.write(`${JSON.stringify(o)}\n`);
    };
    leases.add(res);
    let folder = null;
    let gone = false;
    res.on('close', () => {
      gone = true;
      leases.delete(res);
      folder?.close();
    });
    try {
      folder = await start(resolved, {
        adapter: entry.adapter,
        host: api,
        allowHosts: options.allowHosts ?? [],
        wakeCommand: options.wakeCommand ?? null,
        wakeEnv: env,
        ...(options.wakeTimeoutMs ? { wakeTimeoutMs: options.wakeTimeoutMs } : {}),
        token: options.token,
        newToken: options.newToken === true,
        serverFile: true,
        reviewersRoot: options.reviewersRoot ?? null,
        reviewer: options.reviewer ?? null,
        reviewerEnv: env,
        out: (l) => send({ out: l }),
        log: (l) => send({ log: l }),
      });
      if (gone) folder.close();
    } catch (e) {
      send({ error: e.message, start: e.constructor?.name === 'StartError' || e.constructor?.name === 'FileError' });
      leases.delete(res);
      res.end();
    }
  }

  const page = () => {
    const rows = [...folders.entries()].map(([t, f]) => {
      let title = path.basename(f.info.dir ?? '');
      let open = 0;
      try {
        title = f.info.title?.() ?? title;
        open = f.info.open?.() ?? 0;
      } catch {}
      return `<li><a href="/?token=${encodeURIComponent(t)}">${esc(title)}</a> <span class="dir">${esc(f.info.dir ?? '')}</span>${open ? ` <span class="open">${open} open question${open === 1 ? '' : 's'}</span>` : ''}</li>`;
    });
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="refresh" content="15">
<title>Reviews</title>
<style>:root{color-scheme:light dark;--bg:#faf9fc;--fg:#1e1c24;--muted:#6b6478;--accent:#5b3fb5}@media (prefers-color-scheme:dark){:root{--bg:#16141a;--fg:#e6e3ec;--muted:#9a93a8;--accent:#b7a3f0}}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}main{max-width:50rem;margin:2rem auto;padding:0 1rem}a{color:var(--accent)}li{margin:.5rem 0}.dir{color:var(--muted);font-size:.85em;display:block}.open{font-weight:600}</style>
</head><body><main><h1>Reviews</h1>${rows.length ? `<ul>${rows.join('')}</ul>` : '<p>No folder is being reviewed.</p>'}</main></body></html>`;
  };

  const server = http.createServer((req, res) => {
    const fail = (status, message) => json(res, status, { error: message });
    if (!hostAllowed(req.headers.host)) return fail(421, 'Unknown host');
    const raw = req.url ?? '';
    const q = raw.indexOf('?');
    const pathname = q < 0 ? raw : raw.slice(0, q);
    const query = new URLSearchParams(q < 0 ? '' : raw.slice(q + 1));
    const given = pathname === '/' && req.method === 'GET' && query.has('token') ? query.get('token') : req.headers[TOKEN_HEADER];
    const folder = folderOf(given);
    if (folder) return folder.serve(req, res);
    if (!same(given, token)) return fail(403, 'Missing or wrong token');
    if (req.method === 'GET' && pathname === '/') {
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(page());
    }
    if (req.method === 'POST' && pathname === '/hub/register') {
      return register(req, res).catch((e) => {
        log(`Registration failed: ${e.stack ?? e}`);
        if (!res.headersSent) fail(500, 'Internal error');
        else res.end();
      });
    }
    return fail(404, 'Not found');
  });
  server.headersTimeout = 10000;

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  actual = server.address().port;
  hosts = [`127.0.0.1:${actual}`, `localhost:${actual}`];
  const url = `http://127.0.0.1:${actual}/?token=${token}`;
  const info = { port: actual, token, pid: process.pid, version: VERSION, url, started: new Date().toISOString() };

  // the hub file is written once: a live shared server that got there first keeps it
  const closeServer = () =>
    new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  mkdirSync(path.dirname(file), { recursive: true });
  try {
    writeFileSync(file, `${JSON.stringify(info, null, 2)}\n`, { flag: 'wx' });
  } catch (e) {
    if (e.code !== 'EEXIST') {
      await closeServer();
      throw e;
    }
    const there = readHub(file);
    if (there && alive(there.pid) && there.pid !== process.pid) {
      await closeServer();
      throw new HubTakenError(`A shared review server is already running on port ${there.port}`);
    }
    writeFileSync(file, `${JSON.stringify(info, null, 2)}\n`);
  }

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    const there = readHub(file);
    if (there && there.token === token) {
      try {
        unlinkSync(file);
      } catch {}
    }
    for (const res of leases) res.end(); // registrants take over
    leases.clear();
    await closeServer();
  };
  return { port: actual, url, token, api, close, folders: () => folders.size };
}

// Registers `dir` with the shared server in `hub` ({ port, token }). Resolves
// with { status: 'joined', done, leave } once the server has taken it (done
// resolves with true when the shared server went away, false after leave()),
// { status: 'fallback', reason }, { status: 'refused', reason }, or
// { status: 'unreachable', reason }. `out` and `log` get the folder's lines.
export function joinHub(hub, { dir, adapterUrl, version = VERSION, env = process.env, options = {}, out = (l) => process.stdout.write(`${l}\n`), log = (l) => process.stderr.write(`${l}\n`) }) {
  const body = JSON.stringify({ dir: path.resolve(dir), adapterUrl, version, env, options });
  return new Promise((resolve) => {
    let settled = false;
    const settle = (v) => {
      if (!settled) {
        settled = true;
        resolve(v);
      }
    };
    let leaving = false;
    const req = http.request({ host: '127.0.0.1', port: hub.port, method: 'POST', path: '/hub/register', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), [TOKEN_HEADER]: hub.token } }, (res) => {
      res.setEncoding('utf8');
      if (res.statusCode !== 200) {
        let text = '';
        res.on('data', (c) => (text += c));
        res.on('end', () => {
          let r = {};
          try {
            r = JSON.parse(text);
          } catch {}
          const reason = r.error ?? `HTTP ${res.statusCode}`;
          settle(res.statusCode === 409 && r.fallback ? { status: 'fallback', reason } : res.statusCode === 403 ? { status: 'unreachable', reason } : { status: 'refused', reason });
        });
        return;
      }
      let doneResolve;
      const done = new Promise((r) => (doneResolve = r));
      let buf = '';
      let serving = false;
      res.on('data', (c) => {
        buf += c;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          let o;
          try {
            o = JSON.parse(line);
          } catch {
            continue;
          }
          if (o.error !== undefined) return settle({ status: 'refused', reason: o.error });
          if (o.out !== undefined) {
            out(o.out);
            if (!serving && o.out.startsWith('SERVING ')) {
              serving = true;
              settle({ status: 'joined', done, leave: () => { leaving = true; req.destroy(); } });
            }
          }
          if (o.log !== undefined) log(o.log);
        }
      });
      res.on('close', () => {
        if (!serving) settle({ status: 'unreachable', reason: 'the shared review server closed the registration' });
        doneResolve(!leaving);
      });
    });
    req.on('error', (e) => settle({ status: 'unreachable', reason: e.message }));
    req.end(body);
  });
}

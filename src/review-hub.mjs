// One review server for many folders.
//
// The first `review-server.mjs <folder>` to start becomes the shared server:
// it listens on one port, serves its own folder there, and writes a hub file
// (hub.json beside the reviewer settings, or REVIEW_VIEWER_HUB) saying where
// it is. Each later one registers its folder with it instead of listening on
// a port of its own, and stays running for as long as the folder should be
// served: the registration is a request held open, and the folder goes when
// it closes. Every folder keeps its own review/server.json (with its own
// secret for the agent-side routes), questions and wake command; a request
// reaches a folder by its path, /<name>/, so the page, `watch` and `reply`
// work as they do on a server of the folder's own. Two folders can't have
// the same name: the second is refused, and needs --name.
//
// A folder falls back to a server of its own when the shared one can't serve
// it as it is: another review-viewer version (another major, or another
// minor before 1.0), another ATTENTION_RATER_DIR, or a skill whose code has
// changed since the shared server loaded it. After an update, a restart
// (hub-restart.mjs) puts the shared server on the new code. When it stops,
// the folders registered with it take over: one becomes the shared server,
// on the same port if it can, and the others register with it.
//
// Besides the folders registered with it, the shared server serves every spec
// it finds in the folders the settings file names (spec-folders.mjs), for as
// long as it runs. A review someone starts always wins: registering a folder
// that is served that way takes it over, name included, with the options the
// command gave, and when the review's process ends the folder is served the
// other way again.
//
// The shared server's own page, at /, lists every folder it serves, with a
// link to each, and keeps the list up to date in the browser from the hub's
// GraphQL API at /hub/graphql (src/hub-graphql.mjs, src/client/hub). Registering needs the secret in the hub file. A link from
// before pages were reached by path (/?token=<a folder's old token>) is sent
// on to that folder's path.

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { readdirSync, statSync } from 'node:fs';
import { modulesHash } from './build-id.mjs';
import { readSettings, settingsFile } from './reviewer.mjs';
import { specFolders, specsIn } from './spec-folders.mjs';
import { waitingSince } from './waiting-since.mjs';
import { SECRET_HEADER, SERVER_FILE } from './review-watch.mjs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { ReviewList } from './build/hub-page.mjs';
import { HUB_GRAPHQL_PATH, createHubGraphql } from './hub-graphql.mjs';

// the index page's browser bundle (src/build/hub.js), read once, as the server
// starts: an update replaces the installed files under a running server
let bundleText = null;
export const hubBundle = () => bundleText ??= readFileSync(new URL('./build/hub.js', import.meta.url), 'utf8');
// JSON inside a <script> element: nothing in it may close the element
const scriptJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => (c === '\u2028' ? '\\u2028' : '\\u2029'));
// how long after a folder's change the list goes out, so that a burst of changes sends it once
const CHANGE_DELAY_MS = 250;
// how often the settings' folders are looked through for specs
const SPECS_EVERY_MS = 10000;
// how often the files of a spec served that way are looked at; a review's own are watched
const SPEC_POLL_MS = 3000;

// a time as the list shows it: this machine's local time, which also sorts as text
const shortTime = (t = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
};

// When a folder's files last changed, for one that doesn't say itself
// (info.modified): the newest of its own files and those one level down.
function updatedAt(dir) {
  if (!dir) return '';
  let newest = 0;
  const look = (d, deeper) => {
    let names = [];
    try { names = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of names) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (deeper) look(p, false); continue; }
      try { newest = Math.max(newest, statSync(p).mtimeMs); } catch {}
    }
  };
  look(dir, true);
  if (!newest) return '';
  return shortTime(new Date(newest));
}

export const HUB_ENV = 'REVIEW_VIEWER_HUB';
export const hubFile = (env = process.env) => env[HUB_ENV] || path.join(path.dirname(settingsFile(env)), 'hub.json');
// this copy's version, as it is on disk now; null when its package.json can't
// be read (a copy of the modules alone), which no folder is compatible with
export const installedVersion = () => {
  try {
    return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  } catch {
    return null;
  }
};
// ...and as it was when this process loaded it
export const VERSION = installedVersion();

const MAX_REGISTRATION = 1024 * 1024; // the registrant's environment rides along
const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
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
    return Number.isInteger(h?.port) && typeof h.secret === 'string' ? h : null;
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
// hub file is written, with { port, url, secret, api, close }; `api` is what
// startServer takes as `host`. Rejects with EADDRINUSE, or HubTakenError when
// a live shared server wrote the hub file first. `onRestart()` answers a
// restart request (hub-restart.mjs).
export async function startHub({ start, onRestart = null, port = 0, file = hubFile(), log = (l) => process.stderr.write(`${l}\n`), importAdapter = (url) => import(url) } = {}) {
  hubBundle();
  const secret = randomBytes(24).toString('base64url');
  const folders = new Map(); // folder name -> { serve, info }
  let extra = new Set(); // the allowed Tailscale names of the folders served now
  const adapters = new Map(); // adapter url -> { adapter, hash }
  const found = new Map(); // folder name -> { dir, close, announce, how, missed }: the specs served because the settings name their folder
  let closed = false;
  const since = waitingSince(path.join(path.dirname(file), 'waiting.json'), { now: shortTime, log });
  // one folder starts at a time, so that two can't both take a name or a folder
  let turn = Promise.resolve();
  const inTurn = (fn) => {
    const r = turn.then(fn);
    turn = r.catch(() => {});
    return r;
  };
  const sameDir = (a, b) => Boolean(a && b) && path.relative(a, b) === '';
  const servedAt = (dir) => [...folders].find(([, f]) => sameDir(f.info.dir, dir))?.[0] ?? null;
  const letGo = (name) => {
    const f = found.get(name);
    found.delete(name);
    f?.close(); // takes it off at once; only its loose ends finish later
  };
  const leases = new Set(); // open registrations
  let actual = 0;
  let hosts = [];
  // who hears that the list changed: the index pages' subscriptions
  const listeners = new Set();
  let changeTimer = null;
  const changed = () => {
    if (changeTimer) return;
    changeTimer = setTimeout(() => {
      changeTimer = null;
      for (const f of listeners) f();
    }, CHANGE_DELAY_MS);
    changeTimer.unref?.();
  };

  const hostAllowed = (h) => {
    if (typeof h !== 'string') return false;
    if (hosts.includes(h)) return true;
    const m = /^([^:]+)(?::(\d{1,5}))?$/.exec(h);
    return Boolean(m && extra.has(m[1].toLowerCase()));
  };
  // this machine's origins, the https one of each allowed Tailscale name, and
  // that name's on the port the request came in by (tailscale serve --https=<port>)
  const originAllowed = (o, host) => hosts.some((h) => o === `http://${h}`) || [...extra].some((h) => o === `https://${h}`) || (typeof host === 'string' && hostAllowed(host) && !hosts.includes(host) && o === `https://${host.toLowerCase()}`);
  const api = {
    get port() {
      return actual;
    },
    hostAllowed,
    originAllowed,
    // the folder served as /<name>/ now, or null
    taken(name) {
      const f = folders.get(name);
      return f ? f.info.dir ?? name : null;
    },
    mount(name, serve, info = {}) {
      if (folders.has(name)) throw new Error(`Another folder on the shared review server is served as /${name}/`);
      for (const h of info.allowHosts ?? []) extra.add(h);
      folders.set(name, { serve, info });
      changed();
    },
    unmount(name) {
      folders.delete(name);
      extra = new Set([...folders.values()].flatMap((f) => f.info.allowHosts ?? []));
      changed();
    },
    // a folder's review changed: the index pages get the list again
    changed,
  };

  const json = (res, status, body) => {
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };

  const readBody = (req, max = MAX_REGISTRATION) =>
    new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size > max) {
          reject(Object.assign(new Error(max === MAX_REGISTRATION ? 'The registration is too large' : 'The request is too large'), { status: 413 }));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });

  // The skill's adapter, loaded once; { stale: true } when its code has changed since.
  async function adapterAt(adapterUrl) {
    const hash = modulesHash([new URL('.', adapterUrl)]);
    const loaded = adapters.get(adapterUrl);
    if (loaded) return { ...loaded, stale: loaded.hash !== hash };
    const mod = await importAdapter(adapterUrl);
    const adapter = mod.default ?? mod.adapter;
    if (!adapter) throw new Error(`${adapterUrl} has no default export`);
    adapters.set(adapterUrl, { adapter, hash });
    return { adapter, hash, stale: false };
  }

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
    const already = servedAt(resolved);
    if (already && !found.has(already)) return json(res, 409, { error: `${dir} is already being reviewed on the shared review server` });
    let entry;
    try {
      entry = await adapterAt(adapterUrl);
    } catch (e) {
      return json(res, 409, { fallback: true, error: `the shared review server could not load this skill's adapter: ${e.message}` });
    }
    if (entry.stale) return json(res, 409, { fallback: true, error: "this skill's code has changed since the shared review server loaded it (run the restart command, then this one again)" });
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
      look(); // a spec the settings name is served again, without the review's options
    });
    // a spec served because the settings name its folder makes way, for the folder and for the name
    const host = Object.create(api, { taken: { value: (name) => { letGo(name); return api.taken(name); } } });
    try {
      folder = await inTurn(() => {
        if (gone) return null;
        const at = servedAt(resolved);
        if (at) letGo(at);
        return start(resolved, {
          adapter: entry.adapter,
          host,
          allowHosts: options.allowHosts ?? [],
          wakeCommand: options.wakeCommand ?? null,
          wakeEnv: env,
          ...(options.wakeTimeoutMs ? { wakeTimeoutMs: options.wakeTimeoutMs } : {}),
          name: typeof options.name === 'string' ? options.name : null,
          serverFile: true,
          reviewersRoot: options.reviewersRoot ?? null,
          reviewer: options.reviewer ?? null,
          reviewerEnv: env,
          out: (l) => send({ out: l }),
          log: (l) => send({ log: l }),
        });
      });
      if (gone) folder?.close();
    } catch (e) {
      send({ error: e.message, start: e.constructor?.name === 'StartError' || e.constructor?.name === 'FileError' });
      leases.delete(res);
      res.end();
    }
  }

  // ---- The specs the settings name (spec-folders.mjs) ----
  let looking = null; // the look going on
  let lookAgain = false;
  let lookTimer = null;
  const told = new Map(); // what went wrong, by where: each is logged once, until it changes
  const tell = (where, problem) => {
    if (told.get(where) === problem) return;
    if (problem === null) told.delete(where);
    else {
      told.set(where, problem);
      log(`${where}: ${problem}`);
    }
  };

  async function lookForSpecs(settings) {
    let set;
    try {
      set = specFolders(settings());
    } catch (e) {
      return tell('Settings', e.message); // half-written, say: what is served stays
    }
    tell('Settings', set.problems.join('; ') || null);
    const wanted = [];
    for (const entry of set.folders) {
      try {
        const { adapter } = await adapterAt(entry.adapterUrl);
        for (const dir of specsIn(entry, adapter)) wanted.push({ dir, adapter, wakeCommand: entry.wakeCommand, how: JSON.stringify([entry.adapterUrl, entry.wakeCommand, set.allowHosts]) });
        tell(entry.in, null);
      } catch (e) {
        tell(entry.in, `can't be looked through for specs: ${e.message}`);
        // it may be back in a moment: what is served from it stays, unless the folder itself is gone
        if (e.code !== 'ENOENT') for (const f of found.values()) if (sameDir(path.dirname(f.dir), entry.in)) wanted.push({ dir: f.dir });
      }
    }
    for (const [name, f] of [...found]) {
      const w = wanted.find((x) => sameDir(x.dir, f.dir));
      if (w) {
        f.missed = 0;
        if (w.how && w.how !== f.how) letGo(name); // the settings changed: served again below, the new way
        else await announce(f);
      } else if (++f.missed > 1 || !existsSync(f.dir) || !set.folders.some((x) => sameDir(x.in, path.dirname(f.dir)))) letGo(name); // one look without its spec may be an edit half done
    }
    for (const { dir, adapter, wakeCommand, how } of wanted) {
      if (closed) return undefined;
      await inTurn(async () => {
        if (closed || servedAt(dir)) return;
        try {
          const s = await start(dir, {
            adapter,
            host: api,
            allowHosts: set.allowHosts,
            wakeCommand,
            // no session started this one, so a question goes to none in particular
            wakeEnv: { REVIEW_ORIGIN_CWD: dir, CLAUDE_CODE_SESSION_ID: '' },
            pollMs: SPEC_POLL_MS,
            out: () => {},
            log: () => {}, // its check results are for whoever runs a review of it
          });
          if (closed) return void s.close();
          const f = { dir, close: s.close, announce: s.announce, how, missed: 0 };
          found.set(s.name, f);
          await announce(f);
          tell(dir, null);
        } catch (e) {
          tell(dir, `can't be served: ${e.message}`);
        }
      });
    }
    cards(); // notes since when each has waited, whether or not anyone has the list open
    return undefined;
  }

  // Writes the folder's review/server.json, by which `watch` finds this
  // server, unless there is no review/ yet or a server of the folder's own
  // (--own-server, or one that couldn't join this one) is running and has it.
  async function announce(f) {
    const review = path.join(f.dir, 'review');
    if (!existsSync(review)) return;
    let info = null;
    try {
      info = JSON.parse(readFileSync(path.join(review, SERVER_FILE), 'utf8'));
    } catch {}
    if (info?.pid === process.pid && info.port === actual) return;
    if (info && alive(info.pid) && typeof info.url === 'string' && typeof info.secret === 'string') {
      const there = await fetch(new URL('api/watch/presence', info.url), { headers: { [SECRET_HEADER]: info.secret }, signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);
      if (there) return;
    }
    if (!closed && [...found.values()].includes(f)) f.announce();
  }

  let settingsNow = null;
  const look = () => {
    if (closed || !settingsNow) return Promise.resolve();
    if (looking) {
      lookAgain = true;
      return looking;
    }
    clearTimeout(lookTimer);
    looking = (async () => {
      do {
        lookAgain = false;
        await lookForSpecs(settingsNow);
      } while (lookAgain && !closed);
    })().catch((e) => log(`Looking for specs failed: ${e.stack ?? e}`)).finally(() => {
      looking = null;
      if (closed) return;
      lookTimer = setTimeout(look, SPECS_EVERY_MS);
      lookTimer.unref?.();
    });
    return looking;
  };
  // Serves the specs the settings file names from now on, once whatever the
  // command itself serves is up. Only the shared server whose hub file is
  // beside the settings file does: one started elsewhere, as a test's is,
  // must not serve this person's folders a second time. Resolves after the
  // first look.
  const serveSpecs = ({ settings = null } = {}) => {
    if (!settings && !sameDir(path.dirname(path.resolve(file)), path.dirname(path.resolve(settingsFile())))) return Promise.resolve();
    settingsNow = settings ?? (() => readSettings());
    return look();
  };

  // One card per review, as the index page and the hub's API have it (src/hub-graphql.mjs)
  const cards = () => [...folders.entries()].map(([name, f]) => {
    let title = path.basename(f.info.dir ?? '');
    let open = 0;
    let sum = null;
    let part = {};
    try {
      title = f.info.title?.() ?? title;
      open = f.info.open?.() ?? 0;
      sum = f.info.summary?.() ?? null;
      part = f.info.part?.() ?? {};
    } catch {}
    const updated = f.info.modified ? shortTime(new Date(f.info.modified())) : updatedAt(f.info.dir) || null;
    const left = sum?.left ?? null;
    return { name, title: String(title), kind: sum?.kind ?? null, dir: f.info.dir ?? null, status: sum?.status ? { text: String(sum.status.text), draft: Boolean(sum.status.draft) } : null, left, open, updated, waitingSince: since(f.info.dir, left, updated), whole: Boolean(part.whole), partOf: part.partOf ?? [] };
  });
  const graphql = createHubGraphql({ cards, listen: (f) => { listeners.add(f); return () => listeners.delete(f); } });
  const streams = new Set(); // the subscriptions' responses, ended when the server closes

  // The page draws the list as the server has it now; the browser takes it
  // over (src/client/hub/main.jsx). Without scripts it is the list as it was
  // drawn, and reloads itself every 15 seconds.
  const page = () => {
    const list = cards();
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><noscript><meta http-equiv="refresh" content="15"></noscript>
<title>Specs and reviews</title>
<style>:root{color-scheme:light dark;--bg:#faf9fc;--surface:#fff;--fg:#1e1c24;--muted:#6b6478;--rule:#d9d5e0;--accent:#5b3fb5;--warn:#9a5b00}@media (prefers-color-scheme:dark){:root{--bg:#16141a;--surface:#1f1c25;--fg:#e6e3ec;--muted:#9a93a8;--rule:#3a3544;--accent:#b7a3f0;--warn:#e0a84a}}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}main{max-width:50rem;margin:2rem auto;padding:0 1rem}ul,.views{list-style:none;margin:0;padding:0;display:grid;gap:.75rem}.parts{margin:.75rem 0 0 1rem;padding-left:1rem;border-left:2px solid var(--rule)}h2{font-size:1.05rem;margin:1.5rem 0 .6rem;overflow-wrap:anywhere}.views{display:flex;flex-wrap:wrap;gap:.4rem;border:0;margin:0 0 1rem}.views legend{padding:0;margin-bottom:.35rem;color:var(--muted);font-size:.85rem}.view{position:relative;display:inline-flex;align-items:center;min-height:2.25rem;padding:0 .8rem;border:1px solid var(--rule);border-radius:999px;background:var(--surface);font-size:.9rem;cursor:pointer}.view input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}.view:has(input:checked){border-color:var(--accent);color:var(--accent);font-weight:600}.view:focus-within{outline:2px solid var(--accent);outline-offset:2px}.card{position:relative;display:grid;gap:.35rem;padding:.8rem 1rem;background:var(--surface);border:1px solid var(--rule);border-radius:8px}.card:hover{border-color:var(--accent)}.card-link{display:grid;gap:.1rem;color:var(--fg);text-decoration:none}.card-link::after{content:"";position:absolute;inset:0}.card-link:focus-visible{outline:none}.card:focus-within{outline:2px solid var(--accent);outline-offset:2px}.kind{display:inline-flex;align-items:center;gap:.35rem;color:var(--muted);font-size:.85rem}.title{font:600 1.15rem/1.3 ui-monospace,"Cascadia Mono",Consolas,monospace;overflow-wrap:anywhere}.chips{display:flex;flex-wrap:wrap;gap:.4rem}.chip{display:inline-flex;align-items:center;gap:.3rem;font-size:.8rem;font-weight:600;padding:.1rem .55rem;border-radius:999px;border:1px solid var(--rule);color:var(--muted)}.chip:not(.draft):first-child,.chip.left{border-color:var(--accent);color:var(--accent)}.meta{color:var(--muted);font-size:.8rem}.dir{display:block;overflow-wrap:anywhere}.live{color:var(--warn);font-size:.9rem}svg{flex:none}</style>
</head><body><div id="root">${renderToString(createElement(ReviewList, { cards: list }))}</div><script type="application/json" id="hub-data">${scriptJson(list)}</script><script>${hubBundle().replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
  };

  // The hub's API: only POST, as JSON, from this server's own origins
  async function serveGraphql(req, res) {
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
    if (!/^application\/json\s*(;.*)?$/i.test(String(req.headers['content-type'] ?? ''))) return json(res, 415, { error: 'A request must be sent as application/json' });
    const origin = req.headers.origin;
    if (origin !== undefined && !originAllowed(origin, req.headers.host)) return json(res, 403, { error: 'Cross-origin requests are refused' });
    let body;
    try {
      body = await readBody(req, 64 * 1024);
    } catch (e) {
      return json(res, e.status ?? 400, { error: e.message });
    }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const aborted = new AbortController();
    const stop = () => {
      aborted.abort();
      res.end();
    };
    res.on('close', () => {
      aborted.abort();
      streams.delete(stop);
    });
    const response = await graphql.fetch(new Request(`http://${req.headers.host}${req.url}`, { method: 'POST', headers, body, signal: aborted.signal }));
    const out = {};
    response.headers.forEach((v, k) => {
      if (/^content-type$/i.test(k)) out[k] = v;
    });
    const stream = /event-stream/.test(out['content-type'] ?? '');
    res.writeHead(response.status, { ...out, ...SECURITY_HEADERS, ...(stream ? { Connection: 'keep-alive' } : {}) });
    if (!response.body) return res.end();
    if (stream) streams.add(stop);
    try {
      for await (const chunk of response.body) {
        if (res.destroyed) break;
        res.write(chunk);
      }
    } catch (e) {
      if (!aborted.signal.aborted) throw e;
    }
    res.end();
  }

  const redirect = (res, location) => {
    res.writeHead(302, { ...SECURITY_HEADERS, Location: location });
    res.end();
  };

  const server = http.createServer((req, res) => {
    const fail = (status, message) => json(res, status, { error: message });
    if (!hostAllowed(req.headers.host)) return fail(421, 'Unknown host');
    const raw = req.url ?? '';
    const q = raw.indexOf('?');
    const pathname = q < 0 ? raw : raw.slice(0, q);
    const search = q < 0 ? '' : raw.slice(q);
    if (pathname === '/hub/register') {
      if (req.method !== 'POST') return fail(405, 'Method not allowed');
      if (!same(req.headers[SECRET_HEADER], secret)) return fail(403, 'Missing or wrong secret');
      return register(req, res).catch((e) => {
        log(`Registration failed: ${e.stack ?? e}`);
        if (!res.headersSent) fail(500, 'Internal error');
        else res.end();
      });
    }
    // Any program on this machine may ask, with no secret: it says nothing about
    // what to run, and one that asks may not see the hub file (on Windows an app
    // from the Store has an AppData of its own). A browser always sends Origin
    // with a POST, and another device comes in through
    // tailscale serve, by its Tailscale name and with X-Forwarded-For.
    if (pathname === '/hub/restart' && onRestart) {
      if (req.method !== 'POST') return fail(405, 'Method not allowed');
      if (req.headers.origin !== undefined || req.headers['x-forwarded-for'] !== undefined || !hosts.includes(req.headers.host)) return fail(403, 'Only a program on this machine can restart the server');
      req.resume();
      return onRestart().then(({ status, body, after }) => {
        if (after && res.destroyed) return after(); // whoever asked has gone
        if (after) res.once('close', () => setTimeout(after, 50)); // once they have the answer
        json(res, status, body);
      }).catch((e) => {
        log(`Restart failed: ${e.stack ?? e}`);
        if (!res.headersSent) fail(500, 'Internal error');
      });
    }
    if (pathname === HUB_GRAPHQL_PATH) {
      return serveGraphql(req, res).catch((e) => {
        log(`Hub API request failed: ${e.stack ?? e}`);
        if (!res.headersSent) fail(500, 'Internal error');
        else res.end();
      });
    }
    if (pathname === '/') {
      if (req.method !== 'GET') return fail(405, 'Method not allowed');
      const query = new URLSearchParams(search.slice(1));
      // a link from before pages were reached by path: on to the folder whose old token it has, or to this list
      if (query.has('token')) {
        const given = query.get('token');
        const found = [...folders.entries()].find(([, f]) => typeof f.info.oldToken === 'string' && same(given, f.info.oldToken));
        query.delete('token');
        const rest = query.toString();
        return redirect(res, `${found ? `/${found[0]}/` : '/'}${rest ? `?${rest}` : ''}`);
      }
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(page());
    }
    // /<name>/...: the folder's own, with /<name> taken off
    const m = /^\/([^/]+)(\/.*)?$/.exec(pathname);
    const folder = m ? folders.get(m[1]) : null;
    if (!folder) return fail(404, 'Not found');
    if (m[2] === undefined) return redirect(res, `/${m[1]}/${search}`);
    req.url = `${m[2]}${search}`;
    return folder.serve(req, res);
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 30000; // receiving a request; a registration's answer stays open

  const listen = (at) => new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(at, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  await listen(port);
  actual = server.address().port;
  hosts = [`127.0.0.1:${actual}`, `localhost:${actual}`];
  const url = `http://127.0.0.1:${actual}/`;
  const info = { port: actual, secret, pid: process.pid, version: VERSION, url, started: new Date().toISOString() };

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

  const dropFile = () => {
    if (readHub(file)?.secret !== secret) return;
    try {
      unlinkSync(file);
    } catch {}
  };
  // Lets go of the port and the hub file, for another process to take them,
  // while what is connected already goes on being served; resume() takes both back.
  const pause = () => {
    dropFile();
    server.close();
  };
  const resume = async () => {
    if (closed || server.listening) return;
    for (let i = 0; ; i++) {
      try {
        await listen(actual);
        break;
      } catch (e) {
        if (i >= 25) throw e; // a server just stopped may still be releasing it
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    writeFileSync(file, `${JSON.stringify(info, null, 2)}\n`);
  };

  const close = async () => {
    if (closed) return;
    closed = true;
    dropFile();
    clearTimeout(lookTimer);
    for (const name of [...found.keys()]) letGo(name);
    for (const res of leases) res.end(); // registrants take over
    leases.clear();
    for (const stop of streams) stop();
    streams.clear();
    clearTimeout(changeTimer);
    await closeServer();
  };
  const each = (get) => [...folders.values()].map((f) => get(f.info)).filter(Boolean);
  return {
    port: actual, url, secret, api, version: VERSION, serveSpecs, close, pause, resume,
    folders: () => folders.size,
    // for a restart (hub-restart.mjs): the skills' scripts, the folders that can be drawn now, and those with a question being answered
    clis: () => each((i) => i.cli),
    registered: () => [...folders].filter(([name]) => !found.has(name)).map(([, f]) => ({ dir: f.info.dir, cli: f.info.cli })),
    drawn: () => each((i) => (i.dir && i.adapterUrl && i.draws?.() ? { dir: i.dir, adapterUrl: i.adapterUrl } : null)),
    answering: () => each((i) => (i.answering?.() ? i.dir : null)),
  };
}

// Registers `dir` with the shared server in `hub` ({ port, secret }). Resolves
// with { status: 'joined', done, leave } once the server has taken it (done
// resolves with true when the shared server went away, false after leave()),
// { status: 'fallback', reason }, { status: 'refused', reason }, or
// { status: 'unreachable', reason }. `out` and `log` get the folder's lines.
// The version sent is the one on disk, which is the one the server loads the
// adapter with, and not the one this process began with.
export function joinHub(hub, { dir, adapterUrl, version = installedVersion(), env = process.env, options = {}, out = (l) => process.stdout.write(`${l}\n`), log = (l) => process.stderr.write(`${l}\n`) }) {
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
    const req = http.request({ host: '127.0.0.1', port: hub.port, method: 'POST', path: '/hub/register', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), [SECRET_HEADER]: hub.secret } }, (res) => {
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

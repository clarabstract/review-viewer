// A live page's link to its server: one store, created when the page's
// bundle loads and started once the page is there. Plain JavaScript, which
// React reads through hooks.jsx.
//
// Every path it is given (`paths`, and those of api() and get()) is the
// folder's: it goes under the page's own path, /<name>/ on the shared
// server, so '/api/state' or 'api/state' on a page at /<name>/ asks for
// /<name>/api/state. It feeds every API call and
// the event stream to the connection state (connection.mjs), keeps the
// server's latest state, and keeps the out-of-date notice. It never reloads
// the page by itself: a newer version of what the page shows, or newer code,
// only changes the notice; only reload() reloads.
//
// Server-sent events over fetch (`paths.events`). A phone that
// sleeps or changes network can leave the stream dead without an error, so a
// stream silent for longer than the server's heartbeat allows is dropped, and
// the page reconnects when it wakes, comes back online, or the stream fails.
// After reconnecting it never assumes it missed nothing: it fetches the state
// (`paths.state`) again, and the notice shows if the version differs from the
// one the page was drawn from. Events: `reload` (the files behind the page
// changed: ask for the state, and say so only if the version really differs)
// and `state` (the state, pushed).
//
// Options:
//   config()          { error, build }: read when needed, since the page may set it after the bundle runs.
//                     error: the page is the server's error page, which reloads as soon as it can.
//                     build: the code the page was built from; a state naming another build is newer code.
//   text              { expired, unreachable, unreadable(reason) }: the errors a request ends with,
//                     and the notice's detail when the new version can't be read.
//   contentDetail(s)  a sentence the notice adds about a state's new version, or null.
//   beforeReload()    keeps the reader's place before a reload.

import { initial, noticeInitial, noticeReduce, reduce } from './connection.mjs';

export const SILENT_MS = 40000;

// A folder's path under the page's own: the page is at /<name>/ (or / on a server of the folder's own).
export const folderUrl = (p) => new URL(String(p).replace(/^\/+/, ''), location.href).href;

export function createLive({ paths, config = () => ({}), text, contentDetail = () => null, beforeReload = () => {}, silentMs = SILENT_MS }) {
  const cfg = () => config() || {};
  const changed = new Set(); // for useSyncExternalStore: told of every change
  const stateListeners = [];
  const connListeners = [];
  const emit = () => changed.forEach((f) => f());
  const each = (list, ...args) => list.forEach((f) => {
    try { f(...args); } catch (e) { setTimeout(() => { throw e; }); }
  });

  // ---- The connection ----
  let conn = initial;
  function feed(ev) {
    const next = reduce(conn, ev, Date.now());
    if (next === conn) return;
    conn = next;
    each(connListeners, conn);
    emit();
    // "Reconnected" shows briefly, then the state goes back to plain connected
    if (conn.status === 'connected' && conn.recovered) setTimeout(() => feed({ type: 'ok' }), 3000);
  }

  // ---- The notice ----
  let notice = noticeInitial;
  function setNotice(ev) {
    const next = noticeReduce(notice, ev);
    if (next === notice) return;
    notice = next;
    emit();
  }

  function api(method, path, body) {
    // a save from a page that is out of date brings back a dismissed notice
    if (method !== 'GET' && (notice.content || notice.build)) setNotice({ type: 'write' });
    const opts = { method, headers: {} };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch(folderUrl(path), opts).then((r) => r.json().catch(() => ({})).then((data) => {
      if (!r.ok) {
        feed({ type: 'fail', status: r.status });
        const e = new Error(r.status === 403 || r.status === 421 ? text.expired : data.error || `HTTP ${r.status}`);
        e.status = r.status;
        throw e;
      }
      feed({ type: 'ok' });
      return data;
    }), () => {
      feed({ type: 'fail', network: true });
      const e = new Error(text.unreachable);
      e.network = true;
      throw e;
    });
  }
  // a GET that says nothing about the connection either way
  const get = (path) => fetch(folderUrl(path));

  // Reloads keeping the reader's place; `params` ({ name: value }) go into the reloaded page's URL.
  function reload(params) {
    beforeReload();
    if (!params || typeof params !== 'object') return location.reload();
    const p = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(params)) p.set(k, v);
    location.assign(`${location.pathname}?${p.toString()}`);
  }

  // ---- The state ----
  let state = null;
  let version = null; // the version this page was drawn from
  let unreadable = false; // the server said the new version can't be read; until the next state
  function fetchState() {
    return fetch(folderUrl(paths.state)).then((r) => {
      if (!r.ok) {
        feed({ type: 'fail', status: r.status });
        // the server's reason, such as why the content can't be read, goes into the notice
        return r.json().catch(() => ({})).then((data) => {
          const e = new Error(`state ${r.status}`);
          e.status = r.status;
          e.reason = typeof data.error === 'string' ? data.error.split('\n')[0].slice(0, 300) : '';
          throw e;
        });
      }
      feed({ type: 'ok' });
      return r.json();
    }, (e) => {
      feed({ type: 'fail', network: true });
      throw e;
    });
  }
  function receive(s) {
    if (cfg().error) return reload(); // the content can be read again
    if (!version) version = s.version;
    if (s.version && s.version !== version) setNotice({ type: 'content', target: s.version, detail: contentDetail(s) });
    const build = cfg().build;
    if (build && s.build && s.build !== build) setNotice({ type: 'build', target: s.build });
    state = s;
    unreadable = false;
    each(stateListeners, s);
    emit();
  }

  // ---- The event stream ----
  let current = null; // { ctl, timer } for the open stream
  let retry = 0;
  let connected = false;
  function stop() {
    if (!current) return;
    clearTimeout(current.timer);
    try { current.ctl.abort(); } catch {}
    current = null;
    connected = false;
  }
  function listen(isRetry) {
    stop();
    if (conn.status === 'expired') return; // a new link is needed; retrying is pointless
    const me = { ctl: new AbortController(), timer: 0 };
    current = me;
    const alive = () => {
      clearTimeout(me.timer);
      me.timer = setTimeout(() => {
        if (current === me) { stop(); feed({ type: 'drop' }); later(); }
      }, silentMs);
    };
    alive();
    let buf = '';
    fetch(folderUrl(paths.events), { signal: me.ctl.signal, cache: 'no-store' }).then((r) => {
      if (!r.ok || !r.body) {
        const refused = new Error('events refused');
        refused.status = r.status;
        throw refused;
      }
      connected = true;
      feed({ type: 'ok' });
      retry = 0;
      // whatever happened while away, start from the server's state now
      if (isRetry || cfg().error) fetchState().then(receive, () => {});
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      const pump = () => reader.read().then((x) => {
        if (current !== me) return undefined;
        if (x.done) throw new Error('events ended');
        alive();
        buf += dec.decode(x.value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          let ev = 'message';
          let data = '';
          for (const line of chunk.split('\n')) {
            if (line.indexOf('event: ') === 0) ev = line.slice(7);
            else if (line.indexOf('data: ') === 0) data += line.slice(6);
          }
          // the files changed: the error page reloads (it has nothing to lose); any
          // other page asks for the state, and says so only if the version really differs
          if (ev === 'reload') {
            if (cfg().error) return reload();
            fetchState().then(receive, (e) => {
              if (!e || e.status !== 503) return;
              // the server can't read the new version, so it isn't holding a copy of the old one either
              unreadable = true;
              emit();
              setNotice({ type: 'content', target: 'unreadable', detail: e.reason ? text.unreadable(e.reason) : null });
            });
          }
          if (ev === 'state' && data) receive(JSON.parse(data));
        }
        return pump();
      });
      return pump();
    }).catch((err) => {
      if (current !== me) return;
      stop();
      if (err && err.status) feed({ type: 'fail', status: err.status });
      else feed({ type: 'drop' });
      later();
    });
  }
  function later() {
    if (conn.status === 'expired') return;
    // 1s, 2s, 4s ... up to 30s between tries
    const wait = Math.min(30000, 1000 * 2 ** retry++);
    setTimeout(() => { if (!current) listen(true); }, wait);
  }

  let started = false;
  function start() {
    if (started) return;
    started = true;
    const again = () => { stop(); listen(true); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') again(); });
    window.addEventListener('online', again);
    window.addEventListener('pageshow', (e) => { if (e.persisted) again(); });
    window.addEventListener('focus', () => { if (!connected) { retry = 0; listen(true); } });
    listen(false);
    if (!cfg().error) fetchState().then(receive, () => {});
  }

  return {
    start,
    api,
    get,
    reload,
    config: cfg,
    state: () => state,
    version: () => version,
    unreadable: () => unreadable,
    connection: () => conn,
    notice: () => notice,
    dismiss: () => setNotice({ type: 'dismiss' }),
    onState(f) { stateListeners.push(f); },
    onConnection(f) { connListeners.push(f); },
    subscribe(f) {
      changed.add(f);
      return () => changed.delete(f);
    },
  };
}

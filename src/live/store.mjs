// What is left of the page's REST store while the review controls move to
// Apollo: the controls not moved yet (the attention pills, the progress
// widget, the reviewer settings, the item actions and the note controls, and
// the review store under them, src/ui/review-store.mjs) read the server's
// state and save through it. It goes once they have moved.
//
// It has no stream and no connection state of its own any more. The page's
// LiveRoot (src/ui/LiveRoot.jsx) runs the events subscription and asks it to
// refresh() on every change; it reports how each request went (onEvent:
// connection.mjs's events, and { type: 'write' } for a save) for LiveRoot's
// reducer, and LiveRoot hands the resulting connection back (setConnection)
// for the review store, which flushes waiting read marks on reconnecting.
//
// Every path it is given (`paths`, and those of api() and get()) is the
// folder's: it goes under the page's own path, /<name>/ on the shared
// server, so '/api/state' or 'api/state' on a page at /<name>/ asks for
// /<name>/api/state.
//
// Options:
//   paths   { state }: where the state is read
//   text    { expired, unreachable }: the errors a request ends with

import { initial } from './connection.mjs';

// A folder's path under the page's own: the page is at /<name>/ (or / on a server of the folder's own).
export const folderUrl = (p) => new URL(String(p).replace(/^\/+/, ''), location.href).href;

export function createLive({ paths, text }) {
  const changed = new Set(); // for useSyncExternalStore: told of every change
  const stateListeners = [];
  const connListeners = [];
  const eventListeners = new Set();
  const emit = () => changed.forEach((f) => f());
  const each = (list, ...args) => list.forEach((f) => {
    try { f(...args); } catch (e) { setTimeout(() => { throw e; }); }
  });
  const report = (ev) => each([...eventListeners], ev);

  function api(method, path, body) {
    if (method !== 'GET') report({ type: 'write' });
    const opts = { method, headers: {} };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch(folderUrl(path), opts).then((r) => r.json().catch(() => ({})).then((data) => {
      if (!r.ok) {
        report({ type: 'fail', status: r.status });
        const e = new Error(r.status === 403 || r.status === 421 ? text.expired : data.error || `HTTP ${r.status}`);
        e.status = r.status;
        throw e;
      }
      report({ type: 'ok' });
      return data;
    }), () => {
      report({ type: 'fail', network: true });
      const e = new Error(text.unreachable);
      e.network = true;
      throw e;
    });
  }
  // a GET that says nothing about the connection either way
  const get = (path) => fetch(folderUrl(path));

  // ---- The state ----
  let state = null;
  let version = null; // the version this page was drawn from
  function refresh() {
    return fetch(folderUrl(paths.state)).then((r) => {
      report(r.ok ? { type: 'ok' } : { type: 'fail', status: r.status });
      return r.ok ? r.json() : null;
    }, () => {
      report({ type: 'fail', network: true });
      return null;
    }).then((s) => {
      if (!s) return;
      if (!version) version = s.version;
      state = s;
      each(stateListeners, s);
      emit();
    });
  }

  // ---- The connection, as LiveRoot has it ----
  let conn = initial;
  function setConnection(c) {
    if (c === conn) return;
    conn = c;
    each(connListeners, conn);
    emit();
  }

  return {
    api,
    get,
    refresh,
    state: () => state,
    version: () => version,
    connection: () => conn,
    setConnection,
    onState(f) { stateListeners.push(f); },
    onConnection(f) { connListeners.push(f); },
    onEvent(f) {
      eventListeners.add(f);
      return () => eventListeners.delete(f);
    },
    subscribe(f) {
      changed.add(f);
      return () => changed.delete(f);
    },
  };
}

// Finding a running review server, and watching it for questions.
//
// A server started from the command line writes review/server.json (its
// port, the folder's path on it, the agent-side secret and the pid) and
// removes it when it stops. `review-server.mjs
// watch <solution folder>` reads it, prints a QUESTION line for each open
// question and each new one, and sends a heartbeat so the server knows
// someone is answering. See references/review-answers-format.md.

import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { atomicWrite } from './review-files.mjs';
import { sessionGone, sessionOf } from './tell-claude-code.mjs';

export const SERVER_FILE = 'server.json';
// Before pages were reached by path, review/server-token held the page's
// token between runs. It is only read now, so a link with the old token
// (?token=...) is sent on to the folder's readable URL.
export const TOKEN_FILE = 'server-token';
export const TOKEN_SHAPE = /^[A-Za-z0-9_-]{24,}$/;
// The header that carries the secret of the agent-side routes (the watch
// stream, its heartbeat, presence, and the shared server's registration).
// The page and its API need none.
export const SECRET_HEADER = 'x-review-secret';

// The folder's old page token, or null when it has none.
export function readOldToken(reviewDir) {
  try {
    const kept = readFileSync(path.join(reviewDir, TOKEN_FILE), 'utf8').trim();
    return TOKEN_SHAPE.test(kept) ? kept : null;
  } catch {
    return null;
  }
}

// A new secret for the agent-side routes, for one run.
export const newSecret = () => randomBytes(24).toString('base64url');

export const HEARTBEAT_EVERY_MS = 20 * 1000;

export class WatchError extends Error {}

export function writeServerFile(reviewDir, info) {
  atomicWrite(path.join(reviewDir, SERVER_FILE), `${JSON.stringify(info, null, 2)}\n`);
}

// Removes the file only if it is still this server's: a second server on the
// same folder may have written its own since.
export function removeServerFile(reviewDir, secret) {
  const file = path.join(reviewDir, SERVER_FILE);
  try {
    const info = JSON.parse(readFileSync(file, 'utf8'));
    if (info.secret === secret && (info.pid === undefined || info.pid === process.pid)) unlinkSync(file);
  } catch {}
}

export const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

export function readServerFile(dir) {
  const file = path.join(path.resolve(dir), 'review', SERVER_FILE);
  if (!existsSync(file)) throw new WatchError(`No review server is running for ${dir}: there's no review/${SERVER_FILE}`);
  let info;
  try {
    info = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new WatchError(`Cannot read ${file}: ${e.message}`);
  }
  if (!Number.isInteger(info?.port) || typeof info.secret !== 'string') throw new WatchError(`${file} has no port and secret`);
  if (typeof info.base !== 'string' || !info.base.startsWith('/') || !info.base.endsWith('/')) info.base = '/';
  if (Number.isInteger(info.pid) && !alive(info.pid)) throw new WatchError(`The review server that wrote ${file} (pid ${info.pid}) is no longer running`);
  return info;
}

// Watches until the server stops or `signal` aborts. `out` gets the QUESTION
// lines, and a COMPLETE line when the reviewer says the review is complete,
// `log` notices. Resolves when the stream ends, or when `session`, the one
// it was started from, has gone; rejects if it can't connect.
export function watchServer(dir, { out = (l) => process.stdout.write(`${l}\n`), log = (l) => process.stderr.write(`${l}\n`), heartbeatMs = HEARTBEAT_EVERY_MS, signal, session = sessionOf(), onComplete = () => {} } = {}) {
  const { port, secret, base } = readServerFile(dir);
  const headers = { [SECRET_HEADER]: secret };
  const seen = new Set();
  return new Promise((resolve, reject) => {
    let beat = null;
    const done = (fn, v) => {
      clearInterval(beat);
      fn(v);
    };
    const req = http.get({ host: '127.0.0.1', port, path: `${base}api/watch`, headers }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return done(reject, new WatchError(`The review server on port ${port} refused the watch (HTTP ${res.statusCode})`));
      }
      log(`Watching the review server on port ${port}.`);
      beat = setInterval(() => {
        if (sessionGone(session)) { // the session that would hear it has gone: say so by leaving
          log('The session this watch was started from has gone.');
          return req.destroy();
        }
        const r = http.request({ host: '127.0.0.1', port, method: 'POST', path: `${base}api/watch/heartbeat`, headers: { ...headers, 'Content-Type': 'application/json' } }, (x) => x.resume());
        r.on('error', () => {}); // the stream ending says the server has gone
        r.end('{}');
        return undefined;
      }, heartbeatMs);
      res.setEncoding('utf8');
      let buf = '';
      res.on('data', (c) => {
        buf += c.replace(/\r\n/g, '\n');
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          if (/^event: complete$/m.test(chunk)) {
            const data = /^data: (.*)$/m.exec(chunk)?.[1];
            if (data && !seen.has(data)) {
              seen.add(data);
              out(`COMPLETE ${data}`);
              onComplete();
            }
          }
          if (/^event: question$/m.test(chunk)) {
            const data = /^data: (.*)$/m.exec(chunk)?.[1];
            let id = null;
            try { id = JSON.parse(data).id; } catch {}
            if (id && !seen.has(id)) {
              seen.add(id);
              out(`QUESTION ${data}`);
            }
          }
        }
      });
      res.on('close', () => {
        log('The review server stopped.');
        done(resolve);
      });
    });
    req.on('error', (e) => done(reject, new WatchError(`Cannot reach the review server on port ${port}: ${e.message}`)));
    signal?.addEventListener('abort', () => req.destroy(), { once: true });
  });
}

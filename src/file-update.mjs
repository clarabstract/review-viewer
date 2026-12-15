// Read-modify-write of one file that several processes write: the review
// server and the outcome, reply and stamp commands all change the files under
// a folder's review/. updateFile holds a lock across processes while it reads
// the file afresh, applies the change and writes the result, so two writers
// within milliseconds of each other can't lose one another's change, and the
// write itself replaces the file whole, so a reader never sees half of it.
//
// The lock is proper-lockfile's: a <file>.lock folder beside the file, whose
// time is renewed while it is held. One whose time is older than `stale` was
// left by a process that died, and is taken over. The write is
// write-file-atomic's (a temporary file beside it, flushed, then renamed).
//
// Everything here is synchronous, like the code that calls it: the lock is
// tried again after a short pause until `timeout`, then refused.

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import lockfile from 'proper-lockfile';
import writeFileAtomic from 'write-file-atomic';

export const LOCK_STALE_MS = 10_000;
export const LOCK_TIMEOUT_MS = 15_000; // longer than LOCK_STALE_MS, so a crashed writer's lock is taken over first

export class FileLockError extends Error {
  constructor(message, { file, code } = {}) {
    super(message);
    this.file = file;
    this.code = code;
  }
}

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const RENAME_REFUSED = ['EPERM', 'EBUSY', 'EACCES'];

// Replaces `file` with `text` whole (making its folder when there is none).
// Windows can refuse the rename for a moment while something else has the file
// open, so it tries again briefly.
export function writeFileAtomically(file, text) {
  mkdirSync(path.dirname(file), { recursive: true });
  for (let i = 0; ; i++) {
    try {
      writeFileAtomic.sync(file, text, { encoding: 'utf8' });
      return;
    } catch (e) {
      if (i >= 20 || !RENAME_REFUSED.includes(e.code)) throw e;
      pause(25);
    }
  }
}

// Runs fn() while holding `file`'s lock, and returns what it returns. A lock
// another process holds is waited for, up to `timeout` ms; one older than
// `stale` ms is taken over. Throws FileLockError when the lock can't be had,
// or was lost while held (fn's result is then not to be trusted as written).
export function withFileLock(file, fn, { timeout = LOCK_TIMEOUT_MS, stale = LOCK_STALE_MS } = {}) {
  file = path.resolve(file);
  mkdirSync(path.dirname(file), { recursive: true });
  const until = Date.now() + timeout;
  let lost = null;
  let release;
  for (let wait = 2; ; wait = Math.min(wait * 2, 50)) {
    try {
      release = lockfile.lockSync(file, { realpath: false, stale, onCompromised: (e) => { lost = e; } });
      break;
    } catch (e) {
      if (e.code !== 'ELOCKED') throw new FileLockError(`Could not lock ${file}: ${e.message}`, { file, code: e.code });
      if (Date.now() >= until) {
        throw new FileLockError(
          `${file} is being written by another process (its lock, ${file}.lock, was held for over ${Math.round(timeout / 1000)} s), so nothing was written. Try again; a lock left by a process that stopped is cleared after ${Math.round(stale / 1000)} s.`,
          { file, code: 'ELOCKTIMEOUT' },
        );
      }
      pause(wait + Math.random() * wait);
    }
  }
  try {
    const out = fn(() => {
      if (lost) throw new FileLockError(`The lock on ${file} was lost while it was held (${lost.message}), so nothing was written. Try again.`, { file, code: 'ECOMPROMISED' });
    });
    return out;
  } finally {
    try { release(); } catch {} // already released or taken over: lost says so
  }
}

// Locks `file`, reads it afresh (null when there is none), and calls
// fn(text): a string it returns is written in its place, atomically;
// undefined leaves the file as it is. Returns the file's text as it now
// stands (null when there is still none). Every writer of a file that another
// process may also change goes through here.
export function updateFile(file, fn, opts) {
  return withFileLock(file, (checkHeld) => {
    const before = existsSync(file) ? readFileSync(file, 'utf8') : null;
    const after = fn(before);
    if (after === undefined || after === before) return before;
    if (typeof after !== 'string') throw new TypeError(`updateFile: the change to ${file} must return text or undefined`);
    checkHeld();
    writeFileAtomically(file, after);
    return after;
  }, opts);
}

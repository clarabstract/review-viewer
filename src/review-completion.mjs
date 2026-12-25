// "The review is complete": said by the reviewer on the page, heard by the
// thread that asked for the review, and acknowledged by it.
//
// Three parties, none of which has to be there when another acts, so what was
// said is kept in a file, review/completion/completion.json:
//   { at, reviewer, heard, received }   when they said it, who, when a `wait`
//                                       ended with it, and when the thread
//                                       acknowledged it (null until then)
// The server writes it (the page's completeReview mutation) and takes it away
// when it no longer holds: something is left to decide again, or the reviewer
// changed an answer after the thread had it. The thread acknowledges with
// `review-server.mjs received <folder>`.
//
// `review-server.mjs wait <folder>` ends when the review is completed, so an
// agent session that runs it in the background is woken by it. It reads the
// file, not the server, so a server that restarts meanwhile costs it nothing.
// Starting one asks for a review again: one acknowledged before is over.
// While it waits it keeps a file of its own beside the other,
// waiting-<pid>.json, which is how the page can say whether anyone is
// listening.
//
// The folder ignores itself in git, as review/visits does.

import { existsSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { updateFile } from './file-update.mjs';
import { alive } from './review-watch.mjs';
import { isObject } from './util.mjs';

export const COMPLETION_DIR = 'completion';
const FILE = 'completion.json';
const WAITING = /^waiting-(\d+)\.json$/;
export const WAIT_POLL_MS = 1000;
export const WAIT_BEAT_MS = 20 * 1000;
export const HEARD_MS = 10 * 60 * 1000; // a thread that heard it and hasn't acknowledged it by then has probably stopped
export const WAIT_FRESH_MS = 60 * 1000; // a waiter whose file is older has stopped, or its machine slept

const dirOf = (reviewDir) => path.join(reviewDir, COMPLETION_DIR);
const fileOf = (reviewDir) => path.join(dirOf(reviewDir), FILE);

function parse(text) {
  try {
    const c = JSON.parse(text);
    return isObject(c) && typeof c.at === 'string' ? { at: c.at, reviewer: c.reviewer ?? null, heard: typeof c.heard === 'string' ? c.heard : null, received: typeof c.received === 'string' ? c.received : null } : null;
  } catch {
    return null; // cut short, or not ours: as if nothing was said, and the reviewer can say it again
  }
}

function ignoreItself(reviewDir) {
  const ignore = path.join(dirOf(reviewDir), '.gitignore');
  if (!existsSync(ignore)) updateFile(ignore, (text) => text ?? '*\n');
}

// What the reviewer said, or null.
export function readCompletion(reviewDir) {
  try {
    return parse(readFileSync(fileOf(reviewDir), 'utf8'));
  } catch {
    return null;
  }
}

// Changes it under the file's lock: fn(now) returns the new one, null for none, or undefined to leave it.
function change(reviewDir, fn) {
  if (!existsSync(dirOf(reviewDir))) ignoreItself(reviewDir);
  let result;
  updateFile(fileOf(reviewDir), (text) => {
    const now = text === null ? null : parse(text);
    const next = fn(now);
    result = next === undefined ? now : next;
    return next === undefined ? undefined : `${JSON.stringify(next, null, 2)}\n`;
  });
  return result;
}

// The reviewer says the review is complete. Said again before anything changed, it stays as it was.
export const complete = (reviewDir, reviewer = null, now = new Date()) => change(reviewDir, (was) => (was ? undefined : { at: now.toISOString(), reviewer, heard: null, received: null }));

// It no longer holds. `at`: only if it is still that one.
export const withdraw = (reviewDir, at) => (readCompletion(reviewDir) ? change(reviewDir, (was) => (was?.at === at ? null : undefined)) : null);

// The thread has it. Returns it, with `fresh` (it wasn't acknowledged before), or null when there is none.
export function receive(reviewDir, now = new Date()) {
  if (!readCompletion(reviewDir)) return null;
  let fresh = false;
  const c = change(reviewDir, (was) => {
    fresh = Boolean(was && !was.received);
    return fresh ? { ...was, received: now.toISOString() } : undefined;
  });
  return c && { ...c, fresh };
}

// Whether a `wait` ended with it a little while ago: the thread is on its way to acknowledging it.
export const justHeard = (c, now = Date.now()) => Boolean(c?.heard && !c.received && now - Date.parse(c.heard) < HEARD_MS);

// Whether a `wait` is running for the folder.
export function someoneWaits(reviewDir, now = Date.now()) {
  let names;
  try {
    names = readdirSync(dirOf(reviewDir));
  } catch {
    return false;
  }
  return names.some((name) => {
    const pid = Number(WAITING.exec(name)?.[1]);
    if (!pid || !alive(pid)) return false;
    try {
      return now - statSync(path.join(dirOf(reviewDir), name)).mtimeMs < WAIT_FRESH_MS;
    } catch {
      return false;
    }
  });
}

// The line `wait` and `watch` print.
export const completeLine = ({ at, reviewer }) => `COMPLETE ${JSON.stringify({ at, reviewer })}`;

// Waits until the reviewer has said the review is complete and nobody has
// acknowledged it yet, which may be so already. Resolves to it, or to null
// when `signal` aborts.
export async function waitForCompletion(reviewDir, { pollMs = WAIT_POLL_MS, beatMs = WAIT_BEAT_MS, signal } = {}) {
  ignoreItself(reviewDir);
  if (readCompletion(reviewDir)?.received) change(reviewDir, (was) => (was?.received ? null : undefined));
  const dir = dirOf(reviewDir);
  const mine = path.join(dir, `waiting-${process.pid}.json`);
  for (const name of readdirSync(dir)) { // those of waits that were killed
    const pid = Number(WAITING.exec(name)?.[1]);
    if (pid && !alive(pid)) rmSync(path.join(dir, name), { force: true });
  }
  const beat = () => {
    try {
      if (existsSync(mine)) utimesSync(mine, new Date(), new Date());
      else writeFileSync(mine, `${JSON.stringify({ pid: process.pid, started: new Date().toISOString() })}\n`);
    } catch {} // the page says nobody is listening, and the wait goes on
  };
  const bye = () => rmSync(mine, { force: true });
  beat();
  process.once('exit', bye);
  const beating = setInterval(beat, beatMs);
  try {
    while (!signal?.aborted) {
      const c = readCompletion(reviewDir);
      if (c && !c.received) {
        try {
          change(reviewDir, (was) => (was?.at === c.at && !was.received ? { ...was, heard: new Date().toISOString() } : undefined));
        } catch {} // only for what the page says meanwhile
        return c;
      }
      await new Promise((r) => { setTimeout(r, pollMs); });
    }
    return null;
  } finally {
    clearInterval(beating);
    process.off('exit', bye);
    bye();
  }
}

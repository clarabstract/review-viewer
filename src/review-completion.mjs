// "The review is complete": said by the reviewer on the page, heard by the
// thread that asked for the review, and acknowledged by it.
//
// Three parties, none of which has to be there when another acts, so what was
// said is kept in a file, review/completion/completion.json:
//   { at, reviewer, heard, told, received }
//                 when they said it, who, when a `wait` ended with it
//                 ({ at, pid }: the session's process), when the server sent
//                 the session a message about it ({ at, problem }), and when
//                 the thread acknowledged it (null until then)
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
// listening. It ends when the session it was started from has gone
// (tell-claude-code.mjs): nobody would hear it. Who that session was stays in
// asked.json, so that the server can send it a message instead.
//
// The folder ignores itself in git, as review/visits does.

import { existsSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { updateFile } from './file-update.mjs';
import { alive } from './review-watch.mjs';
import { sessionGone, sessionOf } from './tell-claude-code.mjs';
import { isObject } from './util.mjs';

export const COMPLETION_DIR = 'completion';
const FILE = 'completion.json';
const ASKED = 'asked.json';
const WAITING = /^waiting-(\d+)\.json$/;
export const WAIT_POLL_MS = 1000;
export const WAIT_BEAT_MS = 20 * 1000;
export const HEARD_MS = 2 * 60 * 1000; // a thread that was there and hasn't acknowledged it by then didn't get it
export const TOLD_MS = 3 * 60 * 1000; // the same for one sent a message, which has to start first
export const WAIT_FRESH_MS = 60 * 1000; // a waiter whose file is older has stopped, or its machine slept

const dirOf = (reviewDir) => path.join(reviewDir, COMPLETION_DIR);
const fileOf = (reviewDir) => path.join(dirOf(reviewDir), FILE);

function parse(text) {
  try {
    const c = JSON.parse(text);
    return isObject(c) && typeof c.at === 'string' ? { at: c.at, reviewer: c.reviewer ?? null, heard: isObject(c.heard) ? c.heard : null, told: isObject(c.told) ? c.told : null, received: typeof c.received === 'string' ? c.received : null } : null;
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
export const complete = (reviewDir, reviewer = null, now = new Date()) => change(reviewDir, (was) => (was ? undefined : { at: now.toISOString(), reviewer, heard: null, told: null, received: null }));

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

// Whether a `wait` ended with it a little while ago, in a session that is
// still there: the thread is on its way to acknowledging it.
export const justHeard = (c, now = Date.now()) => Boolean(c?.heard && !c.received && now - Date.parse(c.heard.at) < HEARD_MS && (c.heard.pid === null || alive(c.heard.pid)));

// Whether it was said long enough ago that a thread that is there would have acknowledged it.
export const overdue = (c, now = Date.now()) => Boolean(c?.at && !c.received && now - Date.parse(c.at) >= HEARD_MS && !justHeard(c, now));

// Whether the session was sent a message a little while ago, and may be starting.
export const justTold = (c, now = Date.now()) => Boolean(c?.told && !c.told.problem && !c.received && now - Date.parse(c.told.at) < TOLD_MS);

// Takes it on to tell the session: true for one caller only, once for each time the reviewer says it.
export function claimTelling(reviewDir, at, now = new Date()) {
  let mine = false;
  change(reviewDir, (was) => {
    mine = Boolean(was && was.at === at && !was.told && !was.received);
    return mine ? { ...was, told: { at: now.toISOString(), problem: null } } : undefined;
  });
  return mine;
}
export const tellingFailed = (reviewDir, at, problem) => change(reviewDir, (was) => (was?.at === at && was.told ? { ...was, told: { ...was.told, problem } } : undefined));

// A session is there for the review now: it is the one to tell from here on.
// What was already said counts as heard by it first, so that it isn't sent a
// message about that too. Outside a session nothing changes: whoever asked
// before is still the one to tell.
export function attend(reviewDir, session = sessionOf()) {
  if (!session) return;
  ignoreItself(reviewDir);
  hear(reviewDir, session.pid);
  updateFile(path.join(dirOf(reviewDir), ASKED), () => `${JSON.stringify(session)}\n`);
}

// What was said has been given to a session (its process, or null), if it is still `at`.
export const hear = (reviewDir, pid = null, at = null) => (readCompletion(reviewDir) ? change(reviewDir, (was) => (was && !was.received && (at === null || was.at === at) ? { ...was, heard: { at: new Date().toISOString(), pid } } : undefined)) : null);

// The session that last asked for the review, or null.
export function whoAsked(reviewDir) {
  try {
    const s = JSON.parse(readFileSync(path.join(dirOf(reviewDir), ASKED), 'utf8'));
    return isObject(s) ? s : null;
  } catch {
    return null;
  }
}

// Whether a `wait` is running for the folder, in a session that is still
// there. One whose file doesn't name its session's process (`owner`, null
// when it has none) is from before that was noted, and doesn't count.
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
      const file = path.join(dirOf(reviewDir), name);
      const { owner } = JSON.parse(readFileSync(file, 'utf8'));
      if (owner === undefined || (owner !== null && !alive(owner))) return false;
      return now - statSync(file).mtimeMs < WAIT_FRESH_MS;
    } catch {
      return false;
    }
  });
}

// The line `wait` and `watch` print.
export const completeLine = ({ at, reviewer }) => `COMPLETE ${JSON.stringify({ at, reviewer })}`;

// Waits until the reviewer has said the review is complete and nobody has
// acknowledged it yet, which may be so already. Resolves to it, or to null
// when `signal` aborts or the session it was started from has gone.
export async function waitForCompletion(reviewDir, { pollMs = WAIT_POLL_MS, beatMs = WAIT_BEAT_MS, signal, session = sessionOf } = {}) {
  ignoreItself(reviewDir);
  if (readCompletion(reviewDir)?.received) change(reviewDir, (was) => (was?.received ? null : undefined));
  const dir = dirOf(reviewDir);
  const mine = path.join(dir, `waiting-${process.pid}.json`);
  for (const name of readdirSync(dir)) { // those of waits that were killed
    const pid = Number(WAITING.exec(name)?.[1]);
    if (pid && !alive(pid)) rmSync(path.join(dir, name), { force: true });
  }
  const mySession = session();
  const owner = mySession?.pid ?? null;
  let gone = false; // looked at in full at each beat, and whether its process is there each time
  const orphaned = () => { gone ||= owner !== null && !alive(owner); return gone; };
  let asked = null;
  const beat = () => {
    gone ||= sessionGone(mySession);
    if (orphaned()) return;
    try {
      const at = session();
      const who = JSON.stringify(at); // looked at again: Remote Control may be turned on meanwhile
      if (who !== asked) {
        attend(reviewDir, at);
        asked = who;
      }
    } catch {} // the session can't be told, and the wait goes on
    try {
      if (existsSync(mine)) utimesSync(mine, new Date(), new Date());
      else writeFileSync(mine, `${JSON.stringify({ pid: process.pid, owner, started: new Date().toISOString() })}\n`);
    } catch {} // the page says nobody is listening, and the wait goes on
  };
  const bye = () => rmSync(mine, { force: true });
  beat();
  process.once('exit', bye);
  const beating = setInterval(beat, beatMs);
  try {
    while (!signal?.aborted && !orphaned()) {
      const c = readCompletion(reviewDir);
      if (c && !c.received) {
        try {
          hear(reviewDir, owner, c.at);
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

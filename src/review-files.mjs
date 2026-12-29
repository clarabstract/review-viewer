// The review server's two working files, review/answers.yaml and
// review/questions.yaml (and seen.yaml), and the reviewer's ticks, a record
// in review/ticks.yaml: reading, checking, and changing them
// under a lock, so the server and the commands can't lose each other's writes.
// See references/review-answers-format.md.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Document, parse } from 'yaml';
import { ADDRESS_FIELDS, addressOf, findTarget, targetId } from './review-address.mjs';
import { updateFile, writeFileAtomically } from './file-update.mjs';
import { isObject } from './util.mjs';

export const ANSWERS = 'answers.yaml';
export const QUESTIONS = 'questions.yaml';
export const SEEN = 'seen.yaml';
export const VERDICTS = ['accept', 'overrule'];
export const STATUSES = ['open', 'answered'];
const MAX_TEXT = 8000;

export class FileError extends Error {}

const HEADER = {
  [ANSWERS]: ' The reviewer\'s answers, written by the review server and the outcome command.\n Write an outcome with\n node scripts/review-server.mjs outcome <solution folder> (--note|--on|--at|--finding) <target> --text "..."',
  [QUESTIONS]: ' Questions from the review page, and the planner\'s replies.\n Working file: never check it in. Reply with\n node scripts/review-server.mjs reply <solution folder> <id> --text "..."',
};

// ---- Writing ---------------------------------------------------------------

// Replaces a file whole, so a reader never sees half of it (file-update.mjs).
// For a file another process may also change, use updateFile or one of the
// update functions below instead: they hold the file's lock while they read
// it afresh and write the change.
export const atomicWrite = writeFileAtomically;

const listText = (name, key, list) => {
  const doc = new Document({ [key]: list });
  doc.commentBefore = HEADER[name];
  return doc.toString({ lineWidth: 70 });
};

// Replaces the whole list, under the file's lock. To change it, use
// updateAnswers or updateQuestions, which apply the change to the list as it
// is on disk when the lock is taken.
function writeList(reviewDir, name, key, list) {
  updateFile(path.join(reviewDir, name), () => listText(name, key, list));
}

// Locks the file, reads its list afresh and calls fn(list); a list fn returns
// is written in its place (the same list, or undefined, writes nothing).
// Returns the list as it now stands. A file that can't be read is left alone:
// the FileError from reading it is thrown, with `unreadable` set.
function updateList(reviewDir, name, key, fn) {
  const file = path.join(reviewDir, name);
  let now;
  updateFile(file, (text) => {
    let list;
    try {
      list = parseList(text, file, key);
    } catch (e) {
      if (e instanceof FileError) e.unreadable = true;
      throw e;
    }
    const next = fn(list);
    if (next === undefined || next === list) {
      now = list;
      return undefined;
    }
    now = next;
    return listText(name, key, next);
  });
  return now;
}

export const writeAnswers = (reviewDir, entries) => writeList(reviewDir, ANSWERS, 'answers', entries);
export const writeQuestions = (reviewDir, questions) => writeList(reviewDir, QUESTIONS, 'questions', questions);
export const updateAnswers = (reviewDir, fn) => updateList(reviewDir, ANSWERS, 'answers', fn);
export const updateQuestions = (reviewDir, fn) => updateList(reviewDir, QUESTIONS, 'questions', fn);

// ---- What each reviewer has read -------------------------------------------
// review/seen.yaml: for each reviewer, which replies and outcomes they have
// opened (the page's "new" badges), so every device of theirs agrees.
//   seen:
//     clara:
//       q3: "2026-12-11T01:02:03.000Z"   # the reply's time the reviewer last read
// Unlike answers.yaml it is not applied and deleted by the planner. Keys are
// question ids or "o:<target>"; values are the time (or "yes") that was read.

const MAX_SEEN = 5000;
const SEEN_KEY = /^(?:[\w.:@/-]{1,300}|o:(?:note|on|at|finding):[^\x00-\x1f\x7f]{1,280})$/; // an item's key may have spaces
export const NO_REVIEWER = '_';

export function readSeen(reviewDir) {
  const file = path.join(reviewDir, SEEN);
  return parseSeen(existsSync(file) ? readFileSync(file, 'utf8') : null, file);
}

function parseSeen(text, file) {
  if (text === null) return {};
  let doc;
  try {
    doc = parse(text);
  } catch (e) {
    throw new FileError(`Cannot parse ${file}: ${String(e.message).split('\n')[0]}`);
  }
  if (doc === null || doc === undefined) return {};
  if (!isObject(doc) || !(doc.seen === undefined || doc.seen === null || isObject(doc.seen))) throw new FileError(`${file} should be a mapping with a mapping under "seen"`);
  return doc.seen ?? {};
}

// Checks the marks a page sends ({ id: what was read }) and returns them as stored.
export function checkSeenMarks(raw) {
  if (!isObject(raw)) throw new FileError('marks must be a mapping');
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!SEEN_KEY.test(k)) throw new FileError(`"${k.slice(0, 40)}" is not something that can be marked read`);
    if (typeof v !== 'string' || !v || v.length > 64) throw new FileError(`the mark for ${k} must be short text`);
    out[k] = v;
  }
  return out;
}

// Adds marks for one reviewer to the file as it is on disk, under its lock.
// Returns { mine, all }: what is now stored for them, and for everyone.
export function addSeen(reviewDir, reviewer, marks) {
  const file = path.join(reviewDir, SEEN);
  let out;
  updateFile(file, (text) => {
    const all = parseSeen(text, file);
    const mine = { ...(isObject(all[reviewer]) ? all[reviewer] : {}), ...marks };
    if (Object.keys(mine).length > MAX_SEEN) throw new FileError(`more than ${MAX_SEEN} marks for one reviewer`);
    out = { mine, all: { ...all, [reviewer]: mine } };
    const doc = new Document({ seen: out.all });
    doc.commentBefore = ' Which replies and outcomes each reviewer has read, kept by the review server so\n every device shows the same "new" badges. Never check it in.';
    return doc.toString({ lineWidth: 70 });
  });
  return out;
}

// ---- Reading ---------------------------------------------------------------

// A missing file is an empty list. A file that isn't YAML, or has no list
// under its key, is an error: overwriting it would lose what's in it.
function readList(reviewDir, name, key) {
  const file = path.join(reviewDir, name);
  return parseList(existsSync(file) ? readFileSync(file, 'utf8') : null, file, key);
}

function parseList(text, file, key) {
  if (text === null) return [];
  let doc;
  try {
    doc = parse(text);
  } catch (e) {
    throw new FileError(`Cannot parse ${file}: ${String(e.message).split('\n')[0]}`);
  }
  if (doc === null || doc === undefined) return [];
  if (!isObject(doc) || !(doc[key] === undefined || doc[key] === null || Array.isArray(doc[key]))) {
    throw new FileError(`${file} should be a mapping with a list under "${key}"`);
  }
  return doc[key] ?? [];
}

export const readAnswers = (reviewDir) => readList(reviewDir, ANSWERS, 'answers');
export const readQuestions = (reviewDir) => readList(reviewDir, QUESTIONS, 'questions');

// ---- Ticks -------------------------------------------------------------------
// review/ticks.yaml: the reviewer's "cases checked" ticks, one entry per item,
//   ticks:
//     - on: requirements.auth.valid-token
//       cases: reviewed
//       reviewed-hash: 4gitJDxBLrw3UyVv   # what the tick covers, as it read then
// A record, kept for good: unlike answers.yaml, which the agent applies and
// may delete, nothing removes a tick but the reviewer taking it back (or the
// server, once the plan has no item for it: dropGoneTicks). The
// server and the page see one list, the answers with their ticks joined in
// (joinTicks); a save is split back into the two files (splitTicks).
// Ticks saved before this file existed are in answers.yaml; moveTicks moves
// them here, once, the first time the server reads the files.

export const TICKS = 'ticks.yaml';
// what of an entry is its tick
export const TICK_FIELDS = ['cases', 'reviewed-hash'];
HEADER[TICKS] = ' The reviewer\'s "cases checked" ticks, written by the review server. A record:\n commit it with the review. reviewed-hash is what the tick covers, as it read then.';

export const readTicks = (reviewDir) => readList(reviewDir, TICKS, 'ticks');
export const updateTicks = (reviewDir, fn) => updateList(reviewDir, TICKS, 'ticks', fn);

const hasTick = (e) => isObject(e) && e.cases === 'reviewed';
// an entry's tick, as stored in ticks.yaml, or null
export function tickOf(e) {
  if (!hasTick(e)) return null;
  const out = {};
  for (const k of ADDRESS_FIELDS) if (e[k] !== undefined && e[k] !== null) out[k] = e[k];
  for (const k of TICK_FIELDS) if (e[k] !== undefined) out[k] = e[k];
  return out;
}
// an entry without its tick
export function withoutTick(e) {
  if (!isObject(e)) return e;
  const out = { ...e };
  for (const k of TICK_FIELDS) delete out[k];
  return out;
}

// One list: each answer with the tick on the same target joined in, then the
// ticks with no answer, in their file's order.
export function joinTicks(answers, ticks) {
  const byId = new Map();
  for (const t of ticks) if (hasTick(t)) byId.set(targetId(t), t);
  const used = new Set();
  const out = answers.map((a) => {
    if (!isObject(a)) return a;
    const id = targetId(a);
    const t = byId.get(id);
    if (!t) return withoutTick(a); // only ticks.yaml says what is ticked
    used.add(id);
    return { ...withoutTick(a), ...tickOf(t) };
  });
  for (const [id, t] of byId) if (!used.has(id)) out.push(tickOf(t));
  return out;
}

// The joined list split back into the two files' lists: { answers, ticks }.
export function splitTicks(list) {
  const answers = [];
  const ticks = [];
  for (const e of list) {
    if (!isObject(e)) {
      answers.push(e);
      continue;
    }
    const t = tickOf(e);
    if (t) ticks.push(t);
    const rest = withoutTick(e);
    if (hasContent(rest)) answers.push(rest);
  }
  return { answers, ticks };
}

const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Moves ticks saved in answers.yaml (before ticks.yaml existed) into
// ticks.yaml: a tick already there for the same target is kept, the old one
// dropped. Both files under their locks, answers.yaml's first (the order
// changeReview takes them in). Returns how many ticks were moved.
export function moveTicks(reviewDir) {
  if (!existsSync(path.join(reviewDir, ANSWERS))) return 0;
  if (!readAnswers(reviewDir).some(hasTick)) return 0; // the usual case, without taking a lock
  let moved = 0;
  updateAnswers(reviewDir, (list) => {
    const old = list.filter(hasTick);
    if (!old.length) return undefined;
    updateTicks(reviewDir, (ticks) => {
      const have = new Set(ticks.filter(hasTick).map(targetId));
      const add = old.filter((e) => !have.has(targetId(e))).map(tickOf);
      moved = add.length;
      return add.length ? [...ticks, ...add] : undefined;
    });
    return list.map(withoutTick).filter((e) => !isObject(e) || hasContent(e));
  });
  return moved;
}

// Removes from ticks.yaml each tick the plan as it is now can't take: its item
// has gone, or can no longer have its cases checked. The reviewer can't see
// such a tick, nor take it back, so nothing else would ever remove it.
// Returns the ticks removed.
export function dropGoneTicks(reviewDir, targets) {
  if (!existsSync(path.join(reviewDir, TICKS))) return [];
  const fits = (t) => {
    try {
      normalizeAnswer(targets, t);
      return true;
    } catch {
      return false;
    }
  };
  if (readTicks(reviewDir).every((t) => !hasTick(t) || fits(t))) return []; // the usual case, without taking a lock
  let gone = [];
  updateTicks(reviewDir, (ticks) => {
    gone = ticks.filter((t) => hasTick(t) && !fits(t));
    return gone.length ? ticks.filter((t) => !gone.includes(t)) : undefined;
  });
  return gone;
}

// The answers with their ticks joined in, as the server has them.
export const readReview = (reviewDir) => joinTicks(readAnswers(reviewDir), readTicks(reviewDir));

// Changes the joined list under both files' locks (answers.yaml's, then
// ticks.yaml's): fn gets it as it is on disk and returns the new list (the
// same list, or undefined, to write nothing). Each file is written only if
// its part changed. Returns the joined list as it now stands.
export function updateReview(reviewDir, fn) {
  let now;
  updateAnswers(reviewDir, (answers) => {
    let nextAnswers;
    updateTicks(reviewDir, (ticks) => {
      const joined = joinTicks(answers, ticks);
      const next = fn(joined);
      if (next === undefined || next === joined) {
        now = joined;
        return undefined;
      }
      now = next;
      const split = splitTicks(next);
      if (!sameList(split.answers, answers)) nextAnswers = split.answers;
      return sameList(split.ticks, ticks) ? undefined : split.ticks;
    });
    return nextAnswers;
  });
  return now;
}

// ---- Checking --------------------------------------------------------------

const cleanText = (v, field) => {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new FileError(`${field} must be text`);
  const t = v.replace(/\r\n?/g, '\n').trim();
  if (t.length > MAX_TEXT) throw new FileError(`${field} is longer than ${MAX_TEXT} characters`);
  return t || undefined;
};

// Fields only the planner writes, with the outcome command. outcomeTree is
// what the server's state adds; a page that sends an entry back with it is
// not refused.
export const PLANNER_FIELDS = ['outcome', 'resolved', 'outcomeTree', 'status'];
// What an outcome on a finding says became of it (--status): fixed or moot
// finish the finding; logged leaves it as it is, on record in logged-findings.yaml, and
// finishes only one rated Skip for low impact (select-review.mjs); not-fixed, or no status, leaves it to the reviewer.
// `answered` isn't given: it is stored for an outcome that only replies to what
// the reviewer wrote there (see the outcome command), and leaves the finding as it stood.
export const OUTCOME_STATUSES = ['fixed', 'moot', 'logged', 'not-fixed'];
export const ANSWERED = 'answered';
// Written only by the server, when the reviewer records a proposed answer
// (see recordProposal), or as what a record on a finding was made of (see
// finding-records.mjs), or the words an outcome answers (wordsSum); a page that sends it back is not refused, and not
// believed either.
export const SERVER_FIELDS = ['proposed-by', 'reviewed-hash', 'verdict-of', 'verdict-at', 'outcome-of', 'factors-of', 'comment-of', 'back-of', 'words-of'];
// Worked out by the server for the page (see casesState and markOutdated), never stored; a
// page that sends an entry back with it is not refused.
export const DERIVED_FIELDS = ['casesChanged', 'outdated'];
// The reviewer's attention corrections ({ impact: medium }), written only
// through the server's factors action (POST /api/factors), which checks them
// against the ratings; a save from the page carries them over (see carryOutcome).
// `decision` is a told decision recorded from the attention popup ({ quote,
// date, how: found | typed }), written only by the server (POST /api/decided).
export const ATTENTION_FIELDS = ['factors', 'decision'];

// Checks one entry against the plan as it is now (its targets; see
// review-address.mjs) and returns it in its stored
// form: the target written canonically, empty fields left out. Throws a
// FileError saying what's wrong.
export function normalizeAnswer(targets, raw) {
  if (!isObject(raw)) throw new FileError('an answer must be a mapping');
  const found = findTarget(targets, raw);
  if (found.error) throw new FileError(found.error);
  // `keeps`: what it no longer asks for but may still have on file, which a save sends back with the rest
  const allowed = [...found.target.accepts, ...(found.target.keeps ?? [])];
  // the planner's outcome is never taken from here: the server carries it over (see carryOutcome)
  const fieldsIn = Object.keys(raw).filter((k) => ![...ADDRESS_FIELDS, ...PLANNER_FIELDS, ...SERVER_FIELDS, ...DERIVED_FIELDS, ...ATTENTION_FIELDS].includes(k));
  for (const k of fieldsIn) {
    if (!allowed.includes(k)) {
      throw new FileError(`${k} is not something an answer on ${found.target.what} can hold (it can hold ${allowed.join(', ')})`);
    }
  }
  const out = addressOf(found);
  if (raw.verdict !== undefined && raw.verdict !== null) {
    if (!VERDICTS.includes(raw.verdict)) throw new FileError('verdict must be accept or overrule');
    out.verdict = raw.verdict;
  }
  const answer = cleanText(raw.answer, 'answer');
  if (answer) out.answer = answer;
  if (raw.cases !== undefined && raw.cases !== null) {
    if (raw.cases !== 'reviewed') throw new FileError('cases can only be reviewed');
    out.cases = 'reviewed';
  }
  if (raw.missing !== undefined && raw.missing !== null) {
    if (!Array.isArray(raw.missing)) throw new FileError('missing must be a list of text');
    if (raw.missing.length > 100) throw new FileError('missing holds at most 100 cases');
    const list = raw.missing.map((x, i) => cleanText(x, `missing[${i}]`)).filter(Boolean);
    if (list.length) out.missing = list;
  }
  const comment = cleanText(raw.comment, 'comment');
  if (comment) out.comment = comment;
  return out;
}

const hasContent = (e) => Object.keys(e).some((k) => !ADDRESS_FIELDS.includes(k));

// Puts one answer into the list: replaces the entry with the same target, or
// adds it at the end. An answer with nothing in it removes the entry.
export function setAnswer(entries, entry) {
  const id = targetId(entry);
  const i = entries.findIndex((e) => isObject(e) && targetId(e) === id);
  const next = entries.slice();
  if (!hasContent(entry)) {
    if (i >= 0) next.splice(i, 1);
  } else if (i >= 0) next[i] = entry;
  else next.push(entry);
  return next;
}

// What a save from the page sets on an entry (normalizeAnswer); every other
// field on file is someone else's.
const PAGE_FIELDS = ['verdict', 'answer', 'cases', 'missing', 'comment'];

// A save from the page never drops the planner's outcome, the reviewer's
// factor corrections or told decision, or any field it doesn't know (one a
// newer server or the planner wrote): they are copied over from the entry
// on file for the same target. Server and derived fields are handled by
// their own steps.
export function carryOutcome(entries, entry) {
  const id = targetId(entry);
  const old = entries.find((e) => isObject(e) && targetId(e) === id);
  if (!old) return entry;
  const out = { ...entry };
  if (typeof old.outcome === 'string') out.outcome = old.outcome;
  if (typeof old.resolved === 'string') out.resolved = old.resolved;
  if (typeof old.status === 'string') out.status = old.status;
  if (typeof old['words-of'] === 'string') out['words-of'] = old['words-of']; // of the outcome, not of what is saved now
  for (const k of ATTENTION_FIELDS) {
    if (isObject(old[k])) out[k] = old[k];
    else delete out[k];
  }
  const handled = [...ADDRESS_FIELDS, ...PAGE_FIELDS, ...PLANNER_FIELDS, ...SERVER_FIELDS, ...DERIVED_FIELDS, ...ATTENTION_FIELDS];
  for (const [k, v] of Object.entries(old)) if (!handled.includes(k) && !(k in out)) out[k] = v;
  return out;
}

// A save from the page keeps the entry's proposed-by only while the verdict,
// answer and comment are what the proposal recorded; any change to them
// makes it the reviewer's own, and the marker goes.
export function carryProposedBy(entries, entry) {
  const id = targetId(entry);
  const old = entries.find((e) => isObject(e) && targetId(e) === id);
  const out = { ...entry };
  delete out['proposed-by'];
  if (old && typeof old['proposed-by'] === 'string' && PROPOSAL_FIELDS.every((k) => (old[k] ?? '') === (out[k] ?? ''))) out['proposed-by'] = old['proposed-by'];
  return out;
}

// ---- Dismissals -----------------------------------------------------------------
// review/dismissals.yaml: each finding the reviewer dismissed on the page, with
// the sum of the wording they dismissed. The answer in answers.yaml is what
// counts; this only says that there was one, so that an edit that loses it
// makes the finding wait (keptDismissals and findingJudge in finding-records.mjs).
export const DISMISSALS = 'dismissals.yaml';
HEADER[DISMISSALS] = ' The findings the reviewer dismissed, kept by the review server so that a\n dismissal lost from answers.yaml is noticed. Never edit it or check it in.';
// The server writes the list even when there is none in it, so a file without
// one, or with an entry that isn't one, was emptied or damaged: a FileError.
const SUM = /^[\w-]{16}$/; // a sum cut short was damaged too (contentHash)
function parseDismissals(text) {
  let list = [];
  let wrong = null;
  try {
    if (text !== null) list = parse(text)?.dismissals;
    if (!Array.isArray(list)) wrong = 'it has no list of dismissals';
    else if (!list.every((d) => isObject(d) && d.finding != null && SUM.test(d['verdict-of']))) wrong = 'an entry in it isn\u2019t a dismissal';
  } catch (e) {
    wrong = String(e.message).split('\n')[0];
  }
  if (wrong) throw new FileError(`${wrong}, so it was emptied or damaged, and what the reviewer dismissed can\u2019t be told. The review server puts it right when it next starts on this folder, or saves an answer`);
  return list;
}
const dismissalsText = (reviewDir) => {
  const file = path.join(reviewDir, DISMISSALS);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
};
// ---- Logged findings --------------------------------------------------------------
// review/logged-findings.yaml: what was found and left as it is (outcome
// --status logged), since findings.yaml is replaced by the next review run.
// Nobody is asked to read it. Never checked in: it says what is still wrong.
export const LOGGED = 'logged-findings.yaml';
HEADER[LOGGED] = ' Findings left as they are because they do little harm, written by the outcome\n command. Nothing waits on them. Never check it in.';
// `said`: the finding's wording; `of`: its sum. One given again replaces the one there.
export const logFinding = (reviewDir, { finding, of, said, why, now = new Date() }) => updateList(reviewDir, LOGGED, 'findings', (list) => {
  const isIt = (e) => isObject(e) && e.finding === finding && e.of === of;
  // what else was written on it stays, such as when it was offered to the reviewer
  return [...list.filter((e) => !isIt(e)), { ...list.find(isIt), finding, logged: now.toISOString(), why, said, of }];
});
// takes it out again: it was fixed after all, or handed to the reviewer
export const unlogFinding = (reviewDir, { finding, of }) => (existsSync(path.join(reviewDir, LOGGED)) ? updateList(reviewDir, LOGGED, 'findings', (list) => {
  const left = list.filter((e) => !(isObject(e) && e.finding === finding && e.of === of));
  return left.length === list.length ? list : left;
}) : undefined);

export const readDismissals = (reviewDir) => parseDismissals(dismissalsText(reviewDir));
// Changes the list under the file's lock: fn gets it as it is on disk, or as
// rebuild(text) gives it when there is no file (text is null) or it is damaged. Returns the list as it now stands.
export function updateDismissals(reviewDir, fn, rebuild) {
  let now;
  updateFile(path.join(reviewDir, DISMISSALS), (text) => {
    let list = null;
    try { list = text === null ? null : parseDismissals(text); } catch {}
    now = fn(list ?? rebuild(text));
    return now === list || (text === null && !now.length) ? undefined : listText(DISMISSALS, 'dismissals', now);
  });
  return now;
}

// ---- What was reviewed ------------------------------------------------------
// A "cases: reviewed" tick is for the item as it read then. The server stores
// a hash of what the tick covers (the target's `reviewed`) with the tick
// (reviewed-hash), and a tick whose hash no longer matches doesn't count: the
// page shows the cases as changed since review, and asks for them again.

// The hash of a value, as stored for what was reviewed or proposed against.
export const contentHash = (v) => hash16(JSON.stringify(v));

// The hash a tick on `on` records now, or null when nothing there can be reviewed.
function reviewedHash(targets, on) {
  const t = on == null ? null : targets.items.find((x) => x.on === on);
  return t && t.reviewed !== undefined ? contentHash(t.reviewed) : null;
}

// A save from the page: `fresh` (the reviewer ticked the box just now, on the
// page as the server has it) records the hash of the item as it is.
// Otherwise the hash on file is kept while the tick stays, so saving a
// comment or a missing case never makes an old tick current.
export function stampReviewed(targets, entries, entry, { fresh = false } = {}) {
  const out = { ...entry };
  delete out['reviewed-hash'];
  if (out.cases !== 'reviewed' || out.on == null) return out;
  if (fresh) {
    const h = reviewedHash(targets, out.on);
    if (h) out['reviewed-hash'] = h;
    return out;
  }
  const old = entries.find((e) => isObject(e) && targetId(e) === targetId(out));
  if (old && old.cases === 'reviewed' && typeof old['reviewed-hash'] === 'string') out['reviewed-hash'] = old['reviewed-hash'];
  return out;
}

// null when the entry has no tick or the tick is for the item as it is now;
// 'changed' when what it covers changed since; 'unrecorded' when the tick
// was saved before the page recorded what was reviewed.
export function casesState(targets, entry) {
  if (!isObject(entry) || entry.cases !== 'reviewed' || entry.on == null) return null;
  const now = reviewedHash(targets, entry.on);
  if (!now) return null; // the item is gone: staleAnswers reports it
  if (typeof entry['reviewed-hash'] !== 'string') return 'unrecorded';
  return entry['reviewed-hash'] === now ? null : 'changed';
}

// The sum of what the reviewer wrote on an entry: the comment, the answer, the
// missing cases and a decision they typed, in that order, each null when it
// isn't there. null when they wrote nothing. An outcome keeps it as `words-of`,
// so whoever commits the answers can tell words changed since from the ones it
// answers; an outcome without it is from before v0.44.0, or didn't answer them.
export function wordsSum(entry) {
  const words = [entry?.comment ?? null, entry?.answer ?? null, entry?.missing ?? null, entry?.decision?.how === 'typed' ? entry.decision.quote ?? null : null];
  return words.every((w) => w === null) ? null : contentHash(words);
}

// Writes the planner's outcome on an entry, found by its address as stored
// (so an entry whose item the planner has since removed can still get one),
// else by the address resolved against the plan. With no entry yet, one is
// added holding only the outcome. `address` is { note } | { on } | { at }.
// `targets` may be null when the plan can't be read; then only an address
// already in the file works. `status` (OUTCOME_STATUSES, findings only) says
// what became of a finding; a new outcome without one drops an earlier one.
// `reply(entry)`: for one without, the status it has as an answer to the
// reviewer's comment, or null (replyStatus in finding-records.mjs).
// `answers(entry)`: whether it answers what the reviewer wrote there. If not,
// the entry keeps the `words-of` it had.
export function setOutcome(entries, address, text, { targets = null, now = new Date(), status, reply = null, answers = () => true } = {}) {
  const named = ADDRESS_FIELDS.filter((f) => address[f] !== undefined && address[f] !== null);
  if (named.length !== 1) throw new FileError('name exactly one of --note, --on, --at and --finding');
  const outcome = cleanText(text, 'the outcome');
  if (!outcome) throw new FileError('the outcome is empty');
  if (status !== undefined && status !== null) {
    if (address.finding === undefined || address.finding === null) throw new FileError('--status is only for an outcome on a finding');
    if (!OUTCOME_STATUSES.includes(status)) throw new FileError(`--status must be one of ${OUTCOME_STATUSES.join(', ')}`);
  }
  let i = entries.findIndex((e) => isObject(e) && targetId(e) === targetId(address));
  let key = address;
  if (i < 0) {
    if (!targets) throw new FileError(`answers.yaml has no entry for ${targetId(address)}, and the plan can't be read to find it`);
    const found = findTarget(targets, address);
    if (found.error) throw new FileError(`answers.yaml has no entry for ${targetId(address)}, and ${found.error}`);
    key = addressOf(found);
    i = entries.findIndex((e) => isObject(e) && targetId(e) === targetId(key));
  }
  const next = entries.slice();
  const { status: _old, ...base } = i >= 0 ? entries[i] : key;
  const becomes = status || (reply?.(i >= 0 ? entries[i] : key) ?? null);
  const entry = { ...base, outcome, resolved: now.toISOString(), ...(becomes ? { status: becomes } : {}) };
  if (answers(entry)) {
    const sum = wordsSum(entry);
    if (sum) entry['words-of'] = sum;
    else delete entry['words-of'];
  }
  if (i >= 0) next[i] = entry;
  else next.push(entry);
  return { entries: next, entry };
}

// Entries that no longer fit the plan: their target is gone, or they hold a
// field it can't take (a note that changed kind). They stay in the file.
export function staleAnswers(targets, entries) {
  const out = [];
  for (const e of entries) {
    try {
      normalizeAnswer(targets, e);
    } catch (err) {
      out.push({ entry: e, reason: err.message });
    }
  }
  return out;
}

export function staleQuestions(targets, questions) {
  return questions
    .filter((q) => isObject(q))
    .map((q) => ({ q, found: findTarget(targets, { note: q.note, on: q.on, at: q.at, finding: q.finding }) }))
    .filter((x) => x.found.error)
    .map((x) => ({ id: x.q.id, reason: x.found.error }));
}

// ---- Questions -------------------------------------------------------------

export function nextQuestionId(questions) {
  const n = Math.max(0, ...questions.map((q) => Number(/^q(\d+)$/.exec(isObject(q) ? String(q.id) : '')?.[1] ?? 0)));
  return `q${n + 1}`;
}

// The kinds of question the server asks for the reviewer, besides a plain one:
//   find-decision  "find where I decided this" (the attention popup's
//                  "already decided" corrected to yes); its answer proposes a quote
export const QUESTION_KINDS = ['find-decision'];

export function newQuestion(targets, raw, questions, now = new Date(), { kind = null } = {}) {
  if (!isObject(raw)) throw new FileError('a question must be a mapping');
  if (kind !== null && !QUESTION_KINDS.includes(kind)) throw new FileError(`there is no question kind ${kind}`);
  for (const k of Object.keys(raw)) if (![...ADDRESS_FIELDS, 'text'].includes(k)) throw new FileError(`a question has no field ${k}`);
  const found = findTarget(targets, raw);
  if (found.error) throw new FileError(found.error);
  const text = cleanText(raw.text, 'text');
  if (!text) throw new FileError('a question needs text');
  const q = { id: nextQuestionId(questions), ...addressOf(found), ...(kind ? { kind } : {}) };
  Object.assign(q, { text, asked: now.toISOString(), status: 'open' });
  return { question: q, target: found };
}

// The one stdout line that wakes a watching agent: the question's address,
// what the target adds of itself (its info), its name and the text.
export function questionLine(q, found) {
  const t = found.target;
  const info = { id: q.id, ...addressIn(q), ...(q.kind ? { kind: q.kind } : {}), ...(t.info ?? {}) };
  info.name = t.name;
  info.text = q.text;
  return `QUESTION ${JSON.stringify(info)}`;
}

// A reply replaces the one before it, and its proposal (or the lack of one)
// replaces the earlier proposal. `proposal` is as checkProposal returns it;
// `dropped` says why a proposal that came with the reply was left out.
export function addReply(questions, id, text, now = new Date(), { proposal = null, dropped = null } = {}) {
  const i = questions.findIndex((q) => isObject(q) && q.id === id);
  if (i < 0) throw new FileError(`there is no question ${id}`);
  const reply = cleanText(text, 'the reply');
  if (!reply) throw new FileError('the reply is empty');
  const next = questions.slice();
  const q = { ...questions[i], status: 'answered', reply, replied: now.toISOString() };
  delete q.proposal;
  delete q['proposal-dropped'];
  if (proposal) q.proposal = proposal;
  if (dropped) q['proposal-dropped'] = dropped;
  next[i] = q;
  return next;
}

// ---- Proposed answers --------------------------------------------------------
// A reply may carry one proposal: what the reviewer could record on a note or
// item with one click. Nothing here records it; see recordProposal.

export const PROPOSAL_FIELDS = ['verdict', 'answer', 'comment'];
// controls and the characters that make text show other than it is stored
// (bidirectional overrides and isolates, the directional marks)
const HIDDEN_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/;
const hash16 = (s) => createHash('sha256').update(s).digest('base64url').slice(0, 16);
const entryAt = (entries, id) => entries.find((e) => isObject(e) && targetId(e) === id);
const addressIn = (x) => Object.fromEntries(ADDRESS_FIELDS.filter((k) => x[k] !== undefined && x[k] !== null).map((k) => [k, x[k]]));

// What the target says (its `wording`), so a proposal can tell it was
// reworded since. Only targets with wording have one.
export function targetHash(found) {
  return found.target.wording !== undefined ? contentHash(found.target.wording) : null;
}
// What is recorded now in the fields a proposal would set
const recordedOf = (entry, keys) => Object.fromEntries(keys.filter((k) => entry && typeof entry[k] === 'string' && entry[k]).map((k) => [k, entry[k]]));
export const recordedHash = (entry, keys) => hash16(JSON.stringify(recordedOf(entry, keys)));

// Checks a proposal for question `q` like reviewer input, against the plan
// and the answers as they are now, and returns it in its stored form: the
// target written canonically, the fields, and the two hashes that later tell
// whether it is out of date. `raw` is { note?, verdict?, answer?, comment? };
// without `note` the target is the question's own. Throws a FileError.
export function checkProposal(targets, q, raw, answers) {
  if (!isObject(raw)) throw new FileError('a proposal must be a mapping');
  if (isObject(q) && q.kind === 'find-decision') return checkDecisionProposal(targets, q, raw);
  if (raw.quote !== undefined || raw.date !== undefined) throw new FileError('a quote is proposed only in reply to a find-decision question');
  for (const k of Object.keys(raw)) if (!['note', ...PROPOSAL_FIELDS].includes(k)) throw new FileError(`a proposal has no field ${k}`);
  const found = findTarget(targets, raw.note !== undefined && raw.note !== null ? { note: raw.note } : addressIn(q));
  if (found.error) throw new FileError(`the proposal's target: ${found.error}`);
  const fields = {};
  for (const k of PROPOSAL_FIELDS) {
    if (raw[k] === undefined || raw[k] === null || raw[k] === '') continue;
    if (k === 'verdict') {
      if (!VERDICTS.includes(raw.verdict)) throw new FileError('the proposal: verdict must be accept or overrule');
      fields.verdict = raw.verdict;
      continue;
    }
    const t = cleanText(raw[k], `the proposal's ${k}`);
    if (!t) continue;
    if (HIDDEN_CHARS.test(t)) throw new FileError(`the proposal's ${k} holds control or text-direction characters, which would show other than it is stored`);
    fields[k] = t;
  }
  const keys = Object.keys(fields);
  const shapes = [['verdict'], ['verdict', 'comment'], ['answer'], ['comment']];
  if (!shapes.some((s) => s.length === keys.length && s.every((k) => keys.includes(k)))) {
    throw new FileError('a proposal holds a verdict (with or without a comment), an answer, or a comment, and nothing else');
  }
  const address = addressOf(found);
  try {
    normalizeAnswer(targets, { ...address, ...fields });
  } catch (e) {
    throw new FileError(`the proposal: ${e.message}`);
  }
  const th = targetHash(found);
  return { ...address, ...fields, ...(th ? { 'target-hash': th } : {}), 'recorded-hash': recordedHash(entryAt(answers, targetId(address)), keys) };
}

// ---- A proposed decision ------------------------------------------------------
// The reply to a find-decision question may propose where the reviewer
// decided the item: { quote, date? }, the reviewer's own words and the day
// they said them. Using it records a told decision (see the server's
// POST /api/decided); nothing here writes one.

export const DECISION_FIELDS = ['quote', 'date'];
export const MAX_QUOTE = 400;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// A told decision's quote and date, checked: one paragraph, at most
// MAX_QUOTE characters, nothing that shows other than it is stored.
export function checkDecision(raw, what = 'the decision') {
  if (!isObject(raw)) throw new FileError(`${what} must be a mapping`);
  const quote = cleanText(raw.quote, `${what}'s quote`);
  if (!quote) throw new FileError(`${what} needs a quote: the words that decided it`);
  if (quote.length > MAX_QUOTE) throw new FileError(`${what}'s quote is longer than ${MAX_QUOTE} characters: keep the words that carry the decision`);
  if (/\n\s*\n/.test(quote)) throw new FileError(`${what}'s quote is more than one paragraph`);
  if (HIDDEN_CHARS.test(quote)) throw new FileError(`${what}'s quote holds control or text-direction characters, which would show other than it is stored`);
  const out = { quote };
  if (raw.date !== undefined && raw.date !== null && raw.date !== '') {
    if (typeof raw.date !== 'string' || !DAY.test(raw.date) || Number.isNaN(Date.parse(raw.date))) throw new FileError(`${what}'s date must be a day, such as 2026-12-02`);
    out.date = raw.date;
  }
  return out;
}

function checkDecisionProposal(targets, q, raw) {
  for (const k of Object.keys(raw)) if (!DECISION_FIELDS.includes(k)) throw new FileError(`a proposed decision has only a quote and a date, not ${k}`);
  const found = findTarget(targets, addressIn(q));
  if (found.error) throw new FileError(`the proposal's target: ${found.error}`);
  return { ...addressOf(found), kind: 'decision', ...checkDecision(raw, 'the proposal') };
}

function decisionView(targets, q, p) {
  const address = addressIn(p);
  const found = findTarget(targets, address);
  const fields = { quote: p.quote, ...(p.date ? { date: p.date } : {}) };
  const view = {
    kind: 'decision',
    fp: hash16(JSON.stringify([q.id, q.replied ?? '', address, fields])),
    target: address,
    targetName: found.error ? targetId(address) : found.target.label ?? found.target.name,
    elsewhere: false,
    fields,
    recorded: {},
  };
  if (p.used) return { ...view, status: 'used', used: p.used };
  if (p.dismissed) return { ...view, status: 'dismissed' };
  if (found.error) return { ...view, status: 'stale', reason: 'what it is on is no longer in the plan', gone: true };
  return { ...view, status: 'open', replace: false };
}

// What the page shows of question q's proposal, or null: the target and its
// name, the fields, what is recorded there now, and a status:
//   open       it can be used (`replace` when something is recorded there)
//   used       recorded from it, and unchanged since
//   changed    recorded from it, then changed by the reviewer
//   dismissed  the reviewer put it aside
//   stale      the target or what is recorded there changed since; `reason`
//              says how, and `gone` that the target is no longer in the plan
// `fp` is a fingerprint of the proposal, which a use must send back, so a
// proposal replaced after the page showed it is never recorded unseen.
export function proposalView(targets, answers, q) {
  const p = isObject(q) ? q.proposal : null;
  if (!isObject(p)) return null;
  if (p.kind === 'decision') return decisionView(targets, q, p);
  const address = addressIn(p);
  const fields = Object.fromEntries(PROPOSAL_FIELDS.filter((k) => typeof p[k] === 'string' && p[k]).map((k) => [k, p[k]]));
  const keys = Object.keys(fields);
  const entry = entryAt(answers, targetId(address)) ?? {};
  const found = findTarget(targets, address);
  const view = {
    fp: hash16(JSON.stringify([q.id, q.replied ?? '', address, fields])),
    target: address,
    targetName: found.error ? targetId(address) : found.kind === 'note' ? `the note “${found.target.name}”` : found.kind === 'finding' ? `the finding “${found.target.name}”` : found.kind === 'item' ? found.target.label ?? found.target.name : found.target.name,
    elsewhere: targetId(address) !== targetId(addressIn(q)),
    fields,
    recorded: recordedOf(entry, keys),
  };
  if (entry['proposed-by'] === q.id && keys.every((k) => entry[k] === fields[k])) return { ...view, status: 'used', used: p.used ?? null };
  if (p.dismissed) return { ...view, status: 'dismissed' };
  if (p.used) return { ...view, status: 'changed', used: p.used };
  const stale = (reason, gone = false) => ({ ...view, status: 'stale', reason, gone });
  if (found.error) return stale(`${found.kind === 'note' || address.note ? 'the note' : 'what'} it is on is no longer in the plan`, true);
  try {
    normalizeAnswer(targets, { ...address, ...fields });
  } catch (e) {
    return stale(`the target changed since: ${e.message}`, true);
  }
  if (p['target-hash'] && p['target-hash'] !== targetHash(found)) return stale('the note has been reworded since');
  if (p['recorded-hash'] !== recordedHash(entry, keys)) return stale('what is recorded there has changed since');
  return { ...view, status: 'open', replace: Object.keys(view.recorded).length > 0 };
}

// The reviewer's click on a proposal. action: use (record it), dismiss, or
// restore (undo a dismiss). `fp` must be the fingerprint the page showed.
// Returns { answers, questions, entry? } to write, or throws a FileError
// (with .conflict when the proposal is out of date or has changed).
export function actOnProposal(targets, answers, questions, { question, action, fp }, now = new Date()) {
  const i = questions.findIndex((q) => isObject(q) && q.id === question);
  const q = i >= 0 ? questions[i] : null;
  const view = q ? proposalView(targets, answers, q) : null;
  if (!view) throw new FileError(`question ${question} has no proposed answer`);
  const conflict = (msg) => Object.assign(new FileError(msg), { conflict: true });
  if (fp !== view.fp) throw conflict('The proposed answer has changed since the page showed it. Read it again first');
  const p = { ...q.proposal };
  if (action === 'dismiss' || action === 'restore') {
    if (view.status === 'used') throw conflict('It has been recorded already');
    if (action === 'dismiss') p.dismissed = now.toISOString();
    else delete p.dismissed;
    const next = questions.slice();
    next[i] = { ...q, proposal: p };
    return { answers, questions: next };
  }
  if (view.status === 'used') return { answers, questions, entry: entryAt(answers, targetId(view.target)) };
  if (view.status === 'dismissed') throw conflict('It was dismissed. Show it again first');
  if (view.status !== 'open') throw conflict(`It is out of date: ${view.reason ?? 'it was recorded, then changed'}. Use Edit first`);
  if (view.kind === 'decision') {
    // recorded by the caller (the told entry and the decided correction): this only marks it used
    p.used = now.toISOString();
    const next = questions.slice();
    next[i] = { ...q, proposal: p };
    return { answers, questions: next, decision: { target: view.target, ...view.fields, question: q.id } };
  }
  const old = entryAt(answers, targetId(view.target));
  const entry = { ...stampReviewed(targets, answers, carryOutcome(answers, normalizeAnswer(targets, { ...(old ?? view.target), ...view.fields }))), 'proposed-by': q.id };
  p.used = now.toISOString();
  const next = questions.slice();
  next[i] = { ...q, proposal: p };
  return { answers: setAnswer(answers, entry), questions: next, entry };
}

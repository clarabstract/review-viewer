// Who the review is for: the reviewers root (a folder of reviewer folders,
// each with profile.md and calibration.jsonl, as the attention-rater skill
// lays them out) and the reviewer's name, and the reviewer settings the
// review page shows.
//
// Nothing here defaults to a path on anyone's machine. Each setting comes
// from, in order: the command line (--reviewers-root, --reviewer), the
// environment (REVIEWERS_ROOT, REVIEWER), then the settings file, which the
// page writes when the reviewer picks who they are. The reviewer last falls
// back to the one the ratings file was made for.
//
// The settings file is settings.json in this user's config folder for
// review-viewer (env-paths: %APPDATA%\review-viewer\Config on Windows,
// ~/.config/review-viewer on Linux, ~/Library/Preferences/review-viewer on
// macOS), or the file REVIEW_VIEWER_SETTINGS names.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import envPaths from 'env-paths';
import { updateFile, writeFileAtomically as atomicWrite } from './file-update.mjs';
import { isObject } from './util.mjs';

export class ReviewerError extends Error {}

export const NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;
const MAX_PROFILE = 64 * 1024;

export const settingsFile = (env = process.env) =>
  env.REVIEW_VIEWER_SETTINGS || path.join(envPaths('review-viewer', { suffix: '' }).config, 'settings.json');

// The settings file's { reviewersRoot?, reviewer? }; {} when there is none.
export function readSettings(file = settingsFile()) {
  return parseSettings(existsSync(file) ? readFileSync(file, 'utf8') : null, file);
}

function parseSettings(text, file) {
  if (text === null) return {};
  let s;
  try {
    s = JSON.parse(text);
  } catch (e) {
    throw new ReviewerError(`${file} is not JSON: ${e.message}`);
  }
  if (!isObject(s)) throw new ReviewerError(`${file} should hold a JSON object`);
  return s;
}

// Merges `patch` into the settings file as it is on disk, under its lock
// (file-update.mjs); a key set to null goes.
export function writeSettings(patch, file = settingsFile()) {
  let next;
  updateFile(file, (text) => {
    next = { ...parseSettings(text, file), ...patch };
    for (const [k, v] of Object.entries(next)) if (v === null || v === undefined) delete next[k];
    return `${JSON.stringify(next, null, 2)}\n`;
  });
  return next;
}

// { root, rootFrom, reviewer, reviewerFrom }, each from the first place that
// has it: flag, env, settings, then (reviewer only) the ratings file.
// Missing ones are null, with `from` null.
export function resolveReviewer({ flags = {}, env = process.env, settings = null, ratedFor = null } = {}) {
  let s = settings;
  let problem = null;
  if (!s) {
    try {
      s = readSettings(settingsFile(env));
    } catch (e) {
      s = {};
      problem = e.message;
    }
  }
  const pick = (pairs) => {
    for (const [v, from] of pairs) if (typeof v === 'string' && v) return { v, from };
    return { v: null, from: null };
  };
  const root = pick([[flags.reviewersRoot, 'flag'], [env.REVIEWERS_ROOT, 'env'], [s.reviewersRoot, 'settings']]);
  const who = pick([[flags.reviewer, 'flag'], [env.REVIEWER, 'env'], [s.reviewer, 'settings'], [ratedFor, 'ratings']]);
  return { root: root.v ? path.resolve(root.v) : null, rootFrom: root.from, reviewer: who.v, reviewerFrom: who.from, problem };
}

export function checkName(name) {
  if (typeof name !== 'string' || !NAME.test(name)) throw new ReviewerError('a reviewer name is lowercase letters, digits and dashes, such as clara');
  return name;
}

// The reviewer folders under the root, by name.
export function listReviewers(root) {
  if (!root || !existsSync(root)) return [];
  return readdirSync(root).filter((n) => NAME.test(n) && statSync(path.join(root, n)).isDirectory()).sort();
}

const hashOf = (text) => createHash('sha256').update(text).digest('base64url').slice(0, 16);
const profilePath = (root, name) => path.join(root, checkName(name), 'profile.md');

// The reviewer's profile.md: { text, hash }, text null when there is none.
export function readProfile(root, name) {
  const file = profilePath(root, name);
  if (!existsSync(file)) return { text: null, hash: hashOf('') };
  const text = readFileSync(file, 'utf8');
  return { text, hash: hashOf(text) };
}

// Saves profile.md, unless it changed since the page read it (`hash`). The
// check and the write happen under the file's lock, on the file as it is
// then, so a change another process makes in between is refused, not lost.
export function writeProfile(root, name, text, hash) {
  if (typeof text !== 'string') throw new ReviewerError('the profile must be text');
  if (text.length > MAX_PROFILE) throw new ReviewerError(`the profile is longer than ${MAX_PROFILE} characters`);
  const written = updateFile(profilePath(root, name), (before) => {
    if (hash !== hashOf(before ?? '')) throw Object.assign(new ReviewerError('the profile changed since the page read it: reload it first, then make your change again'), { conflict: true });
    return text.replace(/\r\n?/g, '\n');
  });
  return { text: written, hash: hashOf(written ?? '') };
}

// The specialists a profile says decide alone, by name in lower case: the rows
// of its Specialists table whose "Decides alone" begins with yes. "Specialist
// agent: security" is named security.
export function decidesAlone(text) {
  const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const out = new Set();
  let at = null;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line.trim().startsWith('|')) { at = null; continue; }
    const row = cells(line);
    if (!at) {
      const [who, alone] = [/^specialist$/i, /^decides alone$/i].map((re) => row.findIndex((c) => re.test(c)));
      at = { who, alone };
    } else if (at.who >= 0 && at.alone >= 0 && /^yes\b/i.test(row[at.alone] ?? '')) {
      const name = (row[at.who] ?? '').replace(/^specialist agent:\s*/i, '').split(',')[0].trim().toLowerCase();
      if (name) out.add(name);
    }
  }
  return out;
}

// A new reviewer's folder, with a profile to fill in. Leaves an existing one alone.
export function addReviewer(root, name) {
  checkName(name);
  if (!root) throw new ReviewerError('no reviewers folder is set');
  const file = profilePath(root, name);
  if (!existsSync(file)) atomicWrite(file, starterProfile(name));
  return name;
}

export const starterProfile = (name) => `# Reviewer profile: ${name}

Read by the attention rater on every run, together with \`calibration.jsonl\` in this folder. Edit freely.

## Always mine, whatever the specialty (unless I already decided it)

- Functionality: does it do the right thing for the people it's for?
- Usability.
- Product design questions, including the policy half of security items (who may see or do what), unless a specialist below decides alone.

## Specialties (raise reviewer leverage, never make a trivial item worth a look)

-

## Specialists

Items in these areas go to the specialist instead of me. The policy and usability half still comes to me, unless the specialist decides alone: then nothing waits for me. If the specialist can't decide, it comes to me.

| Area | Specialist | Decides alone |
| --- | --- | --- |
`;

// What the calibration log holds, in counts: { total, corrections, misses }
// as the rater's log module summarizes it, or plain counts when the module
// has no summary. null when there is no log.
export function logSummary(root, name, log = null) {
  const file = path.join(root, checkName(name), 'calibration.jsonl');
  if (!existsSync(file)) return null;
  const entries = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      entries.push(JSON.parse(line));
    } catch {} // the rater's own reader reports bad lines; the page only counts
  }
  if (log?.summarize) return log.summarize(entries);
  const count = (kind) => entries.filter((e) => e && e.kind === kind).length;
  return { total: entries.length, corrections: { all: count('correction') }, misses: { all: count('miss') } };
}

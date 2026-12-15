// What each reviewer saw on their last visit, so "Since my last visit" can
// compare with it: review/visits/visits.json keeps, per reviewer, the files
// the page was drawn from when they last opened it, and those of the visit
// before. The text itself is kept, since a spec under review is often not
// committed, or not yet.
//
//   { reviewers: { clara: { seen: <hash>, at, over?, since: { seen: <hash>, at } | null } },
//     versions: { <hash>: { <file>: <text> } } }
//
// `seen` is what their page shows now and `at` when they last did anything on
// it; `since` is what they saw on the visit before, which is what the page
// compares with. A visit ends after VISIT_GAP_MS with nothing done on any of
// their pages. Only opening the page after that starts a new one, so a
// reload, a second tab or another device compares with the same version as
// before, however often. Someone with no visit before this one is compared
// with the first version they saw, once the files have changed.
//
// The folder ignores itself (a .gitignore of its own), so it never shows up
// in the repository of the work under review.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { updateFile } from './file-update.mjs';
import { filesReader } from './readers.mjs';
import { FileError } from './review-files.mjs';
import { isObject } from './util.mjs';

export const VISITS = path.join('visits', 'visits.json');
export const VISIT_GAP_MS = 60 * 60 * 1000;

const fileOf = (reviewDir) => path.join(reviewDir, VISITS);

function parseVisits(text, file) {
  if (text === null) return { reviewers: {}, versions: {} };
  let doc = null;
  try {
    doc = JSON.parse(text);
  } catch {}
  if (!isObject(doc) || !isObject(doc.reviewers) || !isObject(doc.versions)) throw new FileError(`Cannot read ${file}; delete it to start afresh`);
  return doc;
}

// The files a page is drawn from, as { hash, files: { rel: text } }. Line
// endings don't count, since checkout may convert them.
export function versionOf(reader, rels) {
  const files = {};
  for (const rel of [...rels].sort()) files[rel] = reader.read(rel).replace(/\r\n/g, '\n');
  return { hash: createHash('sha256').update(JSON.stringify(files)).digest('base64url').slice(0, 22), files };
}

// Records that the reviewer opened the page drawn from `version` (versionOf),
// or, with none, that they are still at a page they have open. Returns
// { since, changed }: when they were last here before this visit (null: never),
// and whether the files have changed since.
export function recordVisit(reviewDir, reviewer, version = null, now = Date.now()) {
  const file = fileOf(reviewDir);
  let me;
  const ignore = path.join(path.dirname(file), '.gitignore');
  if (!existsSync(ignore)) updateFile(ignore, (text) => text ?? '*\n');
  updateFile(file, (text) => {
    const all = parseVisits(text, file);
    const was = isObject(all.reviewers[reviewer]) ? all.reviewers[reviewer] : null;
    if (!version && !was) return undefined;
    const ended = Boolean(was) && (was.over || now - Date.parse(was.at) > VISIT_GAP_MS);
    me = { ...was, at: new Date(now).toISOString() };
    if (version) {
      if (!was) me.since = null;
      else if (ended || (!was.since && was.seen !== version.hash)) me.since = { seen: was.seen, at: was.at };
      me.seen = version.hash;
      delete me.over;
      all.versions[version.hash] = version.files;
    } else if (ended) me.over = true; // back at a page left open: the next one opened starts a new visit
    all.reviewers[reviewer] = me;
    const used = new Set(Object.values(all.reviewers).flatMap((r) => [r.seen, r.since?.seen]));
    for (const hash of Object.keys(all.versions)) if (!used.has(hash)) delete all.versions[hash];
    return `${JSON.stringify(all, null, 1)}\n`;
  });
  return { since: me?.since?.at ?? null, changed: Boolean(me?.since) && me.since.seen !== me.seen };
}

// A reader (readers.mjs) over what the reviewer saw on the visit before this
// one, naming each file by its place in `dir`, or null when there was none.
export function lastVisitReader(dir, reviewDir, reviewer) {
  const file = fileOf(reviewDir);
  if (!existsSync(file)) return null;
  const all = parseVisits(readFileSync(file, 'utf8'), file);
  const files = all.versions[all.reviewers[reviewer]?.since?.seen];
  return files ? filesReader(new Map(Object.entries(files)), { describe: (rel) => path.join(dir, rel) }) : null;
}

// Since when each folder has had something for the reviewer to decide, so the
// index page can list the latest first. Kept in waiting.json beside the hub
// file, because nothing in a folder says when it came to need its reviewer.
//
// It counts from the moment the number left to decide goes up. When that
// happened while no server was looking, it is the time the files last changed.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { writeFileAtomically } from './file-update.mjs';
import { isObject } from './util.mjs';

// `since(dir, left, updated)`: a time written as `now()` writes it, or null
// when nothing is left. A count that can't be read (null) changes nothing.
export function waitingSince(file, { now, log = () => {} }) {
  let kept = {};
  try {
    const read = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    if (isObject(read)) kept = read;
  } catch (e) {
    log(`Cannot read ${file}, so it starts again: ${e.message}`);
  }
  const seen = new Set(); // the folders counted since this server started
  let failed = false;
  return (dir, left, updated) => {
    if (!dir) return null;
    const key = path.resolve(dir);
    const old = isObject(kept[key]) ? kept[key] : null;
    if (left == null) return old?.since ?? null;
    let since = null;
    if (left > 0) since = old?.since && left <= old.left ? old.since : seen.has(key) ? now() : updated || now();
    seen.add(key);
    if (!old || old.left !== left || (old.since ?? null) !== since) {
      kept[key] = { left, since };
      try {
        writeFileAtomically(file, `${JSON.stringify(kept, null, 2)}\n`);
      } catch (e) {
        if (!failed) log(`Cannot write ${file}: ${e.message}`);
        failed = true;
      }
    }
    return since;
  };
}

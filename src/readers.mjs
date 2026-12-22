// A reader gives an adapter's load() the files of the folder under review, by
// path relative to the folder ('spec/solution-spec.yaml'), from wherever they
// are: the disk, the copy a revision in progress holds (review-revision.mjs),
// or a git commit (diff-sources.mjs).
//   describe(rel)  names the file in messages
//   exists(rel)    whether there is a file there
//   read(rel)      its text
//   list(rel)      what is in the folder at rel, as [{ name, dir }]; [] when
//                  there is no such folder
//   env            optional: the folder's environment, when it isn't the
//                  process's (the shared server serves folders registered
//                  from elsewhere): the review server sets it on the reader
//                  the page is drawn from, and the page's settings and
//                  editor link (cite-context.mjs) are read from it

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

// The files under `root`. `describe` names them; by default, by their path.
export function folderReader(root, { describe = (rel) => path.join(root, rel) } = {}) {
  return {
    describe,
    exists: (rel) => existsSync(path.join(root, rel)),
    read: (rel) => readFileSync(path.join(root, rel), 'utf8'),
    list(rel) {
      const at = path.join(root, rel);
      if (!existsSync(at)) return [];
      return readdirSync(at, { withFileTypes: true }).map((d) => ({ name: d.name, dir: d.isDirectory() }));
    },
  };
}

// A reader over a fixed set of files: a Map of rel -> text, in the order to list them.
export function filesReader(files, { describe = (rel) => rel, missing = () => 'not there' } = {}) {
  return {
    describe,
    exists: (rel) => files.has(rel),
    read(rel) {
      if (!files.has(rel)) throw new Error(missing(rel));
      return files.get(rel);
    },
    list(rel) {
      const prefix = rel ? `${rel.replace(/\/+$/, '')}/` : '';
      const seen = new Map();
      for (const f of files.keys()) {
        if (!f.startsWith(prefix)) continue;
        const rest = f.slice(prefix.length);
        const i = rest.indexOf('/');
        const name = i < 0 ? rest : rest.slice(0, i);
        if (!seen.has(name)) seen.set(name, { name, dir: i >= 0 });
      }
      return [...seen.values()];
    },
  };
}

// Whether `rel` names a file inside the folder whatever reader reads it: a
// relative path, with / or \ between its parts, none of them `..`, and no
// drive, root or share (path.win32 and path.posix both say it isn't absolute).
// For paths that come from what is reviewed (a finding's citation), which a
// reader would otherwise follow out of the folder.
export function inFolder(rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\0')) return false;
  if (path.win32.isAbsolute(rel) || path.posix.isAbsolute(rel) || /^[a-z]:/i.test(rel)) return false;
  return !rel.split(/[\\/]/).includes('..');
}

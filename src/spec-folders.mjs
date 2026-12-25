// The specs the shared server always serves: every spec found in the folders
// the settings file names, whether or not anyone runs a review of it. The
// shared server (review-hub.mjs) looks again every few seconds, so a new
// spec, or a change to the settings, needs no restart.
//
//   "specFolders": [
//     { "in": "C:/work/packages",
//       "adapter": "C:/work/skills/spec-component/scripts/review-adapter.mjs",
//       "wakeCommand": "node C:/work/skills/spec-component/scripts/wake-claude-code.mjs",
//       "except": ["scratch"] }
//   ],
//   "allowHosts": ["my-pc.example.ts.net"]
//
// `in` is a folder of folders: each one directly inside it that the adapter
// can show is served. `wakeCommand` and `except` can be left out. Nothing
// here defaults to a path on anyone's machine: without specFolders, only the
// folders a review is started on are served.

import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isObject } from './util.mjs';

// The settings' { folders: [{ in, adapterUrl, wakeCommand, except }], allowHosts,
// problems }: an entry that can't be used is left out, and `problems` says why.
export function specFolders(settings) {
  const problems = [];
  const folders = [];
  const given = settings.specFolders ?? [];
  if (!Array.isArray(given)) problems.push('"specFolders" should be a list');
  else {
    for (const [i, f] of given.entries()) {
      const bad = (why) => problems.push(`"specFolders" entry ${i + 1}: ${why}`);
      if (!isObject(f)) bad('should be an object with "in" and "adapter"');
      else if (typeof f.in !== 'string' || !path.isAbsolute(f.in)) bad('"in" should be the full path of a folder');
      else if (typeof f.adapter !== 'string' || !path.isAbsolute(f.adapter)) bad('"adapter" should be the full path of a skill\'s review-adapter.mjs');
      else if (f.wakeCommand != null && typeof f.wakeCommand !== 'string') bad('"wakeCommand" should be text');
      else if (f.except != null && !(Array.isArray(f.except) && f.except.every((n) => typeof n === 'string'))) bad('"except" should be a list of folder names');
      else folders.push({ in: path.resolve(f.in), adapterUrl: pathToFileURL(f.adapter).href, wakeCommand: f.wakeCommand || null, except: f.except ?? [] });
    }
  }
  let allowHosts = settings.allowHosts ?? [];
  if (!Array.isArray(allowHosts) || !allowHosts.every((h) => typeof h === 'string')) {
    problems.push('"allowHosts" should be a list of names');
    allowHosts = [];
  }
  const foreign = allowHosts.filter((h) => !/\.ts\.net$/i.test(h));
  if (foreign.length) {
    problems.push(`"allowHosts" takes only Tailscale names, such as my-pc.example.ts.net, not ${foreign.join(', ')}`);
    allowHosts = allowHosts.filter((h) => !foreign.includes(h));
  }
  return { folders, allowHosts, problems };
}

// a folder, or a link to one (a Windows junction)
function isFolder(root, d) {
  if (d.isDirectory()) return true;
  if (!d.isSymbolicLink()) return false;
  try { return statSync(path.join(root, d.name)).isDirectory(); } catch { return false; }
}

// The folders directly inside `entry.in` that hold a spec `adapter` can show.
// `adapter.holds(dir)` says so; without it, anything its check lets through.
export function specsIn(entry, adapter) {
  return readdirSync(entry.in, { withFileTypes: true })
    .filter((d) => isFolder(entry.in, d) && !d.name.startsWith('.') && d.name !== 'node_modules' && !entry.except.includes(d.name))
    .map((d) => path.join(entry.in, d.name))
    .filter((dir) => (adapter.holds ? adapter.holds(dir) : !adapter.check?.(dir)))
    .sort();
}

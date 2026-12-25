// The globs an adapter names files with, relative to the folder under review
// and always with forward slashes: `*` is any run of characters other than
// `/`, `**` any run at all (a trailing `/**` takes everything under a folder).

import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const cache = new Map();

function toRegExp(glob) {
  let re = cache.get(glob);
  if (re) return re;
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      out += '.*';
      i++;
    } else if (c === '*') out += '[^/]*';
    else out += c.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  re = new RegExp(`^${out}$`);
  cache.set(glob, re);
  return re;
}

// Whether `rel` (forward slashes) is named by any of the globs.
export const globsMatch = (globs, rel) => globs.some((g) => toRegExp(g).test(rel));

// The folder each glob is under, before its first wildcard, without repeats:
// 'spec/**' and 'review/presentation*.yaml' give 'spec' and 'review'.
export function globBases(globs) {
  const out = [];
  for (const g of globs) {
    const star = g.indexOf('*');
    const fixed = star < 0 ? g : g.slice(0, star);
    const base = fixed.includes('/') ? fixed.slice(0, fixed.lastIndexOf('/')) : '';
    if (!out.includes(base)) out.push(base);
  }
  return out;
}

// Whether a glob reaches below its base folder (so watching it needs recursion).
export const deepGlob = (g) => g.slice(g.indexOf('*') < 0 ? g.length : g.indexOf('*')).includes('/') || g.includes('**');

// Every file under `dir` that the globs name, as { rel, mtimeMs, size }.
function filesNamed(dir, globs) {
  const out = [];
  const look = (rel, deep) => {
    let entries = [];
    try { entries = readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const at = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (deep && e.name !== 'node_modules') look(at, deep);
      } else if (globsMatch(globs, at)) {
        try {
          const { mtimeMs, size } = statSync(path.join(dir, at));
          out.push({ rel: at, mtimeMs, size });
        } catch {} // just removed
      }
    }
  };
  for (const base of globBases(globs)) look(base, globs.some((g) => globBases([g])[0] === base && deepGlob(g)));
  return out;
}

// When any file under `dir` that the globs name last changed, in milliseconds; 0 when there is none.
export const lastModified = (dir, globs) => filesNamed(dir, globs).reduce((newest, f) => Math.max(newest, f.mtimeMs), 0);

// Text that changes when any of those files does, or one comes or goes.
export const filesStamp = (dir, globs) => filesNamed(dir, globs).map((f) => `${f.rel} ${f.mtimeMs} ${f.size}`).sort().join('\n');

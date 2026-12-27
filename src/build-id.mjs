// A hash of the code behind the served page, and the one place it is worked
// out. The server's modules (the viewer's and the adapter's, and any file the
// adapter's renderer reads once) are
// hashed when the server starts, so it names the code that is running. The
// client scripts are read once too (readClientOnce), so a running server never
// serves a page's half of an update without its own, nor needs files that an
// update is replacing. The hash is taken over exactly the texts that were
// read: the page that inlines them and the state that reports the value use
// the same function, so a page and a state fetched one after the other agree.

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The viewer's client scripts a served page inlines, by the name the server
// knows them by (a path under src/): the browser bundle, which draws every
// control on the page.
export const CLIENT_FILES = ['build/client.js'];

// What the server reads of the page's styles (renderDoc) from outside src/
// itself: code it runs, so it is hashed at start-up with the rest.
export const STYLE_FILES = ['ui/css.mjs', 'client/page-css.mjs'].map((f) => new URL(f, import.meta.url));

const asPath = (p) => (p instanceof URL ? fileURLToPath(p) : String(p));

// Hash of the server's modules: every .mjs in each of `dirs`, then each of
// `files`. Take it once, at start-up.
export function modulesHash(dirs, files = []) {
  const h = createHash('sha256');
  const seen = new Set();
  for (const d of (Array.isArray(dirs) ? dirs : [dirs]).map(asPath)) {
    const dir = path.resolve(d);
    if (seen.has(dir)) continue;
    seen.add(dir);
    for (const name of readdirSync(dir).filter((f) => path.extname(f) === '.mjs').sort()) {
      h.update(name).update('\0').update(readFileSync(path.join(dir, name))).update('\0');
    }
  }
  for (const f of files.map(asPath)) h.update(path.basename(f)).update('\0').update(readFileSync(f)).update('\0');
  return h.digest('hex');
}

// { name: text } of every client script, read now from `dir`. They are the
// viewer's alone: an adapter gives a document, never a script of its own.
export function readClient(dir) {
  dir = asPath(dir);
  return Object.fromEntries(CLIENT_FILES.map((name) => [name, readFileSync(path.join(dir, name), 'utf8')]));
}

// The viewer's own, as they were when first asked for in this process.
let own = null;
export const readClientOnce = () => own ??= readClient(new URL('.', import.meta.url));

// The build of a page made from `files` (what readClient returned).
export function buildOf(startup, files) {
  const h = createHash('sha256').update(startup);
  for (const name of Object.keys(files).sort()) h.update(name).update('\0').update(files[name]).update('\0');
  return h.digest('base64url').slice(0, 16);
}

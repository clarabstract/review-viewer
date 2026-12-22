// The code a finding cites, shown in context: each citation grown to the
// declaration or comment block it is in, the cited lines marked, with a link
// to open the file in the reviewer's editor and one to it on GitHub.
//
// An item gives its citations as `codeCites: [{ file, from, to }]` (paths
// relative to the folder under review), or, as spec-component has written
// them so far, as `codeText` made of blocks `<path>:<a>-<b>` followed by
// exactly those lines of the file, separated by blank lines. The second form
// counts only when every block reads back from the folder as written, so code
// that merely looks like a citation is left as it is. Either way a path must
// stay inside the folder (inFolder, readers.mjs): one that is absolute, on a
// drive, or has a `..` in it is never read, and isn't a citation.
//
// What each citation becomes (citeContext): { cite, file, from, to, shown:
// { from, to }, text, language, editor, github }, `text` being the shown
// lines and `editor` and `github` URLs or null.
//
// The editor link fills the reviewer's template (editorUrl in the reviewer
// settings, REVIEW_VIEWER_EDITOR_URL over it; DEFAULT_EDITOR_URL without
// either) with {path} (the file's absolute path on this machine, with forward
// slashes, encoded for a URL: # and ? too), {line} and {end}. A citation whose first segment names a package
// in spec-locations.yaml that the folder doesn't have is that package's file:
// its folder there, or its git checkout as spec-locations.local.yaml has it.
//
// The GitHub link needs a github.com repository: the document's
// `source.repo`, else the package's own entry in spec-locations.yaml, else the
// folder's git remote `origin`, else package.json's repository. The ref is the
// document's `source.ref`, else that entry's ref, else the commit the findings
// were made at (review/findings.yaml's reviewed.commit, in the spec-reviewer
// findings format), else the checkout's HEAD.

import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { inFolder } from './readers.mjs';

export const EDITOR_URL_ENV = 'REVIEW_VIEWER_EDITOR_URL';
export const DEFAULT_EDITOR_URL = 'vscode://file/{path}:{line}';
const MAX_SHOWN = 60; // lines; a bigger enclosing block shows the cited lines with a little around them
const AROUND = 3;

const CITE = /^([^\s:][^:\n]*?):(\d+)(?:-(\d+))?$/;

// ---- Which citations ----------------------------------------------------------

// `codeText` as citations, when every block is `<path>:<a>-<b>` and then
// exactly those lines as `read(file)` has them; else null.
export function citesInText(text, read) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const cites = [];
  let i = 0;
  while (i < lines.length) {
    const m = CITE.exec(lines[i]);
    if (!m) return null;
    const from = Number(m[2]);
    const to = m[3] ? Number(m[3]) : from;
    if (to < from) return null;
    const file = m[1];
    let all;
    try {
      all = read(file);
    } catch {
      return null;
    }
    if (all == null) return null;
    const fileLines = all.replace(/\r\n?/g, '\n').split('\n');
    const want = fileLines.slice(from - 1, to);
    const got = lines.slice(i + 1, i + 1 + want.length);
    if (want.length !== to - from + 1 && want.length !== Math.min(to, fileLines.length) - from + 1) return null;
    if (got.length !== want.length || got.some((l, k) => l !== want[k])) return null;
    cites.push({ cite: lines[i], file, from, to });
    i += 1 + want.length;
    if (i < lines.length) {
      if (lines[i] !== '') return null;
      i += 1;
    }
  }
  return cites.length ? cites : null;
}

// ---- How much to show ---------------------------------------------------------

const PROSE = /\.(md|markdown|txt|rst)$/i;
const indentOf = (line) => (/^\s*$/.test(line) ? null : [.../^[ \t]*/.exec(line)[0]].reduce((n, c) => n + (c === '\t' ? 2 : 1), 0));
const isComment = (line) => /^\s*(\/\/|\/\*|\*\/?|#(?!!)|--\s|"""|''')/.test(line);
const isCloser = (line) => /^\s*([}\])]|end\b|<\/)/.test(line);
const DECLARATION = /^\s*(export\s+)?(default\s+)?(declare\s+)?(abstract\s+)?(async\s+)?(function\b|class\b|interface\b|type\b|enum\b|namespace\b|module\b|const\b|let\b|var\b|def\b|func\b|fn\b|pub\b|struct\b|impl\b|trait\b|schema\b|scalar\b|input\b|union\b|extend\b|query\b|mutation\b|subscription\b|fragment\b|create\s|alter\s)/i;
const METHOD = /^\s*((public|private|protected|static|readonly|async|override|get|set)\s+)*[\w$#]+\s*(<[^>]*>)?\s*\(.*$/;
const CONTROL = /^\s*(\}\s*)?(if|else|for|while|switch|catch|try|do|return|await|with|elif|except)\b/;
const isDeclaration = (line) => DECLARATION.test(line) || (METHOD.test(line) && !CONTROL.test(line));

// The lines (1-based, inclusive) to show around lines from..to of `lines`.
export function enclosing(lines, from, to, { file = '', max = MAX_SHOWN } = {}) {
  const n = lines.length;
  const at = (i) => lines[i - 1] ?? '';
  const ind = (i) => indentOf(at(i));
  const fit = (s, e) => e - s + 1 <= max;
  const around = () => ({ from: Math.max(1, from - AROUND), to: Math.min(n, to + AROUND) });
  if (to - from + 1 > max) return { from, to };
  if (PROSE.test(file)) {
    let s = from;
    let e = to;
    while (s > 1 && ind(s - 1) !== null) s -= 1;
    while (e < n && ind(e + 1) !== null) e += 1;
    return fit(s, e) ? { from: s, to: e } : around();
  }
  const cited = [];
  for (let i = from; i <= to; i += 1) if (ind(i) !== null) cited.push(i);
  if (!cited.length) return around();
  // a comment block: all of it, and the line it is about
  if (cited.every((i) => isComment(at(i)))) {
    let s = from;
    let e = to;
    while (s > 1 && ind(s - 1) !== null && isComment(at(s - 1))) s -= 1;
    while (e < n && ind(e + 1) !== null && isComment(at(e + 1)) && !/^\s*\/\*/.test(at(e + 1))) e += 1;
    if (e < n && ind(e + 1) !== null) e += 1;
    return fit(s, e) ? { from: s, to: e } : around();
  }
  let s = from;
  let e = to;
  let base = Math.min(...cited.map(ind));
  for (let round = 0; round < 8; round += 1) {
    let h = s - 1;
    while (h >= 1 && (ind(h) === null || ind(h) >= base || isComment(at(h)))) h -= 1;
    // `): Result {` ends a header that starts higher up: on to the line that opened it
    while (h > 1 && isCloser(at(h))) {
      let k = h - 1;
      while (k >= 1 && (ind(k) === null || ind(k) > ind(h) || isComment(at(k)))) k -= 1;
      if (k < 1) break;
      h = k;
    }
    if (h < 1) {
      // at the top level: on to the end of what the cited lines open
      const top = ind(s);
      let k = e + 1;
      let end = e;
      while (k <= n) {
        if (ind(k) === null) { k += 1; continue; }
        if (ind(k) > top) end = k;
        else {
          if (ind(k) === top && isCloser(at(k))) {
            end = k;
            // `): number {` closes the signature and opens the body: on to its end
            if (/[{([]\s*$/.test(at(k))) { k += 1; continue; }
          }
          break;
        }
        k += 1;
      }
      if (fit(s, end)) e = end;
      break;
    }
    let j = e + 1;
    while (j <= n && (ind(j) === null || ind(j) > ind(h))) j += 1;
    let end;
    if (j <= n && isCloser(at(j)) && ind(j) === ind(h)) end = j;
    else {
      end = j - 1;
      while (end > e && ind(end) === null) end -= 1;
    }
    if (!fit(h, end)) break;
    s = h;
    e = end;
    base = ind(h);
    if (isDeclaration(at(h)) || base === 0) break;
  }
  // the comment just above, at the same indent
  let c = s;
  // (a block comment's inner lines sit one further in: ` * text`)
  while (c > 1 && ind(c - 1) !== null && ind(c - 1) <= ind(s) + 1 && ind(c - 1) >= ind(s) && isComment(at(c - 1))) c -= 1;
  if (c < s && fit(c, e)) s = c;
  if (s === from && e === to) return around(); // nothing around it fits: a little either side
  return fit(s, e) ? { from: s, to: e } : around();
}

// ---- Where the file is --------------------------------------------------------

const LANGUAGE = { ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', json: 'json', yaml: 'yaml', yml: 'yaml', graphql: 'graphql', gql: 'graphql' };
export const languageOf = (file) => LANGUAGE[/\.([a-z]+)$/i.exec(file)?.[1]?.toLowerCase()] ?? 'plain';

const readYaml = (file) => {
  try {
    return existsSync(file) ? YAML.parse(readFileSync(file, 'utf8')) ?? null : null;
  } catch {
    return null;
  }
};
const readJson = (file) => {
  try {
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  } catch {
    return null;
  }
};

// owner/name of a github.com repository URL (https, ssh or git+), else null
export function githubRepo(url) {
  if (typeof url !== 'string') return null;
  const m = /^(?:git\+)?(?:https?:\/\/(?:[^@/]+@)?github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:|github:)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(url.trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

// The git checkout `dir` is in, read from its files (no git process): { top,
// head, origin } or null.
export function gitCheckout(dir) {
  let at = path.resolve(dir);
  for (;;) {
    const dotGit = path.join(at, '.git');
    if (existsSync(dotGit)) {
      let gitDir = dotGit;
      try {
        if (statSync(dotGit).isFile()) gitDir = path.resolve(at, /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, 'utf8'))[1].trim());
      } catch {
        return null;
      }
      const common = existsSync(path.join(gitDir, 'commondir')) ? path.resolve(gitDir, readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim()) : gitDir;
      let head = null;
      try {
        const h = readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim();
        const ref = /^ref:\s*(.+)$/.exec(h)?.[1];
        if (!ref) head = h;
        else if (existsSync(path.join(common, ref))) head = readFileSync(path.join(common, ref), 'utf8').trim();
        else {
          const packed = existsSync(path.join(common, 'packed-refs')) ? readFileSync(path.join(common, 'packed-refs'), 'utf8') : '';
          head = new RegExp(`^([0-9a-f]{40}) ${ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm').exec(packed)?.[1] ?? null;
        }
      } catch {}
      let origin = null;
      try {
        const config = readFileSync(path.join(common, 'config'), 'utf8');
        origin = /\[remote "origin"\][^[]*?url\s*=\s*(\S+)/.exec(config)?.[1] ?? null;
      } catch {}
      return { top: at, head: /^[0-9a-f]{7,40}$/.test(head ?? '') ? head : null, origin };
    }
    const up = path.dirname(at);
    if (up === at) return null;
    at = up;
  }
}

// spec-locations.local.yaml's checkout for a repository URL, the way spec-links finds it
function localCheckout(dir, repoUrl) {
  const want = githubRepo(repoUrl) ?? String(repoUrl).replace(/\.git$/, '').toLowerCase();
  for (let at = path.resolve(dir); ; at = path.dirname(at)) {
    const local = readYaml(path.join(at, 'spec-locations.local.yaml'));
    if (local) {
      for (const [url, where] of Object.entries(local.checkouts ?? {})) {
        if ((githubRepo(url) ?? url.replace(/\.git$/, '').toLowerCase()) === want && typeof where === 'string') return path.resolve(at, where);
      }
      const root = local['checkouts-root'];
      if (typeof root === 'string') {
        const name = want.split('/').pop();
        const p = path.resolve(at, root, name);
        if (existsSync(p)) return p;
      }
    }
    if (path.dirname(at) === at) return null;
  }
}

// What a folder's citations need to be linked: worked out once per folder and
// load, and passed to citeContext.
export function citeSources(dir, { source = null, env = process.env, settings = {} } = {}) {
  const root = path.resolve(dir);
  const pkg = readJson(path.join(root, 'package.json'));
  const locations = readYaml(path.join(root, 'spec-locations.yaml')) ?? {};
  const own = pkg?.name && typeof locations[pkg.name] === 'object' ? locations[pkg.name] : null;
  const checkout = gitCheckout(root);
  const findings = readYaml(path.join(root, 'review', 'findings.yaml'));
  const repo = githubRepo(source?.repo) ?? githubRepo(own?.git) ?? githubRepo(checkout?.origin) ?? githubRepo(typeof pkg?.repository === 'string' ? pkg.repository : pkg?.repository?.url);
  const reviewed = findings?.reviewed?.commit != null ? String(findings.reviewed.commit) : null;
  const ref = source?.ref ?? own?.ref ?? reviewed ?? checkout?.head ?? null;
  // where the folder is within the repository
  const inRepo = source?.root ?? own?.path ?? (checkout ? path.relative(checkout.top, root).split(path.sep).join('/') : pkg?.repository?.directory ?? '');
  const template = env[EDITOR_URL_ENV] ?? (settings.editorUrl !== undefined ? settings.editorUrl : DEFAULT_EDITOR_URL);
  return { root, locations, repo, ref: ref ? String(ref) : null, inRepo: inRepo || '', editorUrl: typeof template === 'string' && template ? template : null };
}

// a path as a URL has it: encodeURI leaves # and ?, which would end the path there
const urlPath = (p) => encodeURI(p).replace(/[#?]/g, encodeURIComponent);
const fill = (template, vars) => template.replace(/\{(path|line|end)\}/g, (_, k) => (k === 'path' ? urlPath(vars.path) : String(vars[k])));
// whether `p` is `root` or in it (path.relative gives an absolute path for one on another drive)
const within = (root, p) => {
  const rel = path.relative(root, p);
  return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`);
};

// A citation's file on this machine and on GitHub: { local, repo, inRepo } (local null when it isn't here)
function placeOf(sources, file) {
  const local = path.resolve(sources.root, file);
  const inside = within(sources.root, local);
  if (inside && existsSync(local)) return { local, repo: sources.repo, ref: sources.ref, inRepo: [sources.inRepo, file].filter(Boolean).join('/') };
  // <package>/<path>, a package spec-locations.yaml has
  const [first, ...rest] = file.split('/');
  const loc = sources.locations?.[first];
  if (!rest.length || !loc) return { local: null, repo: sources.repo, ref: sources.ref, inRepo: [sources.inRepo, file].filter(Boolean).join('/') };
  const sub = rest.join('/');
  if (typeof loc === 'string') {
    const base = path.resolve(sources.root, loc);
    const p = path.resolve(base, sub);
    return { local: within(base, p) && existsSync(p) ? p : null, repo: sources.repo, ref: sources.ref, inRepo: path.posix.normalize([sources.inRepo, loc, sub].filter(Boolean).join('/')) };
  }
  const checkout = loc.git ? localCheckout(sources.root, loc.git) : null;
  const p = checkout ? path.join(checkout, loc.path ?? '', sub) : null;
  return { local: p && within(checkout, p) && existsSync(p) ? p : null, repo: githubRepo(loc.git), ref: loc.ref ?? null, inRepo: [loc.path, sub].filter(Boolean).join('/') };
}

// One citation as the page shows it. `read(file)` gives the file's text as
// the page has it (the folder, or a revision held, or a commit).
export function citeContext({ cite, file, from, to }, read, sources) {
  let text = null;
  try {
    text = read(file);
  } catch {}
  const lines = text == null ? null : text.replace(/\r\n?/g, '\n').split('\n');
  const shown = lines ? enclosing(lines, from, Math.min(to, lines.length), { file }) : { from, to };
  const place = sources ? placeOf(sources, file) : { local: null, repo: null };
  const local = place.local?.split(path.sep).join('/') ?? null;
  return {
    cite: cite ?? `${file}:${from}${to !== from ? `-${to}` : ''}`,
    file,
    from,
    to,
    shown,
    marks: [[from, to]],
    text: lines ? lines.slice(shown.from - 1, shown.to).join('\n') : null,
    language: languageOf(file),
    editor: local && sources?.editorUrl ? fill(sources.editorUrl, { path: local, line: from, end: to }) : null,
    github: place.repo && place.ref ? `https://github.com/${place.repo}/blob/${place.ref.split('/').map(encodeURIComponent).join('/')}/${place.inRepo.split('/').map(encodeURIComponent).join('/')}#L${from}${to !== from ? `-L${to}` : ''}` : null,
  };
}

// ---- The document -------------------------------------------------------------

// Citations of one file whose shown lines overlap, as one block: every cited
// range marked in it, under every citation's name, linked by the first.
function merged(cites, read) {
  const out = [];
  for (const c of cites) {
    const last = out.find((o) => o.file === c.file && o.text != null && c.text != null && c.shown.from <= o.shown.to && c.shown.to >= o.shown.from);
    if (!last) {
      out.push(c);
      continue;
    }
    const from = Math.min(last.shown.from, c.shown.from);
    const to = Math.max(last.shown.to, c.shown.to);
    const lines = read(c.file).replace(/\r\n?/g, '\n').split('\n');
    Object.assign(last, { cite: `${last.cite}, ${c.cite.slice(c.file.length + 1)}`, shown: { from, to }, marks: [...last.marks, ...c.marks], text: lines.slice(from - 1, to).join('\n') });
  }
  return out;
}

// The ReviewDoc with each item's citations in context (codeCites, as
// citeContext makes them), from `codeCites` or a `codeText` of citations.
// `at`: { dir, reader } of the load; without it the document is as it was.
export function citeDoc(doc, at, { env = process.env, settings = {} } = {}) {
  if (!at) return doc;
  // only what is in the folder: a citation can't reach a file outside it
  const read = (file) => (inFolder(file) && at.reader.exists(file) ? at.reader.read(file) : null);
  let sources = null;
  const sourcesNow = () => (sources ??= citeSources(at.dir, { source: doc.source ?? null, env, settings }));
  const itemOf = (item) => {
    const given = Array.isArray(item.codeCites) ? item.codeCites.filter((c) => c && inFolder(c.file) && Number.isInteger(c.from)) : null;
    const cites = given?.length ? given.map((c) => ({ ...c, to: Number.isInteger(c.to) ? c.to : c.from })) : citesInText(item.codeText, read);
    // codeCites as given, none of them usable, aren't passed on as they are
    const { codeCites: _given, ...rest } = item;
    const out = cites ? { ...item, codeCites: merged(cites.map((c) => citeContext(c, read, sourcesNow())), read) } : given ? rest : item;
    return item.blocks ? { ...out, blocks: blocksOf(item.blocks) } : out;
  };
  const blocksOf = (blocks) => (blocks ?? []).map((b) => (b.block !== 'items' ? b : { ...b, items: (b.items ?? []).map((i) => (i == null || i.ref != null ? i : itemOf(i))) }));
  return {
    ...doc,
    ...(doc.topBlocks ? { topBlocks: blocksOf(doc.topBlocks) } : {}),
    sections: (doc.sections ?? []).map((s) => ({ ...s, blocks: blocksOf(s.blocks) })),
  };
}

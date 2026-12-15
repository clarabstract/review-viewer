// Where the old state of a "what changed" view comes from: the approved files
// beside the drafts, or a git commit. This finds the two sides and gives a
// reader (see readers.mjs) for each; the adapter's compare() loads them.
// Which files make a state comes from the adapter's `files`. Git is only ever
// read: no checkout, no index writes, no shell, and a commit is named by the
// SHA a validated ref resolved to.

import { execFile } from 'node:child_process';
import path from 'node:path';
import { filesReader, folderReader } from './readers.mjs';
import { globsMatch, globBases } from './globs.mjs';

export class SourceError extends Error {}

const SHORT = (sha) => sha.slice(0, 7);

// ---- git -----------------------------------------------------------------

const GIT_ENV = (() => {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    // A repository named by the environment would win over the folder's own.
    if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|COMMON_DIR|EXTERNAL_DIFF|PAGER|CONFIG_PARAMETERS|CONFIG_COUNT)$/i.test(k)) delete env[k];
  }
  return {
    ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', PAGER: 'cat', GIT_LITERAL_PATHSPECS: '1',
  };
})();

const GIT_CONFIG = ['--no-pager', '-c', 'core.fsmonitor=false', '-c', 'core.quotePath=false'];

// Resolves { code, stdout } for exit codes in `ok`; rejects otherwise. A
// missing git rejects with code 'ENOENT'.
function git(cwd, args, ok = [0]) {
  return new Promise((resolve, reject) => {
    execFile('git', [...GIT_CONFIG, ...args], {
      cwd, env: GIT_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 20000, windowsHide: true, shell: false,
    }, (err, stdout, stderr) => {
      const code = err ? err.code : 0;
      if (ok.includes(code)) resolve({ code, stdout });
      else reject(Object.assign(new Error(`git ${args[0]} failed: ${String(stderr || err?.message).trim().split('\n')[0]}`), { code }));
    });
  });
}

// { top, prefix } when dir is inside a work tree, otherwise null (git missing
// included). prefix is '' or 'sub/folder/' with forward slashes.
async function findRepo(dir) {
  try {
    const { stdout } = await git(dir, ['rev-parse', '--is-inside-work-tree', '--show-toplevel', '--show-prefix']);
    const [inside, top, prefix = ''] = stdout.split('\n');
    if (inside !== 'true' || !top) return null;
    return { top: path.resolve(top), prefix };
  } catch {
    return null;
  }
}

// The SHA of a commit named by a fixed or validated ref, or null.
async function resolveCommit(repo, ref) {
  const { code, stdout } = await git(repo.top, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`], [0, 1, 128]);
  const sha = stdout.trim();
  return code === 0 && /^[0-9a-f]{40,64}$/.test(sha) ? sha : null;
}

const REF_CHARS = /^[A-Za-z0-9._/~^@-]+$/;

export function checkRef(ref) {
  const shown = JSON.stringify(String(ref).slice(0, 60));
  if (typeof ref !== 'string' || ref === '') throw new SourceError('A git source needs a ref on each side, such as git:HEAD~3..HEAD');
  if (ref.length > 200) throw new SourceError('That ref is too long');
  if (ref.startsWith('-')) throw new SourceError(`${shown} can't start with "-"`);
  if (ref.includes('..')) throw new SourceError(`${shown} has ".." inside it; write a range as git:A..B`);
  if (ref.includes('@{')) throw new SourceError(`${shown} uses @{...}, which isn't supported; name a branch, tag or commit`);
  if (!REF_CHARS.test(ref)) throw new SourceError(`${shown} has characters a ref can't have here (only letters, digits and . _ / ~ ^ @ -)`);
  return ref;
}

async function commitFor(repo, ref) {
  checkRef(ref);
  const sha = await resolveCommit(repo, ref);
  if (sha) return sha;
  const { code } = await git(repo.top, ['rev-parse', '--verify', '--quiet', '--end-of-options', ref], [0, 1, 128]);
  if (code === 0) throw new SourceError(`"${ref}" names something in the repository that isn't a commit`);
  throw new SourceError(`There's no commit named "${ref}" in this repository`);
}

// The folders under the folder under review that a state's files are in
// a base of '' (a file at the folder's top) in a folder that is the repo's top is '.', since git refuses an empty pathspec
const folderPathspecs = (repo, files) => globBases(files.watch).map((b) => `${repo.prefix}${b}` || '.');

// The texts of `oids`, in their order, from one git process.
function blobTexts(cwd, oids) {
  if (!oids.length) return [];
  return new Promise((resolve, reject) => {
    const child = execFile('git', [...GIT_CONFIG, 'cat-file', '--batch'], {
      cwd, env: GIT_ENV, encoding: 'buffer', maxBuffer: 256 * 1024 * 1024, timeout: 20000, windowsHide: true, shell: false,
    }, (err, out) => {
      if (err) return reject(new Error(`git cat-file failed: ${err.message.split('\n')[0]}`));
      const texts = [];
      let at = 0;
      for (const oid of oids) { // "<oid> blob <size>\n<bytes>\n"
        const eol = out.indexOf(10, at);
        const size = /^[0-9a-f]+ blob (\d+)$/.exec(out.toString('latin1', at, Math.max(eol, at)))?.[1];
        if (size === undefined) return reject(new Error(`git cat-file has no file ${oid}`));
        texts.push(out.toString('utf8', eol + 1, eol + 1 + Number(size)));
        at = eol + 2 + Number(size);
      }
      return resolve(texts);
    });
    child.stdin.on('error', () => {}); // git gone before it read them all: the callback says why
    child.stdin.end(`${oids.join('\n')}\n`);
  });
}

// A reader over the folder's files at a commit (those files.state allows),
// read up front so loading can stay synchronous. A commit never changes, so
// the last few are kept.
const MAX_COMMITS = 8;
const commitsRead = new WeakMap(); // files -> Map of folder and sha -> reader
async function commitReader(repo, sha, files) {
  if (!commitsRead.has(files)) commitsRead.set(files, new Map());
  const kept = commitsRead.get(files);
  const key = `${sha}:${repo.top}:${repo.prefix}`;
  const reader = kept.get(key) ?? (await readCommit(repo, sha, files));
  kept.delete(key);
  kept.set(key, reader);
  if (kept.size > MAX_COMMITS) kept.delete(kept.keys().next().value);
  return reader;
}
async function readCommit(repo, sha, files) {
  const { stdout } = await git(repo.top, ['ls-tree', '-r', '-z', '--full-tree', sha, '--', ...folderPathspecs(repo, files)]);
  const blobs = new Map(); // rel -> oid
  for (const entry of stdout.split('\0')) {
    const m = /^(\d{6}) (\w+) ([0-9a-f]{40,64})\t(.*)$/s.exec(entry);
    if (!m || m[2] !== 'blob' || m[1] === '120000' || !m[4].startsWith(repo.prefix)) continue;
    const rel = m[4].slice(repo.prefix.length);
    if (files.state(rel)) blobs.set(rel, m[3]);
  }
  const read = await blobTexts(repo.top, [...blobs.values()]);
  const texts = new Map([...blobs.keys()].map((rel, i) => [rel, read[i]]));
  const short = SHORT(sha);
  return filesReader(texts, { describe: (rel) => `${short}:${repo.prefix}${rel}`, missing: () => `not in commit ${short}` });
}

// A reader over the folder's files as they were at `ref`, with the commit's
// SHA; for tools that look at one past state, not a comparison.
export async function readerAtRef(dir, ref, files) {
  const repo = await findRepo(dir);
  if (!repo) throw new SourceError(`${dir} isn't inside a git repository (or git isn't installed)`);
  const sha = await commitFor(repo, ref);
  return { sha, reader: await commitReader(repo, sha, files) };
}

// { ref: { sha, subject, body, author, date } } for each of `refs` that names
// a commit in the folder's repository. One that can't be a ref, or names
// nothing here, is left out; outside a repository all are.
const MAX_BODY_CHARS = 4000;
export async function describeRefs(dir, refs) {
  const asked = [...new Set(refs)].filter((r) => {
    try {
      return Boolean(checkRef(r));
    } catch {
      return false;
    }
  });
  const repo = asked.length ? await findRepo(dir) : null;
  if (!repo) return {};
  const shas = new Map(); // ref -> sha
  for (let i = 0; i < asked.length; i += 8) {
    await Promise.all(asked.slice(i, i + 8).map(async (ref) => {
      const sha = await resolveCommit(repo, ref).catch(() => null);
      // a hash is only ever a hash, not a branch that is spelled like one
      if (sha && (!/^[0-9a-f]{7,64}$/.test(ref) || sha.startsWith(ref))) shas.set(ref, sha);
    }));
  }
  if (!shas.size) return {};
  const { stdout } = await git(repo.top, ['log', '--no-walk=unsorted', '-z', '--no-show-signature', '--no-color', '--format=%H%x1f%an%x1f%aI%x1f%s%x1f%b', ...new Set(shas.values()), '--']);
  const commits = new Map();
  for (const entry of stdout.split('\0')) {
    const [sha, author, date, subject, ...rest] = entry.split('\x1f');
    if (subject === undefined) continue;
    const body = rest.join('\x1f').trim();
    commits.set(sha, { sha, subject, body: body.length > MAX_BODY_CHARS ? `${body.slice(0, MAX_BODY_CHARS)}…` : body, author, date });
  }
  return Object.fromEntries([...shas].filter(([, sha]) => commits.has(sha)).map(([ref, sha]) => [ref, commits.get(sha)]));
}

// The newest commits (at most `limit`) that changed the folder's files, newest first: [{ sha, subject, date }].
async function commitsTouching(repo, files, limit) {
  const { stdout } = await git(repo.top, ['log', `--max-count=${limit}`, '-z', '--no-show-signature', '--no-color', '--format=%H%x1f%aI%x1f%s', 'HEAD', '--', ...folderPathspecs(repo, files)]);
  return stdout.split('\0').filter(Boolean).map((entry) => {
    const [sha, date, ...subject] = entry.split('\x1f');
    return { sha, date, subject: subject.join('\x1f') };
  });
}
// `same`: the files are still as that commit left them.
export async function listCommits(dir, files, limit) {
  const repo = await findRepo(dir);
  if (!repo || !(await resolveCommit(repo, 'HEAD'))) return [];
  const [commits, changes] = await Promise.all([commitsTouching(repo, files, limit), workingChanges(repo, files)]);
  return commits.map((c, i) => ({ ...c, same: i === 0 && !changes.length }));
}

// Changed or untracked files under the folder that matter to the page.
async function workingChanges(repo, files) {
  const { stdout } = await git(repo.top, [
    'status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules', '--', ...folderPathspecs(repo, files),
  ]);
  const out = [];
  for (const entry of stdout.split('\0')) {
    if (entry.length < 4) continue;
    const file = entry.slice(3);
    if (file.startsWith(repo.prefix) && globsMatch(files.watch, file.slice(repo.prefix.length))) {
      out.push({ status: entry.slice(0, 2), rel: file.slice(repo.prefix.length) });
    }
  }
  return out;
}

// Whether the working tree differs from a commit in the files the page reads.
// Compared by content here rather than with `git diff <commit>`, which
// refreshes and rewrites the index even under GIT_OPTIONAL_LOCKS=0. Line
// endings are ignored, since checkout may convert them.
export function filesOf(reader, files) {
  const rels = [];
  const walk = (rel) => {
    for (const e of reader.list(rel)) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.dir) walk(r);
      else if (files.state(r)) rels.push(r);
    }
  };
  for (const base of globBases(files.watch)) walk(base);
  return rels.sort();
}
function workingTreeDiffers(disk, commit, files) {
  const a = filesOf(commit, files);
  const b = filesOf(disk, files);
  if (a.join('\n') !== b.join('\n')) return true;
  const norm = (s) => s.replace(/\r\n/g, '\n');
  return a.some((rel) => norm(commit.read(rel)) !== norm(disk.read(rel)));
}

// ---- the API -------------------------------------------------------------

const LABELS = {
  'last-visit': (first) => (first ? 'Since you first opened this page' : 'Since your last visit'),
  revision: () => 'What the last revision changed',
  draft: () => 'Drafts against approved files',
  uncommitted: () => 'Uncommitted changes (HEAD → working tree)',
  'last-commit': (a, b) => `Last commit (${SHORT(a)} → ${SHORT(b)})`,
  'since-pull': (a, b) => `Since last pull or merge (${SHORT(a)} → ${SHORT(b)})`,
};

// `files` is the adapter's: which files make a state, and the drafts beside
// approved ones. `reader` (see readers.mjs) is the folder's own files: the
// disk unless the review server holds a copy while a revision is in
// progress. Git is always the folder's.
//
// A reader may carry `before` ({ reader, label }): the version the page
// showed before the agent's last revision, which the review server keeps
// once a revision ends (review-revision.mjs). Then the first source is
// 'revision', from that version to the files now: what the revision changed,
// whatever git holds. Likewise `lastVisit` ({ reader, first } or { problem }): what the reviewer saw on
// their last visit (review-visits.mjs), for the source 'last-visit', which is
// never listed here: whether there is one depends on who is looking.
export async function listSources(dir, files, reader = folderReader(dir)) {
  const sources = [];
  if (reader.before) sources.push({ id: 'revision', label: LABELS.revision(), detail: `${reader.before.label} → the files now` });
  const drafts = files.drafts ? files.drafts(reader) : [];
  if (drafts.length) {
    sources.push({ id: 'draft', label: LABELS.draft(), detail: `Drafts beside approved files: ${drafts.join(', ')}` });
  }
  const repo = await findRepo(dir);
  if (repo) {
    const [head, parent, orig] = await Promise.all(['HEAD', 'HEAD~1', 'ORIG_HEAD'].map((ref) => resolveCommit(repo, ref)));
    if (head) {
      // HEAD may be a commit to something else in the repository: then the last one to change these files
      const [changes, [last]] = await Promise.all([workingChanges(repo, files), commitsTouching(repo, files, 1)]);
      if (changes.length) {
        sources.push({
          id: 'uncommitted', label: LABELS.uncommitted(),
          detail: `${changes.length} changed file${changes.length === 1 ? '' : 's'}: ${changes.slice(0, 5).map((c) => c.rel).join(', ')}${changes.length > 5 ? ', …' : ''}`,
        });
      }
      const before = last && last.sha !== head ? await resolveCommit(repo, `${last.sha}~1`) : null;
      if (before) {
        sources.push({ id: `git:${before}..${last.sha}`, label: `Last commit to these files (${SHORT(before)} → ${SHORT(last.sha)})`, detail: last.subject });
      } else if (parent) {
        const { stdout } = await git(repo.top, ['log', '-1', '--no-show-signature', '--format=%s', head]);
        sources.push({ id: 'last-commit', label: LABELS['last-commit'](parent, head), detail: stdout.trim() });
      }
      if (orig) {
        sources.push({ id: 'since-pull', label: LABELS['since-pull'](orig, head), detail: 'ORIG_HEAD → HEAD, as left by the last pull, merge, rebase or reset' });
      }
    }
  }
  const out = { repo: Boolean(repo), sources, custom: Boolean(repo) };
  if (!sources.length) {
    out.note = repo
      ? 'Nothing to compare yet: no drafts beside approved files, no commits before HEAD and no uncommitted changes. A range such as git:A..B still works.'
      : 'Not a git repository, and there are no drafts beside approved files, so there is nothing to compare against.';
  }
  return out;
}

// The two sides of a comparison: { id, label, oldLabel, newLabel, old, new,
// notice? }. Each side is { reader, label }; the old side of 'draft' has
// approved: true (the same files, read with the approved files first), and a
// commit as the new side has commit: true (it must read, or there is nothing
// to compare). A new side with no commit is the folder itself (`reader`).
export async function resolveSides(dir, sourceId, files, reader = folderReader(dir)) {
  if (typeof sourceId !== 'string' || !sourceId) throw new SourceError('No source named');

  if (sourceId === 'revision') {
    if (!reader.before) throw new SourceError('There is no revision to compare with: the version from before one is kept only from its end until the review server stops');
    return {
      id: 'revision', label: LABELS.revision(), oldLabel: 'Before the revision', newLabel: 'Now',
      old: { reader: reader.before.reader, label: reader.before.label }, new: { reader, label: 'Now' },
    };
  }

  if (sourceId === 'last-visit') {
    const last = reader.lastVisit;
    if (!last) throw new SourceError('There is no earlier visit to compare with');
    if (last.problem) throw new SourceError(last.problem);
    return {
      id: 'last-visit', label: LABELS['last-visit'](last.first), oldLabel: '', newLabel: 'Now',
      old: { reader: last.reader, label: last.first ? 'What you saw first' : 'What you saw on your last visit' }, new: { reader, label: 'Now' },
    };
  }

  if (sourceId === 'draft') {
    return {
      id: 'draft', label: LABELS.draft(), oldLabel: 'Approved files', newLabel: 'Drafts',
      old: { reader, label: 'the approved files', approved: true }, new: { reader, label: 'Drafts' },
    };
  }

  const fixed = ['uncommitted', 'last-commit', 'since-pull'];
  if (!fixed.includes(sourceId) && !sourceId.startsWith('git:')) throw new SourceError(`Unknown source "${sourceId.slice(0, 60)}"`);
  const repo = await findRepo(dir);
  if (!repo) throw new SourceError(`${dir} isn't inside a git repository (or git isn't installed)`);

  let oldSha;
  let newSha = null; // null: the working tree
  let label;
  if (sourceId === 'uncommitted') {
    oldSha = await resolveCommit(repo, 'HEAD');
    if (!oldSha) throw new SourceError('The repository has no commits yet');
    label = LABELS.uncommitted();
  } else if (sourceId === 'last-commit') {
    newSha = await resolveCommit(repo, 'HEAD');
    oldSha = await resolveCommit(repo, 'HEAD~1');
    if (!newSha || !oldSha) throw new SourceError('There is no commit before HEAD');
    label = LABELS['last-commit'](oldSha, newSha);
  } else if (sourceId === 'since-pull') {
    newSha = await resolveCommit(repo, 'HEAD');
    oldSha = await resolveCommit(repo, 'ORIG_HEAD');
    if (!newSha || !oldSha) throw new SourceError('There is no ORIG_HEAD: nothing has been pulled, merged or reset here yet');
    label = LABELS['since-pull'](oldSha, newSha);
  } else {
    const spec = sourceId.slice(4);
    if (spec.includes('...')) throw new SourceError('A range is written git:A..B, with two dots');
    const parts = spec.split('..');
    if (parts.length > 2) throw new SourceError('A range has exactly one ".."');
    oldSha = await commitFor(repo, parts[0]);
    if (parts.length === 2) newSha = await commitFor(repo, parts[1]);
    label = `${SHORT(oldSha)} → ${newSha ? SHORT(newSha) : 'working tree'}`;
  }

  let newSide;
  let notice;
  if (newSha) {
    const commitSide = await commitReader(repo, newSha, files);
    newSide = { reader: commitSide, label: SHORT(newSha), commit: true };
    if (workingTreeDiffers(reader, commitSide, files)) {
      notice = `The page shows the working tree, which differs from ${SHORT(newSha)} in this folder; the changes shown are between ${SHORT(oldSha)} and ${SHORT(newSha)}.`;
    }
  } else {
    newSide = { reader, label: 'Working tree' };
  }
  const out = {
    id: sourceId, label, oldLabel: SHORT(oldSha), newLabel: newSha ? SHORT(newSha) : 'Working tree',
    old: { reader: await commitReader(repo, oldSha, files), label: SHORT(oldSha) }, new: newSide,
  };
  if (notice) out.notice = notice;
  return out;
}

// Commits named on the page (a hash, a version tag, HEAD~2): finding them in
// text, and looking them up from the review server (the commits query).
// What looks like a ref and is not a commit the folder's repository has stays
// plain text.

// not inside a longer word, a path, a colour or a UUID; a range's ".." may come before
const BEFORE = '(?<![\\w/@#-]|(?<!\\.)\\.)';
const AFTER = '(?![\\w/-])';
const SOME = '(?:ORIG_)?HEAD(?:[~^]\\d*)+|ORIG_HEAD|v\\d+(?:\\.\\d+)+|[0-9a-f]{7,40}';
export const ANYWHERE = new RegExp(`${BEFORE}(?:${SOME})${AFTER}`, 'g');
// HEAD alone is a ref where commits are compared; in prose it is as likely HTTP's
export const COMPARED = new RegExp(`${BEFORE}(?:${SOME}|HEAD)${AFTER}`, 'g');
export const BATCH = 40; // the server's own limit is 50

const reOf = (compared) => (compared ? COMPARED : ANYWHERE);

export function refsIn(text, compared = false) {
  return (text.match(reOf(compared)) || []).filter((r) => !/^[0-9]+$/.test(r)); // a bare number is a number
}

// `text` cut into plain strings and { ref } for each ref `commitOf` knows.
export function segments(text, compared, commitOf) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(reOf(compared))) {
    if (!commitOf(m[0])) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push({ ref: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// The same in HTML the server drew (a reply, highlighted code): in its text,
// never in a tag. A ref in a link is marked without a tab stop of its own.
const TAGS = /(<[^>]*>)/;
export const refsInHtml = (html) => html.split(TAGS).flatMap((s, i) => (i % 2 ? [] : refsIn(s)));
export function markRefs(html, commitOf) {
  let inLink = false;
  return html.split(TAGS).map((s, i) => {
    if (i % 2) {
      if (/^<\/?a[\s>]/i.test(s)) inLink = s[1] !== '/';
      return s;
    }
    return segments(s, false, commitOf).map((p) => (typeof p === 'string' ? p : `<span class="git-ref" data-git-ref="${p.ref}"${inLink ? '' : ' tabindex="0"'}>${p.ref}</span>`)).join('');
  }).join('');
}

export function when(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

// The commits looked up so far. `fetchCommits(refs)` asks the server and
// resolves with { ref: commit } for the refs that are commits (the others are
// left out), or rejects.
// A ref is asked once; one that failed to be asked (network, status) is asked
// again when its text next turns up.
export function createCommits(fetchCommits) {
  const known = new Map(); // ref -> commit, or null when there is none; absent: not asked
  const pending = new Map(); // ref -> the promise of the batch that is asking
  const listeners = new Set();
  let version = 0;
  const emit = () => {
    version += 1;
    listeners.forEach((f) => f());
  };
  function lookUp(refs) {
    const ask = [...new Set(refs)].filter((r) => !known.has(r) && !pending.has(r));
    for (let i = 0; i < ask.length; i += BATCH) {
      const batch = ask.slice(i, i + BATCH);
      const done = fetchCommits(batch)
        .then((found) => { for (const ref of batch) known.set(ref, found[ref] || null); })
        .catch(() => {}) // stays plain
        .then(() => {
          for (const ref of batch) pending.delete(ref);
          emit();
        });
      for (const ref of batch) pending.set(ref, done);
    }
    return Promise.all([...new Set(refs.map((r) => pending.get(r)).filter(Boolean))]).then(() => {});
  }
  return {
    lookUp,
    commitOf: (ref) => known.get(ref) || null,
    version: () => version,
    subscribe(f) {
      listeners.add(f);
      return () => listeners.delete(f);
    },
  };
}

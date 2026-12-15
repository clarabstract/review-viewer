// What is typed on the page and not saved: one draft under each key, such as
// "note:x|answer", held in Apollo's reactive variables, one for each, so that
// a keystroke draws again only the boxes that show that draft. (Not in the
// cache with useFragment: that tells React of a change on a timer, and a
// text box has to have its new value before the event ends.)
//
// These are what counts. The tab's sessionStorage has a copy of each, written
// after it and read once, when the page loads, so a browser that refuses to
// keep them, or is full, loses nothing but what a reload would have brought
// back. The copies: `review-draft:<page path>|<key>` is the text (an empty one
// is a text: what is saved there is being taken away), and -base and -about
// the rest of it (what a draft is: src/ui/drafts.jsx).

import { makeVar } from '@apollo/client';
import { useReactiveVar } from '@apollo/client/react';

const PARTS = { text: 'review-draft:', base: 'review-draft-base:', about: 'review-draft-about:' };
const NONE = makeVar(null);

export function createDrafts(storage = () => window.sessionStorage) {
  const at = `${window.location.pathname}|`;
  const vars = new Map(); // key -> its reactive variable: the draft, or null
  const fromBefore = makeVar([]); // the keys of those the page was loaded with, until each goes
  const varOf = (key) => {
    if (!vars.has(key)) vars.set(key, makeVar(null));
    return vars.get(key);
  };

  try {
    const kept = storage();
    const path = PARTS.text + at;
    const found = Array.from({ length: kept.length }, (_, i) => kept.key(i)).filter((k) => k.startsWith(path)).map((k) => k.slice(path.length));
    for (const key of found) vars.set(key, makeVar({ ...Object.fromEntries(Object.entries(PARTS).map(([part, prefix]) => [part, kept.getItem(prefix + at + key)])), sent: [] }));
    fromBefore(found);
  } catch {} // none to be had

  const keep = (key, was, now) => {
    for (const [part, prefix] of Object.entries(PARTS)) {
      const value = now?.[part] ?? null;
      if (value === (was?.[part] ?? null)) continue;
      try {
        if (value == null) storage().removeItem(prefix + at + key); else storage().setItem(prefix + at + key, value);
      } catch {}
    }
  };

  return {
    now: (key) => vars.get(key)?.() ?? null,
    change(key, f) {
      const draft = varOf(key);
      const was = draft();
      const now = f(was);
      if (now === was) return;
      draft(now);
      if (!now && fromBefore().includes(key)) fromBefore(fromBefore().filter((k) => k !== key));
      keep(key, was, now);
    },
    // hooks: the draft under a key (null: none), and the keys of those the page was loaded with that are still there
    useDraftOf: (key) => useReactiveVar(key == null ? NONE : varOf(key)),
    useKept: () => useReactiveVar(fromBefore),
  };
}

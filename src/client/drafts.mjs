// What is typed on the page and not saved: one draft under each key, such as
// "note:x|answer", held in Apollo's reactive variables, one for each, so that
// a keystroke draws again only the boxes that show that draft. (Not in the
// cache with useFragment: that tells React of a change on a timer, and a
// text box has to have its new value before the event ends. Nor in one state
// around the page: every key would draw every box.)
//
// These are what counts. The tab's sessionStorage has a copy of them all
// (KeptDrafts), written after them and read once, when the page loads, so
// a browser that refuses to keep them, or is full, loses nothing but what a
// reload would have brought back: `review-drafts:<page path>`, { [key]:
// { text, base, about } } (what a draft is: src/ui/drafts.jsx).

import { makeVar } from '@apollo/client';
import { useReactiveVar } from '@apollo/client/react';
import { useEffectEvent, useLayoutEffect, useState } from 'react';
import { useLocation } from 'react-router';
import useSessionStorageState from 'use-session-storage-state';
import { useHydrated } from '../doc/hooks.mjs';

const NONE = makeVar(null);

export function createDrafts() {
  const vars = new Map(); // key -> its reactive variable: the draft, or null
  const all = makeVar({}); // every draft there is, by key
  const held = makeVar([]); // their keys, which change less often
  const varOf = (key) => {
    if (!vars.has(key)) vars.set(key, makeVar(null));
    return vars.get(key);
  };
  const change = (key, f) => {
    const draft = varOf(key);
    const was = draft();
    const now = f(was);
    if (now === was) return;
    draft(now);
    const { [key]: _, ...rest } = all();
    all(now ? { ...rest, [key]: now } : rest);
    if (!was !== !now) held(now ? [...held(), key] : held().filter((k) => k !== key));
  };
  return {
    now: (key) => vars.get(key)?.() ?? null,
    change,
    // hooks: the draft under a key (null: none), the keys of all there are, and all of them
    useDraftOf: (key) => useReactiveVar(key == null ? NONE : varOf(key)),
    useHeld: () => useReactiveVar(held),
    useAll: () => useReactiveVar(all),
  };
}

// What a tab open since before v0.29.0 kept, a key for each part of each
// draft: taken over once, so that a reload onto this version loses nothing
// typed. It can go once no such tab is left.
const OLD = { text: 'review-draft:', base: 'review-draft-base:', about: 'review-draft-about:' };
function oldDrafts(pathname) {
  const at = `${pathname}|`;
  const out = {};
  try {
    const kept = window.sessionStorage;
    const names = Array.from({ length: kept.length }, (_, i) => kept.key(i)).filter((k) => k.startsWith(OLD.text + at));
    for (const key of names.map((k) => k.slice((OLD.text + at).length))) {
      out[key] = Object.fromEntries(Object.entries(OLD).map(([part, prefix]) => [part, kept.getItem(prefix + at + key)]));
      for (const prefix of Object.values(OLD)) kept.removeItem(prefix + at + key);
    }
  } catch {} // none to be had
  return out;
}

// Keeps the drafts for a reload of the tab. In a component of its own, since every key pressed draws it again.
export function KeptDrafts({ drafts }) {
  const { pathname } = useLocation();
  const live = useHydrated();
  const all = drafts.useAll();
  const [kept, setKept, { removeItem }] = useSessionStorageState(`review-drafts:${pathname}`);
  const [restored, setRestored] = useState(false);
  const restore = useEffectEvent(() => {
    for (const [key, d] of Object.entries({ ...oldDrafts(pathname), ...kept })) drafts.change(key, (was) => was ?? { ...d, sent: [] });
    setRestored(true);
  });
  useLayoutEffect(() => { if (live) restore(); }, [live]);
  const keep = useEffectEvent(() => {
    // not what is on its way: after a reload nothing is
    const texts = Object.entries(all).map(([key, { text, base, about }]) => [key, { text, base, about }]);
    if (texts.length) setKept(Object.fromEntries(texts)); else removeItem();
  });
  useLayoutEffect(() => { if (restored) keep(); }, [restored, all]);
  return null;
}

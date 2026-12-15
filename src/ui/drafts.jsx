// What is typed on the page and not saved, held once around the page
// (DraftsContext), so every box for the same thing shows the same text: a
// note shown twice has one draft. Kept in the tab too (src/live/drafts.mjs,
// under the keys open tabs already use: review-draft:<page path>|<key>), so
// it is there after a reload. A draft goes only once what it holds is saved.
//
// A draft is { text, base, sent }. `base`: what was saved there when the
// typing began, so that a newer saved text (from another tab, say) is
// noticed: the box then shows it, and saves nothing until the reader has
// chosen one (NewerSaved). `sent`: the text on its way, which is not newer.

import { useCallback, useContext, useLayoutEffect, useMemo, useState } from 'react';
import { DraftsContext } from '../doc/context.mjs';
import { createDrafts } from '../live/drafts.mjs';

const texts = createDrafts('review-draft:');
const bases = createDrafts('review-draft-base:');
const kept = (key) => {
  const text = texts.get(key);
  return text == null ? null : { text, base: bases.get(key), sent: null };
};

// as the server keeps a text
export const asKept = (s) => (s || '').replace(/\r\n?/g, '\n').trim();

export function Drafts({ children }) {
  const [drafts, setDrafts] = useState({}); // key -> the draft, or null for none; absent: as the tab has it
  const change = useCallback((key, f) => setDrafts((all) => {
    const was = key in all ? all[key] : kept(key);
    const next = f(was);
    return next === was ? all : { ...all, [key]: next };
  }), []);
  const value = useMemo(() => ({ change, of: (key) => (key in drafts ? drafts[key] : kept(key)) }), [change, drafts]);
  useLayoutEffect(() => {
    for (const [key, d] of Object.entries(drafts)) {
      if (d) texts.set(key, d.text); else texts.clear(key);
      if (d && d.base != null) bases.set(key, d.base); else bases.clear(key);
    }
  }, [drafts]);
  return <DraftsContext.Provider value={value}>{children}</DraftsContext.Provider>;
}

// What happens to a draft, for `change(key, ...)`:
export const typed = (text, base = null) => (was) => ({ text, base: was ? was.base : base, sent: was?.sent ?? null });
export const onItsWay = (text) => (d) => d && { ...d, sent: text };
export const notSaved = (d) => d && { ...d, sent: null };
// it goes, unless more was typed meanwhile
export const nowSaved = (text) => (d) => (d && d.text !== text ? { ...d, base: text, sent: null } : null);
export const dropped = () => null;
// what the tab has under a key by now, asked after a wait
export const textNow = (key) => texts.get(key);

// whether `saved` is neither what the draft began from, nor what it says
const isNewer = (d, saved) => Boolean(d) && d.base != null && ![d.base, d.text, d.sent].some((x) => x != null && asKept(x) === asKept(saved));

// The draft under `key` of what is saved as `saved`. `fresh`: the box starts
// empty whatever is saved, such as a new entry's.
//   draft      what is typed and not saved, null for nothing
//   text       what the box shows
//   sent       the text on its way, null for none
//   newer      the saved text, when it is newer than what the typing began from; else null
//   type(text), takeSaved(), keepMine()
export function useDraft(key, saved = '', { fresh = false } = {}) {
  const { of, change } = useContext(DraftsContext);
  const d = key ? of(key) : null;
  const now = saved || '';
  return {
    draft: d ? d.text : null,
    text: d ? d.text : fresh ? '' : now,
    sent: d ? d.sent : null,
    newer: isNewer(d, now) ? now : null,
    type(text) {
      // typed back to what is there: nothing is unsaved
      const none = fresh ? !text : text === now;
      change(key, (was) => (none && !was?.sent ? null : typed(text, now)(was)));
    },
    takeSaved() {
      if (fresh) change(key, () => ({ text: now, base: now, sent: null })); else change(key, dropped);
    },
    keepMine: () => change(key, (was) => was && { ...was, base: now }),
  };
}

export const CHOOSE_FIRST = 'Choose between the saved text and yours first';

// Said at a box whose saved text is newer than what was typed from, with the two ways on.
export function NewerSaved({ box, button = 'rv-btn rv-small' }) {
  if (box.newer == null) return null;
  return (
    <div className="rv-newer" role="alert">
      <p>{box.newer ? 'Something newer was saved here since you started typing:' : 'What was saved here was removed since you started typing.'}</p>
      {box.newer && <blockquote>{box.newer}</blockquote>}
      <p>
        <button type="button" className={button} onClick={box.takeSaved}>{box.newer ? 'Use the saved text' : 'Remove mine too'}</button>
        {' '}
        <button type="button" className={button} onClick={box.keepMine}>Keep mine</button>
      </p>
    </div>
  );
}

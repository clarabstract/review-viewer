// Unsaved text kept per tab (sessionStorage, through src/live/drafts.mjs),
// under the keys open tabs already use: review-draft:<page path>|<key>. A
// draft goes only once what it holds is saved; the caller says when.
//
//   const [draft, setDraft, clearDraft] = useSessionDraft(key)
//   draft: the text kept under `key`, or null when there is none (or key is null)
import { useState } from 'react';
import { createDrafts } from '../live/drafts.mjs';

export const drafts = createDrafts('review-draft:');
const read = (key) => (key ? drafts.get(key) : '') || null;

export function useSessionDraft(key) {
  const [kept, setKept] = useState(() => ({ key, value: read(key) }));
  let now = kept;
  // another key (the panel moved to another target or box): what the tab holds for it
  if (kept.key !== key) {
    now = { key, value: read(key) };
    setKept(now);
  }
  const set = (v) => {
    if (!key) return;
    drafts.set(key, v);
    setKept({ key, value: v });
  };
  const clear = () => {
    if (!key) return;
    drafts.clear(key);
    setKept({ key, value: null });
  };
  return [now.value, set, clear];
}

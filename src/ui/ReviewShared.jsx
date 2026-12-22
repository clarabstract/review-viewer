// What the review's controls share, held around the whole page inside its
// LiveRoot: the review as they look things up in it (review-index.mjs, over
// the review in the Apollo cache), and the little UI state that crosses
// between them. Three contexts, so that a save draws again only what it
// changed:
//
// ReviewContext, the review as it is now, null until the first is in:
//   index        what is said on each target, and what has been read (review-index.mjs)
//   selection    where everything stands and what is left to decide
//                (select-review.mjs), worked out once for all of them
//   ratings      the attention ratings, by target
//   fails        { [target]: { message, change, opts, reload } } after a save that failed (reload: only reloading the page helps)
//   readAll      { n, marks }: how many times "Mark all as read" was used, and
//                every mark it sent ({ <id>: <what was read> }). An open thread
//                panel lets go of the "new" it holds on to when n changes, and
//                doesn't take up what was marked again, whether or not the
//                cache has the marks yet
//
// ActionsContext, what can be done, the same functions for as long as the page is open:
//   save(target, change, { seenVersion, box })   saves; resolves to why it was not, '' when it was,
//                and keeps a failure, for retry. `box`: { draft, text, change(text), savedIn(answer) } for what
//                was typed: the draft (drafts.jsx) goes once it is saved, and a retry sends what is in it by then
//   retry(target, fail)   sends again what failed
//   verdictVersion  the version a verdict on findings is given on (Review.version as this page shows it)
//   tickCases(target, on)    ticks the cases as this page shows them
//   markSeen(marks), markAllRead(marks)
//   openPanel(target, el, preview)   opens the thread panel (Panel.jsx) by the bubble pressed, with
//                the preview the bubble is in, if it is; `panel` is the panel's handle
//   openThread(target, mode, from)   goes to where the target's bubble is and
//                opens its thread; false when it has none on the page
//   togglePill({ key, id, el, mark })   opens or closes a pill's popup (Attention.jsx)
//
// OpenPillContext, the pill whose popup is open: { key, id, el, mark }, or null.
//
// Read marks a browser kept before the server did (localStorage,
// review-ia-seen:<solution>) are handed to the server once, when the first
// review is in, then dropped.

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActionsContext, DraftsContext, OffContext, OpenPillContext, ReviewContext } from '../doc/context.mjs';
import { useLive } from '../live/live-context.mjs';
import { selectReview } from '../select-review.mjs';
import { createDrafts } from '../client/drafts.mjs';
import { notSaved, nowSaved, onItsWay } from './drafts.jsx';
import { needsReload, reasonText } from './error-text.mjs';
import { useReview } from './LiveRoot.jsx';
import { indexReview } from './review-index.mjs';
import { useMarkSeen, useSaveAnswer } from './review-saves.mjs';
import { whyNot, wordsOf } from './words.mjs';

// the review and what can be done with it, for the parts that are on the page once each
export const useReviewShared = () => ({ ...useContext(ReviewContext), ...useContext(ActionsContext) });

const oldKey = (review) => `review-ia-seen:${review.solution || ''}`;
function oldMarks(key) {
  try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { return {}; }
}
const dropOld = (key) => { try { localStorage.removeItem(key); } catch {} };

const without = (o, key) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));

export function ReviewShared({ children }) {
  const [drafts] = useState(() => createDrafts());
  const review = useReview();
  const { connection, pageVersion } = useLive();
  const selection = useMemo(() => (review ? selectReview(review, review) : null), [review]);
  const index = useMemo(() => indexReview(review, wordsOf(window.REVIEW_SERVER), selection), [review, selection]);
  const ratings = useMemo(() => Object.fromEntries(((review && review.attention && review.attention.items) || []).map((r) => [r.target, r])), [review]);

  const cameBack = review?.version.split('.')[1];
  const [fails, setFails] = useState({});
  const [readAll, setReadAll] = useState({ n: 0, marks: {} });
  const [pill, setPill] = useState(null); // the pill whose popup is open
  const [handedOver, setHandedOver] = useState(false);
  const panel = useRef(null); // the panel's handle (Panel.jsx)
  const markSeen = useMarkSeen();
  const saveAnswer = useSaveAnswer();

  // Sends the whole entry for a target, with `change` applied: shown at
  // once, and back to what is really saved if it fails.
  const save = useCallback((id, change, opts = {}) => {
    const { box } = opts;
    return saveAnswer(id, box ? box.change(box.text) : change, opts).then(() => {
      setFails((f) => (f[id] ? without(f, id) : f));
      if (box) {
        const now = drafts.now(box.draft);
        nowSaved(drafts, box.draft, box.text);
        if (!now || now.text === box.text) box.onSaved(box.text);
      }
      return '';
    }, (err) => {
      const message = reasonText(err); // the reason alone: the control says "Not saved" itself
      if (box) notSaved(drafts, box.draft, box.text);
      setFails((f) => ({ ...f, [id]: { message, change, opts, reload: needsReload(err) } }));
      return message;
    });
  }, [saveAnswer, drafts]);

  // what a verdict on findings is given on: the page as drawn, and what had come back to the reviewer by then
  const verdictVersion = cameBack ? `${pageVersion}.${cameBack}` : pageVersion;
  const actions = useMemo(() => ({
    save,
    // a tick records the cases as the page shows them, so it says which version that is
    // as a verdict on findings does, and what has come back to the reviewer on them by now: it is on what the page shows, not on what came since
    judge: (id, verdict) => save(id, { verdict, outdated: [] }, { seenVersion: verdictVersion }),
    verdictVersion,
    tickCases: (id, on) => save(id, { cases: on ? 'reviewed' : '', casesChanged: '' }, on ? { seenVersion: pageVersion } : {}),
    markSeen,
    markAllRead(marks) {
      setReadAll((r) => ({ n: r.n + 1, marks: { ...r.marks, ...marks } }));
      return markSeen(marks);
    },
    retry(id, { change, opts }) {
      const draft = opts.box && drafts.now(opts.box.draft);
      setFails((f) => without(f, id));
      if (opts.box && !draft) return undefined; // typed back to what is saved: nothing is left to send
      const box = draft && { ...opts.box, text: draft.text };
      if (box) onItsWay(drafts, box.draft, box.text);
      return save(id, change, { ...opts, box });
    },
    togglePill: (next) => setPill((now) => (next && now && now.key === next.key ? null : next)),
    openPanel: (target, el, preview) => panel.current?.openFrom(target, el, preview),
    openThread: (target, mode, from) => panel.current?.openThread(target, mode, from) ?? false,
    panel,
  }), [save, drafts, markSeen, pageVersion, verdictVersion]);

  // the one-time handover of what this browser kept before the server did
  useEffect(() => {
    if (!index || handedOver) return;
    setHandedOver(true);
    const key = oldKey(index.review);
    const old = oldMarks(key);
    const marks = {};
    for (const k of Object.keys(old)) if (typeof old[k] === 'string' && old[k] && index.seen[k] === undefined) marks[k] = old[k];
    if (!Object.keys(marks).length) return dropOld(key);
    markSeen(marks).then((r) => { if (r) dropOld(key); });
    return undefined;
  }, [index, handedOver, markSeen]);

  const value = useMemo(() => (index ? { index, selection, ratings, fails, readAll } : null), [index, selection, ratings, fails, readAll]);
  return (
    <OffContext.Provider value={whyNot(connection)}>
      <ActionsContext.Provider value={actions}>
        <DraftsContext.Provider value={drafts}>
          <OpenPillContext.Provider value={pill}>
            <ReviewContext.Provider value={value}>{children}</ReviewContext.Provider>
          </OpenPillContext.Provider>
        </DraftsContext.Provider>
      </ActionsContext.Provider>
    </OffContext.Provider>
  );
}

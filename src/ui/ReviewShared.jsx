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
//   fails        { [target]: { message, retry } } after a save that failed
//   adopted      { [target]: n }: how many entries the server recorded there
//                that the reviewer chose but did not type (a proposed answer
//                used): the note's answer box shows the entry over what was typed
//   readAll      { n, marks }: how many times "Mark all as read" was used, and
//                every mark it sent ({ <id>: <what was read> }). An open thread
//                panel lets go of the "new" it holds on to when n changes, and
//                doesn't take up what was marked again, whether or not the
//                cache has the marks yet
//
// ActionsContext, what can be done, the same functions for as long as the page is open:
//   save(target, change, status, { seenVersion, retry })   saves, and keeps a failure with a way
//                to retry it: `retry()` when it is given (a text box sends what is in it by then),
//                else the same change again
//   tickCases(target, on)    ticks the cases as this page shows them
//   markSeen(marks), markAllRead(marks), adopt(target)
//   openPanel(target, el, preview)   opens the thread panel (Panel.jsx) by the bubble pressed, with
//                the preview the bubble is in, if it is; `panel` is the panel's handle
//   openThread(target, mode, from)   goes to where the target's bubble is and
//                opens its thread; false when it has none on the page
//   anchorActs(target, el)   a bubble says where it is, for openThread
//   togglePill({ key, id, el, mark })   opens or closes a pill's popup (Attention.jsx)
//
// OpenPillContext, the pill whose popup is open: { key, id, el, mark }, or null.
//
// Read marks a browser kept before the server did (localStorage,
// review-ia-seen:<solution>) are handed to the server once, when the first
// review is in, then dropped.

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActionsContext, OffContext, OpenPillContext, ReviewContext } from '../doc/context.mjs';
import { useLive } from '../live/live-context.mjs';
import { selectReview } from '../select-review.mjs';
import { errorText } from './error-text.mjs';
import { useReview } from './LiveRoot.jsx';
import { usePageShared } from './PageShared.jsx';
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
// first on the page first
const inPageOrder = (a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);

export function ReviewShared({ children }) {
  const review = useReview();
  const { connection, pageVersion } = useLive();
  const { setFirst } = usePageShared();
  const index = useMemo(() => indexReview(review, wordsOf(window.REVIEW_SERVER)), [review]);
  const selection = useMemo(() => (review ? selectReview(review, review) : null), [review]);
  const ratings = useMemo(() => Object.fromEntries(((review && review.attention && review.attention.items) || []).map((r) => [r.target, r])), [review]);
  const first = selection ? selection.first : null;
  useEffect(() => setFirst(first), [setFirst, first]); // for the phone menu

  const [fails, setFails] = useState({});
  const [adopted, setAdopted] = useState({});
  const [readAll, setReadAll] = useState({ n: 0, marks: {} });
  const [pill, setPill] = useState(null); // the pill whose popup is open
  const [handedOver, setHandedOver] = useState(false);
  const anchors = useRef(new Map()); // target -> the elements of its bubbles
  const panel = useRef(null); // the panel's handle (Panel.jsx)
  const markSeen = useMarkSeen();
  const saveAnswer = useSaveAnswer();

  // Sends the whole entry for a target, with `change` applied: shown at
  // once, and back to what is really saved if it fails. `status(text)` says
  // that it is on its way, or failed, on the control it came from; that it is
  // saved is the control's to say, which knows what it shows by then.
  // Resolves to whether it was saved.
  const save = useCallback(function saveOn(id, change, status, opts) {
    if (status) status('Saving…');
    return saveAnswer(id, change, opts).then(() => {
      setFails((f) => (f[id] ? without(f, id) : f));
      return true;
    }, (err) => {
      const message = errorText(err);
      if (status) status(`Not saved: ${message}`);
      const retry = () => {
        setFails((f) => without(f, id));
        return opts?.retry ? opts.retry() : saveOn(id, change, status, opts);
      };
      setFails((f) => ({ ...f, [id]: { message, retry } }));
      return false;
    });
  }, [saveAnswer]);

  const actions = useMemo(() => ({
    save,
    // a tick records the cases as the page shows them, so it says which version that is
    tickCases: (id, on) => save(id, { cases: on ? 'reviewed' : '', casesChanged: '' }, null, on ? { seenVersion: pageVersion } : {}),
    markSeen,
    markAllRead(marks) {
      setReadAll((r) => ({ n: r.n + 1, marks: { ...r.marks, ...marks } }));
      return markSeen(marks);
    },
    adopt: (id) => setAdopted((a) => ({ ...a, [id]: (a[id] || 0) + 1 })),
    togglePill: (next) => setPill((now) => (next && now && now.key === next.key ? null : next)),
    openPanel: (target, el, preview) => panel.current?.openFrom(target, el, preview),
    openThread: (target, mode, from) => panel.current?.openThread(target, mode, from) ?? false,
    panel,
    anchorActs(target, el) {
      const of = anchors.current;
      of.set(target, [...(of.get(target) || []), el]);
      return () => of.set(target, of.get(target).filter((x) => x !== el));
    },
    anchorOf: (target) => (anchors.current.get(target) || []).filter((el) => !el.closest('[hidden]')).sort(inPageOrder)[0] || null,
  }), [save, markSeen, pageVersion]);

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

  const value = useMemo(() => (index ? { index, selection, ratings, fails, adopted, readAll } : null), [index, selection, ratings, fails, adopted, readAll]);
  return (
    <OffContext.Provider value={whyNot(connection)}>
      <ActionsContext.Provider value={actions}>
        <OpenPillContext.Provider value={pill}>
          <ReviewContext.Provider value={value}>{children}</ReviewContext.Provider>
        </OpenPillContext.Provider>
      </ActionsContext.Provider>
    </OffContext.Provider>
  );
}

// What the review controls (the item actions and their panel, the note
// controls, the progress widget) share, held by the nearest parent of all
// three, inside the page's LiveRoot: the review as they look things up in it
// (review-index.mjs, over the review in the Apollo cache), and the little UI
// state that crosses between them:
//
//   selection    where everything stands and what is left to decide
//                (select-review.mjs), worked out once for all of them; null
//                until the review is in
//   readAll      { n, marks }: how many times "Mark all as read" was used, and
//                every mark it sent ({ <id>: <what was read> }). An open thread
//                panel lets go of the "new" it holds on to when n changes, and
//                doesn't take up what was marked again, whether or not the
//                cache has the marks yet
//   adopted(id)  how many entries the server recorded on target id that the
//                reviewer chose but did not type (a proposed answer used): the
//                note's answer box shows the entry over what was typed there
//   openThread(target, mode, opener)  opens an item's thread in the panel (the
//                panel provides it); false when the item has no actions here
//
// Read marks a browser kept before the server did (localStorage,
// review-ia-seen:<solution>) are handed to the server once, when the first
// review is in, then dropped.

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { selectReview } from '../select-review.mjs';
import { useReview } from './LiveRoot.jsx';
import { usePageShared } from './PageShared.jsx';
import { indexReview } from './review-index.mjs';
import { useMarkSeen } from './review-saves.mjs';
import { wordsOf } from './words.mjs';

const ReviewSharedContext = createContext(null);
export const useReviewShared = () => useContext(ReviewSharedContext);

const oldKey = (review) => `review-ia-seen:${review.solution || ''}`;
function oldMarks(key) {
  try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { return {}; }
}
const dropOld = (key) => { try { localStorage.removeItem(key); } catch {} };

export function ReviewShared({ children }) {
  const review = useReview();
  const index = useMemo(() => indexReview(review, wordsOf(window.REVIEW_SERVER)), [review]);
  const selection = useMemo(() => (review ? selectReview(review, review) : null), [review]);
  const { setFirst } = usePageShared();
  const first = selection ? selection.first : null;
  useEffect(() => setFirst(first), [setFirst, first]); // for the phone menu
  const [readAll, setReadAll] = useState({ n: 0, marks: {} });
  const [adopted, setAdopted] = useState({});
  const [opener, setOpener] = useState(null); // { open(target, mode, from) }, from the panel
  const [handedOver, setHandedOver] = useState(false);
  const markSeen = useMarkSeen(review && review.reviewer);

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
  }, [index, handedOver]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = {
    index,
    selection,
    markSeen,
    readAll,
    markAllRead: (marks) => {
      setReadAll((r) => ({ n: r.n + 1, marks: { ...r.marks, ...marks } }));
      return markSeen(marks);
    },
    adopted: (id) => adopted[id] || 0,
    adopt: (id) => setAdopted((a) => ({ ...a, [id]: (a[id] || 0) + 1 })),
    openThread: (target, mode, from) => (opener && index ? opener.open(index, target, mode, from) : false),
    provideOpener: setOpener,
  };
  return <ReviewSharedContext.Provider value={value}>{children}</ReviewSharedContext.Provider>;
}

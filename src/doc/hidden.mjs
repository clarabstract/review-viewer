// What the page leaves out, of the items the review has nothing open on
// (`done`, select-review.mjs):
//   Hide approved, on each list of findings (HideApproved.jsx): the findings.
//     A switch, remembered.
//   Hide finished items, in the progress panel: every one. A switch, reset on reload.
//   The detail view: a choice the reviewer accepted shows only under All
//     (Must look and Normal leave it out). The line where it was says so, with
//     a button to show it (AcceptedHidden).
// Each switch the reader pressed holds in every view; the view decides only
// what has no switch of its own. Never left out: what the address names or a
// jump went to, nor what that is in; nor an item with something on it the
// reviewer hasn't read (an outcome or a reply: the pill's "new" leads to it)
// or that waits for an answer (a question, or a comment with no outcome), nor,
// until the page is loaded again, one that had such a thing on this visit
// (FiltersContext's `held`, App.jsx), so that it isn't taken away as it is read.

import { useCallback, useContext } from 'react';
import { DocumentContext, FiltersContext, HiddenContext, LandedContext, ReviewContext, TargetContext, ViewContext, nothingHidden } from './context.mjs';
import { isOwn } from '../document-data.mjs';
import { domOf } from './folds.mjs';

// hidden(dom): whether the item with this element id is left out, where it has its own entry
export const useHidden = () => useContext(HiddenContext);

// a view that leaves accepted choices out: one the reader can leave for All
const leavesAccepted = (view) => view === 'high' || view === 'default';
// whether the reviewer accepted the choice with this target
const accepted = (review, target) => Boolean(target?.startsWith('note:')) && review?.index.answer(target)?.verdict === 'accept' && review.selection.get(target).state !== 'open'; // open: reworded since
// whether the item with this target has an outcome or a reply the reviewer hasn't read, or waits for an answer
export function pending(review, target) {
  if (!review || !target) return false;
  const { index, selection } = review;
  const a = index.answer(target);
  return index.outcomeNew(target)
    || index.questions(target).some((q) => q.status !== 'answered' || index.isNew(q))
    || Boolean(selection.get(target).unanswered)
    || Boolean(target.startsWith('note:') && a?.comment && !a.outcome && !a.outcomeTree);
}

// the targets that have something new or waiting on them now
export function pendingTargets(review) {
  const ids = new Set([...Object.keys(review.index.answers), ...(review.index.review.questions ?? []).filter((q) => q && typeof q === 'object').map((q) => q.target ?? targetOfQuestion(q))]);
  return [...ids].filter((t) => pending(review, t));
}
const targetOfQuestion = (q) => (q.note != null ? `note:${q.note}` : q.finding != null ? `finding:${q.finding}` : q.at != null ? `at:${q.at}` : `on:${q.on}`);

// leaves(target): whether the switches or the view leave a finished item with this target out
export function useLeaves() {
  const { openOnly, hideApproved, held } = useContext(FiltersContext);
  const view = useContext(ViewContext);
  const review = useContext(ReviewContext);
  return useCallback(
    (target) => (openOnly || (hideApproved && Boolean(target?.startsWith('finding:'))) || (leavesAccepted(view) && accepted(review, target))) && !pending(review, target) && !held?.has(target),
    [openOnly, hideApproved, view, review, held],
  );
}

// The value of HiddenContext, worked out once for the page (App.jsx): the same
// one from save to save while nothing is to be hidden, so that a save doesn't
// draw the contents again.
export function useHiding() {
  const { document, holders } = useContext(DocumentContext);
  const review = useContext(ReviewContext);
  const { openOnly, hideApproved } = useContext(FiltersContext);
  const view = useContext(ViewContext);
  const leaves = useLeaves();
  const target = useContext(TargetContext);
  const landed = useContext(LandedContext);
  const selection = review?.selection;
  const hidden = useCallback((dom) => {
    const item = document.items[dom];
    if (!leaves(item.target) || !selection.get(item.target ?? `#${dom}`).done) return false;
    return ![target, landed && domOf(landed)].some((to) => to && (to === dom || holders.get(to)?.items.includes(dom)));
  }, [selection, document, holders, target, landed, leaves]);
  const anyAccepted = leavesAccepted(view) && Boolean(review) && Object.keys(review.index.answers).some((t) => accepted(review, t));
  return (openOnly || hideApproved || anyAccepted) && selection ? hidden : nothingHidden;
}

// of these element ids, those of accepted choices left out by the view, not
// by a switch: while Hide finished items is on, that hides them in every view
export function useAcceptedHidden(doms) {
  const review = useContext(ReviewContext);
  const view = useContext(ViewContext);
  const { openOnly } = useContext(FiltersContext);
  const isHidden = useHidden();
  const { document } = useContext(DocumentContext);
  if (!leavesAccepted(view) || !review || openOnly) return [];
  return doms.filter((dom) => accepted(review, document.items[dom].target) && isHidden(dom));
}

// the items with their own entries in these blocks, by element id, and whether there is anything else in them
export function listed(blocks) {
  const items = [];
  let other = false;
  for (const b of blocks ?? []) {
    if (b.block !== 'items') other = true;
    else for (const e of b.items) {
      if (isOwn(e)) items.push(e);
      else other = true;
    }
  }
  return { items, other };
}

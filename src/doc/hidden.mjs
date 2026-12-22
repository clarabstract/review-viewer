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
// jump went to, nor what that is in.

import { useCallback, useContext } from 'react';
import { DocumentContext, FiltersContext, HiddenContext, LandedContext, ReviewContext, TargetContext, ViewContext, nothingHidden } from './context.mjs';
import { isOwn } from '../document-data.mjs';
import { domOf } from './folds.mjs';

// hidden(dom): whether the item with this element id is left out, where it has its own entry
export const useHidden = () => useContext(HiddenContext);

// a view that leaves accepted choices out: one the reader can leave for All
const leavesAccepted = (view) => view === 'high' || view === 'default';
// whether the reviewer accepted the choice with this target
const accepted = (review, target) => Boolean(target?.startsWith('note:')) && review?.index.answer(target)?.verdict === 'accept';

// leaves(target): whether the switches or the view leave a finished item with this target out
export function useLeaves() {
  const { openOnly, hideApproved } = useContext(FiltersContext);
  const view = useContext(ViewContext);
  const review = useContext(ReviewContext);
  return useCallback(
    (target) => openOnly || (hideApproved && Boolean(target?.startsWith('finding:'))) || (leavesAccepted(view) && accepted(review, target)),
    [openOnly, hideApproved, view, review],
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

// of these element ids, those of accepted choices left out by the view, not by a switch
export function useAcceptedHidden(doms) {
  const review = useContext(ReviewContext);
  const view = useContext(ViewContext);
  const isHidden = useHidden();
  const { document } = useContext(DocumentContext);
  if (!leavesAccepted(view) || !review) return [];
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

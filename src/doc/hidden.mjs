// What the two hiding switches leave out, of the items the review has nothing
// open on (`done`, select-review.mjs): Hide approved, on each list of findings
// (HideApproved.jsx), the findings; Hide finished items, in the progress
// panel, every one. Not what the address names or a jump went to, nor what
// that is in.

import { useCallback, useContext } from 'react';
import { DocumentContext, FiltersContext, HiddenContext, LandedContext, ReviewContext, TargetContext, nothingHidden } from './context.mjs';
import { isOwn } from '../document-data.mjs';
import { domOf } from './folds.mjs';

// hidden(dom): whether the item with this element id is left out, where it has its own entry
export const useHidden = () => useContext(HiddenContext);

// leaves(target): whether the switches leave a finished item with this target out
export function useLeaves() {
  const { openOnly, hideApproved } = useContext(FiltersContext);
  return useCallback((target) => openOnly || (hideApproved && Boolean(target?.startsWith('finding:'))), [openOnly, hideApproved]);
}

// The value of HiddenContext, worked out once for the page (App.jsx): the same
// one from save to save while nothing is to be hidden, so that a save doesn't
// draw the contents again.
export function useHiding() {
  const { document, holders } = useContext(DocumentContext);
  const review = useContext(ReviewContext);
  const { openOnly, hideApproved } = useContext(FiltersContext);
  const leaves = useLeaves();
  const target = useContext(TargetContext);
  const landed = useContext(LandedContext);
  const selection = review?.selection;
  const hidden = useCallback((dom) => {
    const item = document.items[dom];
    if (!leaves(item.target) || !selection.get(item.target ?? `#${dom}`).done) return false;
    return ![target, landed && domOf(landed)].some((to) => to && (to === dom || holders.get(to)?.items.includes(dom)));
  }, [selection, document, holders, target, landed, leaves]);
  return (openOnly || hideApproved) && selection ? hidden : nothingHidden;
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

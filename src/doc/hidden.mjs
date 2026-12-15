// What Hide approved leaves out: the items the review has nothing open on
// (`done`, select-review.mjs), except what the address names or a jump went
// to, and what that is in. One switch: on each list of findings
// (HideApproved.jsx) and in the progress panel, where it is Hide finished items.

import { useCallback, useContext } from 'react';
import { DocumentContext, FiltersContext, LandedContext, ReviewContext, TargetContext } from './context.mjs';
import { isOwn } from '../document-data.mjs';
import { domOf } from './folds.mjs';

// hidden(dom): whether the item with this element id is left out, where it has its own entry
export function useHidden() {
  const { document, holders } = useContext(DocumentContext);
  const review = useContext(ReviewContext);
  const { openOnly } = useContext(FiltersContext);
  const target = useContext(TargetContext);
  const landed = useContext(LandedContext);
  const selection = review?.selection;
  return useCallback((dom) => {
    if (!openOnly || !selection) return false;
    const item = document.items[dom];
    if (!selection.get(item.target ?? `#${dom}`).done) return false;
    return ![target, landed && domOf(landed)].some((to) => to && (to === dom || holders.get(to)?.items.includes(dom)));
  }, [openOnly, selection, document, holders, target, landed]);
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

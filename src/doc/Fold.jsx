// A fold in the document. It may be open before React has the page: the
// browser opens the ones around what an address names, and a reader can be
// quicker than the script. React leaves such a fold as it is, so the server's
// HTML may differ here; but the view then sets the folds it decides (an
// item's body, the level groups) to what it says, whatever they were.
// `onOpen`: called when it opens, or was open already.

import { useContext, useEffect, useEffectEvent, useRef, useState } from 'react';
import { ViewContext } from './context.mjs';

// Whether a fold is open in a detail view, null for one that stays as drawn
// in every view. Folded bodies open when the item is high or everything
// shows; the level groups' folds: the normal ones close for Must look, the
// low ones open for All; the other folds that hold items or what is said
// about them (notes on an item, "N more", a folded section): open for All,
// else as drawn. Folds of detail inside an item (its cases, "add a missing
// case", a diagram's Key, a declaration) stay as drawn.
export const FOLLOWS_VIEW = ['doc-marker', 'doc-fold', 'doc-section-fold'];
export function openInView(view, { body = null, fold = null, follows = false, drawn = false }) {
  if (body) return body === 'high' || view === 'all';
  if (fold === 'low') return view === 'all';
  if (fold === 'normal') return view !== 'high';
  return follows ? view === 'all' || drawn : null;
}

export function Fold({ onOpen, open = false, ...props }) {
  const ref = useRef(null);
  const view = useContext(ViewContext);
  // one drawn after the view was set (in a copy or a preview) starts as the
  // view has it, and keeps how it was drawn for when the view changes
  const [start] = useState(() => {
    const follows = FOLLOWS_VIEW.includes(props.className);
    const inView = view && openInView(view, { body: props['data-body'], fold: props['data-fold'], follows, drawn: open });
    return inView == null ? null : { open: inView, drawn: follows ? String(open) : undefined };
  });
  const opened = useEffectEvent(() => { if (ref.current.open) onOpen?.(); });
  useEffect(opened, []);
  return <details {...props} open={start ? start.open : open} data-drawn-open={start?.drawn} ref={ref} suppressHydrationWarning onToggle={onOpen && ((e) => { if (e.target === e.currentTarget && e.currentTarget.open) onOpen(); })} />;
}

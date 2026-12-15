// A fold in the document: a <details> whose state is the page's (Folds.jsx),
// under its own name (folds.mjs).

import { useCallback, useContext, useEffectEvent, useLayoutEffect, useMemo, useRef } from 'react';
import { AroundContext, FoldActionsContext, FoldsContext, ScopeContext, ViewContext } from './context.mjs';
import { foldId, openInView } from './folds.mjs';
import { useSpot } from './spots.mjs';

// The fold of this kind here: { id, open, set(open) }. `drawn`: whether the document has it open. `high`: its item is rated Look.
export function useFold(kind, { drawn = false, high = false } = {}) {
  const id = foldId(useContext(ScopeContext), kind);
  const view = useContext(ViewContext);
  const folds = useContext(FoldsContext);
  const { setFold } = useContext(FoldActionsContext);
  return { id, open: folds[id]?.open ?? openInView(kind, view, { drawn, high }), set: (open) => setFold(id, open) };
}

export function Details({ fold, children, ...props }) {
  const { id, open, set } = fold;
  const ref = useRef(null);
  const outside = useContext(AroundContext);
  const around = useMemo(() => [...outside, { id, open }], [outside, id, open]);
  const spot = useSpot([`fold:${id}`], { around });
  const hold = useCallback((el) => {
    ref.current = el;
    return spot(el);
  }, [spot]);
  // It may be open before React has the page: the browser opens the folds
  // around what an address names, and a reader can be quicker than the
  // script. React leaves the element as it is then, so this takes it up.
  const takeUp = useEffectEvent(() => { if (ref.current.open !== open) set(ref.current.open); });
  useLayoutEffect(() => takeUp(), []);
  return (
    <details
      {...props}
      ref={hold}
      open={open}
      suppressHydrationWarning
      onToggle={(e) => { if (e.target === e.currentTarget && e.currentTarget.open !== open) set(e.currentTarget.open); }}
    >
      <AroundContext.Provider value={around}>{children}</AroundContext.Provider>
    </details>
  );
}

export function Fold({ kind, drawn, high, ...props }) {
  return <Details fold={useFold(kind, { drawn, high })} {...props} />;
}

// The folds that are not as the detail view has them (folds.mjs), held
// around the page, and around each preview for its own.

import { useMemo, useState } from 'react';
import { FoldActionsContext, FoldsContext } from './context.mjs';
import { forView, kindOf } from './folds.mjs';

const changeAll = (folds, change) => Object.fromEntries(Object.entries(folds).map(([id, f]) => [id, change(f)]));

export function Folds({ view, children }) {
  const [folds, setFolds] = useState({});
  const [seen, setSeen] = useState(view);
  if (seen !== view) {
    setSeen(view);
    if (seen !== null) setFolds(forView);
  }
  const actions = useMemo(() => ({
    // the reader opened or closed one: it is no jump's any more
    setFold: (id, open) => setFolds((f) => ({ ...f, [id]: { open } })),
    // opens these, for the jump `by` when there is one; an item a jump shows whole stays so, whatever Back does
    openFolds: (ids, by) => setFolds((f) => ({ ...f, ...Object.fromEntries(ids.map((id) => [id, by && kindOf(id) !== 'shown' ? { open: true, by } : { open: true }])) })),
    // Back and Forward: what the jumps `undone` opened closes, what those `redone` opened opens again
    moveFolds: (undone, redone) => setFolds((f) => changeAll(f, (x) => (undone.includes(x.by) ? { ...x, open: false } : redone.includes(x.by) ? { ...x, open: true } : x))),
    // those kept from before a reload
    putFolds: (kept) => setFolds((f) => ({ ...f, ...kept })),
  }), []);
  return (
    <FoldActionsContext.Provider value={actions}>
      <FoldsContext.Provider value={folds}>{children}</FoldsContext.Provider>
    </FoldActionsContext.Provider>
  );
}

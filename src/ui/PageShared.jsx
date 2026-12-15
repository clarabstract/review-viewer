// What the parts of the page that need no server (the phone menu, the
// contents) and the parts that do share, held around them all:
//
//   first         how many things rated Look are left to decide (selectReview's
//                 first), null until the review is in
//   changes       the comparison on show: { tally, only }, its words and whether
//                 only what changed shows; null when there is none
//   changesSlot   the place in the contents for the "what changed" control
//
// Each is handed up by the part that has it. On the server nothing is.

import { createContext, useContext, useMemo, useState } from 'react';

const nothing = () => {};
const PageSharedContext = createContext({ first: null, setFirst: nothing, changes: null, setChanges: nothing, changesSlot: null, setChangesSlot: nothing });
export const usePageShared = () => useContext(PageSharedContext);

export function PageShared({ children }) {
  const [first, setFirst] = useState(null);
  const [changes, setChanges] = useState(null);
  const [changesSlot, setChangesSlot] = useState(null);
  const value = useMemo(() => ({ first, setFirst, changes, setChanges, changesSlot, setChangesSlot }), [first, changes, changesSlot]);
  return <PageSharedContext.Provider value={value}>{children}</PageSharedContext.Provider>;
}

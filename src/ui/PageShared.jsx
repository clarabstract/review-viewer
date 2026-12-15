// What the parts of the page that need no server (the phone menu) show of
// the parts that do, held around them all (mounts.jsx):
//
//   first     how many things rated Look are left to decide (selectReview's
//             first), null until the review is in
//   changes   the comparison on show: { tally, only }, its words and whether
//             only what changed shows; null when there is none
//
// Each is handed up by the part that has it.

import { createContext, useContext, useState } from 'react';

const PageSharedContext = createContext(null);
export const usePageShared = () => useContext(PageSharedContext);

export function PageShared({ children }) {
  const [first, setFirst] = useState(null);
  const [changes, setChanges] = useState(null);
  return <PageSharedContext.Provider value={{ first, setFirst, changes, setChanges }}>{children}</PageSharedContext.Provider>;
}

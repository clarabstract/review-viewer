// What floats over the page, and which of it is on top: the preview, the
// rating's popup, the thread panel, the progress panel, in that order
// whatever opened first, as they are drawn. Opening the thread panel closes
// the progress panel; the other way round both can be open. Escape closes the one on top alone: each has it
// (useDismiss) only while TopmostContext names it. What is in one of them (a
// commit's message) or over them all (the diagram viewer, the dialogs) takes
// the key before it gets that far.
//
// Not around the page itself: React would look through all of it for what
// uses these each time one opens or closes.

import { useContext, useState } from 'react';
import { OpenPillContext, OverlaysContext, ShownPreviewContext, TopmostContext } from '../doc/context.mjs';

export function Overlays({ children }) {
  const overlays = useState({ progress: false, panel: false });
  const [{ progress, panel }] = overlays;
  const preview = useContext(ShownPreviewContext);
  const why = useContext(OpenPillContext);
  const top = preview ? 'preview' : why ? 'why' : panel ? 'panel' : progress ? 'progress' : null;
  return (
    <OverlaysContext.Provider value={overlays}>
      <TopmostContext.Provider value={top}>{children}</TopmostContext.Provider>
    </OverlaysContext.Provider>
  );
}

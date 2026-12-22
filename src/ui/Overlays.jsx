// What floats over the page, and which of it is on top: the preview, the
// rating's popup, the thread panel, the progress panel, in that order
// whatever opened first, as they are drawn. Opening the thread panel closes
// the progress panel; the other way round both can be open. Escape closes the one on top alone: each has it
// (useDismiss) only while TopmostContext names it. What is in one of them (a
// commit's message) or over them all (the diagram viewer, the dialogs) takes
// the key before it gets that far.
//
// Around the page (`page`) and what floats over it (`children`), since both
// open a thread. What is open is given to `children` alone: React would look
// through all of the page for what uses it each time one opens or closes.
// The page gets only the ways to open a thread, the same functions throughout.

import { useEffectEvent as useHandler } from '@floating-ui/react/utils'; // the same function throughout, with the state as it is when called
import { useContext, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { JumpContext, OpenPillContext, OpenThreadContext, OverlaysContext, ReviewContext, ShownPreviewContext, SpotsContext, TopmostContext } from '../doc/context.mjs';

// What the panel opened by, for as long as it is open: a bubble, or the top
// of the preview it is in (`from`), which closes as the panel opens, so that
// is remembered by where it was beside the name it opened from. When that is
// gone from the page, or folded away, it is where it last was.
function anchorOf(el, from) {
  const at = (r) => ({ x: r.left, y: r.top, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
  const box = from ? { ...at(from), bottom: from.top, height: 0 } : at(el.getBoundingClientRect());
  const start = el.getBoundingClientRect();
  const page = { left: box.left + window.scrollX, top: box.top + window.scrollY };
  const moved = (left, top) => ({ ...box, x: left, y: top, left, top, right: left + box.width, bottom: top + box.height });
  return {
    contextElement: el,
    getBoundingClientRect() {
      const now = el.isConnected ? el.getBoundingClientRect() : null;
      if (!now || (!now.width && !now.height)) return moved(page.left - window.scrollX, page.top - window.scrollY);
      if (!from) return now;
      return moved(box.left + now.left - start.left, box.top + now.top - start.top);
    },
  };
}
const isItem = (target) => /^(note|finding|on):/.test(target);

// What the thread panel shows: which target, which box, and where it opened.
// `seq` counts its openings, `turn` whatever changes what its form is for.
const CLOSED = { target: null, mode: 'view', hint: '', done: '', readOnly: false, preview: null, anchor: null, wide: false, beside: null, pinned: false, opener: null, trigger: null, seq: 0, turn: 0 };

export function Overlays({ page, children }) {
  const [open, setOpen] = useState({ progress: false, panel: false });
  const [thread, setThread] = useState(CLOSED);
  const { progress, panel } = open;
  const preview = useContext(ShownPreviewContext); // the preview on show, for a bubble in it
  const why = useContext(OpenPillContext);
  const top = preview ? 'preview' : why ? 'why' : panel ? 'panel' : progress ? 'progress' : null;
  const spots = useContext(SpotsContext);
  const jump = useContext(JumpContext);
  const index = useContext(ReviewContext)?.index;

  function openAt({ target, mode = 'view', opener, preview: within = null, readOnly = false, hint = '' }) {
    const from = within && preview ? spots.find('preview').el.getBoundingClientRect() : null;
    const anchor = from ? anchorOf(preview.trigger, from) : anchorOf(opener);
    flushSync(() => {
      setOpen({ progress: false, panel: true }); // it may be opened by a bubble the progress panel hears no press on
      setThread((v) => ({
        target, mode, hint, done: '', readOnly, preview: within, anchor, opener,
        wide: anchor.getBoundingClientRect().width > 448,
        beside: from || !isItem(target) ? null : spots.around(`card:${target}`, opener)?.el,
        pinned: readOnly, // by the pill, which stays where it is in the window
        trigger: from ? preview.trigger : null, // the bubble goes with the preview
        seq: v.seq + 1,
        turn: v.turn + 1,
      }));
    });
  }
  // the bubble pressed, with the preview it is in, if it is
  const openPanel = useHandler((target, opener, within) => { if (index) openAt({ target, opener, preview: within }); });
  // Opening an item's thread, for the progress widget and Edit first:
  // scrolls to the first place the item's actions sit (opening any fold
  // around it) and opens its thread; false when the item has no actions on
  // the page. A target no longer in the work has no place on the page: with
  // `from` (the widget's row), its thread opens there, to read only.
  const openThread = useHandler((target, { mode, from, hint } = {}) => {
    const found = spots.find(`bubble:${target}`);
    if (!found && from && !index.hasName(target) && index.questions(target).length) {
      openAt({ target, opener: from, readOnly: true });
      return true;
    }
    if (!found) return false;
    jump(found);
    openAt({ target, mode, opener: found.el, hint });
    return true;
  });
  const openers = useMemo(() => ({ openPanel, openThread }), [openPanel, openThread]);
  const overlays = useMemo(() => ({ open, setOpen, thread, setThread }), [open, thread]);
  return (
    <OpenThreadContext.Provider value={openers}>
      {page}
      <OverlaysContext.Provider value={overlays}>
        <TopmostContext.Provider value={top}>{children}</TopmostContext.Provider>
      </OverlaysContext.Provider>
    </OpenThreadContext.Provider>
  );
}

// The preview of what a link or a diagram's box names: one popover for the
// page. The links and boxes say what happens to them (usePreview in
// src/doc/previews.mjs); what is on show is state here, and the popover is
// drawn from it.
//
// A mouse over one shows it after a short delay, and the preview goes soon
// after the mouse has left both. Keyboard focus shows it at once. On touch,
// the first tap on a link previews and the second follows it, except a link
// to something inside a closed fold, which goes there at once; a note badge
// on a map previews on every tap. Escape closes it, and puts focus back on
// what opened it when it was in the preview; ArrowDown goes from that into
// the preview's actions. It stays in the window, beside what opened it where
// there is room.

import { autoUpdate, flip, offset, shift, size, useDismiss, useFloating } from '@floating-ui/react';
import { useEffectEvent as useHandler } from '@floating-ui/react/utils'; // the same function throughout, with the state as it is when called
import { useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useState } from 'react';
import { PreviewsContext, ShownPreviewContext, SpotsContext } from '../doc/context.mjs';
import { GonePreview, Preview, WhyPreview } from '../doc/Preview.jsx';
import { useTravelled } from './ReaderPlace.jsx';
import { focusOn } from './place.mjs';

const SHOW_AFTER = 300;
const HIDE_AFTER = 250;

// Around the page: what is on show, { what, trigger (the element it is for), point }, or null.
export function Previews({ children }) {
  const spots = useContext(SpotsContext);
  const [shown, setShown] = useState(null);
  const [next, setNext] = useState(null); // what is to show once the mouse has rested: { shown (null to put it away), after }
  const [point, setPoint] = useState(null); // where the mouse is, over a target that may be wide (`big`)
  const [touch, setTouch] = useState(false); // whether the last press on a link was a finger's

  const show = (now) => {
    setNext(null);
    setShown(now);
  };
  const due = useEffectEvent(() => show(next.shown?.trigger.isConnected ? { ...next.shown, point } : null));
  useEffect(() => {
    if (!next) return undefined;
    const t = setTimeout(() => due(), next.after);
    return () => clearTimeout(t);
  }, [next]);
  useTravelled(() => show(null));

  const leadsIntoFold = ({ dom }) => Boolean(spots.find(`dom:${dom}`)?.around.some((f) => !f.open));
  const at = (e) => ({ x: e.clientX, y: e.clientY });

  const enter = useHandler((e, what, big) => {
    if (e.pointerType !== 'mouse') return;
    const trigger = e.currentTarget;
    setPoint(big ? at(e) : null);
    setNext(shown?.trigger === trigger ? null : { shown: { what, trigger }, after: SHOW_AFTER });
  });
  const move = useHandler((e) => { if (next?.shown) setPoint(at(e)); });
  const leave = useHandler((e) => { if (e.pointerType === 'mouse') setNext(shown && { shown: null, after: HIDE_AFTER }); });
  const press = useHandler((e) => setTouch(e.pointerType !== 'mouse'));
  // a press puts focus on it too, and then the click says what happens
  const focus = useHandler((e, what) => { if (e.currentTarget.matches(':focus-visible')) show({ what, trigger: e.currentTarget }); });
  const blur = useHandler(() => setNext(shown && { shown: null, after: HIDE_AFTER }));
  const click = useHandler((e, what, { tap, big }) => {
    const trigger = e.currentTarget;
    const again = shown?.trigger === trigger;
    const only = tap === 'only';
    if (only || (tap === 'preview' && touch && !again && !leadsIntoFold(what))) {
      e.preventDefault();
      show(again && touch ? null : { what, trigger, point: big ? at(e) : null });
    } else show(null);
  });
  const stay = useHandler(() => setNext(null));
  const hide = useHandler(() => show(null));

  const actions = useMemo(() => ({ enter, move, leave, press, focus, blur, click, stay, hide }), [enter, move, leave, press, focus, blur, click, stay, hide]);
  return (
    <PreviewsContext.Provider value={actions}>
      <ShownPreviewContext.Provider value={shown}>{children}</ShownPreviewContext.Provider>
    </PreviewsContext.Provider>
  );
}

// beside a big target (a wide box), it goes by the pointer rather than by the box
function referenceOf({ trigger, point }) {
  const r = trigger.getBoundingClientRect();
  if (!point || (r.width <= 260 && r.height <= 80)) return trigger;
  const dx = point.x - r.left;
  const dy = point.y - r.top;
  return {
    contextElement: trigger,
    getBoundingClientRect() {
      const { left, top } = trigger.getBoundingClientRect();
      const x = left + dx;
      const y = top + dy;
      return { x, y, left: x, top: y, right: x + 1, bottom: y + 1, width: 1, height: 1 };
    },
  };
}

const PLACING = [
  offset(8),
  // beside it, below, above: where it fits whole, else the roomier of below and above, scrolling inside
  flip({ padding: 8, crossAxis: false, fallbackPlacements: ['bottom', 'top', 'left-start'] }),
  shift({ padding: 8 }),
  size({ padding: 8, apply: ({ availableHeight, elements }) => Object.assign(elements.floating.style, { maxHeight: `min(26rem, ${Math.max(120, availableHeight)}px)` }) }),
];

export function PreviewPopover() {
  const shown = useContext(ShownPreviewContext);
  const { stay, leave, hide } = useContext(PreviewsContext);
  const reference = useMemo(() => shown && referenceOf(shown), [shown]);
  const { refs, floatingStyles, elements, context } = useFloating({
    open: Boolean(shown),
    onOpenChange: (open) => { if (!open) hide(); },
    placement: 'right-start',
    transform: false,
    middleware: PLACING,
    whileElementsMounted: autoUpdate,
  });
  useLayoutEffect(() => refs.setPositionReference(reference), [refs, reference]);
  // a press anywhere else puts it away; one on what opened it is that one's to answer
  useDismiss(context, { escapeKey: false, outsidePressEvent: 'click', outsidePress: (e) => !shown?.trigger.contains(e.target) });

  // Escape goes to the topmost of what is over the page, which main.jsx has in order
  const onKey = useEffectEvent((e) => {
    if (!shown || e.defaultPrevented) return;
    const { trigger } = shown;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (elements.floating.contains(document.activeElement)) focusOn(trigger);
      hide();
    } else if (e.key === 'ArrowDown' && !e.altKey && !e.ctrlKey && !e.metaKey && trigger.contains(document.activeElement)) {
      const action = elements.floating.querySelector('.ia-acts button');
      if (!action) return;
      e.preventDefault();
      action.focus();
    }
  });
  useEffect(() => {
    const on = (e) => onKey(e);
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, []);

  const what = shown?.what;
  return (
    <div
      className="rv-peek"
      data-preview=""
      role="region"
      aria-label="Preview"
      tabIndex={-1} // a press on its text takes focus, so leaving what opened it doesn't put it away
      hidden={!shown}
      ref={refs.setFloating}
      style={floatingStyles}
      onPointerEnter={stay}
      onPointerLeave={leave}
      onFocus={stay}
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) hide(); }}
    >
      {what?.gone ? <GonePreview key={what.gone.key} row={what.gone} /> : what?.why ? <WhyPreview why={what.why} /> : what ? <Preview key={what.dom} dom={what.dom} /> : null}
    </div>
  );
}

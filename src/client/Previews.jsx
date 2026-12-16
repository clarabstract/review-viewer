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

import { autoUpdate, flip, offset, shift, useDismiss, useFloating, useInteractions } from '@floating-ui/react';
import { useEffectEvent as useHandler } from '@floating-ui/react/utils'; // the same function throughout, with the state as it is when called
import { useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useState } from 'react';
import { PreviewsContext, ShownPreviewContext, SpotsContext, usePlaces } from '../doc/context.mjs';
import { GonePreview, Preview, WhyPreview } from '../doc/Preview.jsx';
import { useRoom } from '../ui/room.mjs';
import { useSpot } from '../doc/spots.mjs';
import { useTravelled } from './ReaderPlace.jsx';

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
  const places = usePlaces();
  const key = useHandler((e) => {
    if (e.key !== 'ArrowDown' || e.altKey || e.ctrlKey || e.metaKey || shown?.trigger !== e.currentTarget) return;
    const action = spots.find(`preview:bubble:${places.get(shown.what.dom)?.item?.target}`);
    if (!action) return;
    e.preventDefault();
    action.el.focus();
  });
  const stay = useHandler(() => setNext(null));
  const hide = useHandler(() => show(null));

  const actions = useMemo(() => ({ enter, move, leave, press, focus, blur, click, key, stay, hide }), [enter, move, leave, press, focus, blur, click, key, stay, hide]);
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
];

export function PreviewPopover() {
  const shown = useContext(ShownPreviewContext);
  const { stay, leave, hide } = useContext(PreviewsContext);
  const [room, maxHeight] = useRoom(120);
  const reference = useMemo(() => shown && referenceOf(shown), [shown]);
  const { refs, floatingStyles, elements, context } = useFloating({
    open: Boolean(shown),
    onOpenChange: (open, _e, why) => {
      // Escape gives focus back to what opened it
      if (why === 'escape-key' && elements.floating.contains(document.activeElement)) shown.trigger.focus({ preventScroll: true });
      hide();
    },
    placement: 'right-start',
    transform: false,
    middleware: [...PLACING, room],
    whileElementsMounted: autoUpdate,
  });
  useLayoutEffect(() => refs.setPositionReference(reference), [refs, reference]);
  // a press anywhere else puts it away; one on what opened it is that one's to answer
  const { getFloatingProps } = useInteractions([useDismiss(context, { outsidePressEvent: 'click', outsidePress: (e) => !shown?.trigger.contains(e.target) })]);
  const spot = useSpot(['preview']);
  const setPopover = useMemo(() => (el) => {
    refs.setFloating(el);
    return spot(el);
  }, [refs, spot]);

  const what = shown?.what;
  return (
    <div
      className="rv-peek"
      data-preview=""
      role="region"
      aria-label="Preview"
      hidden={!shown}
      ref={setPopover}
      style={maxHeight === null ? floatingStyles : { ...floatingStyles, maxHeight: `min(26rem, ${maxHeight}px)` }}
      {...getFloatingProps({
        tabIndex: -1, // a press on its text takes focus, so leaving what opened it doesn't put it away
        onPointerEnter: stay,
        onPointerLeave: leave,
        onFocus: stay,
        onBlur: (e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) hide(); },
      })}
    >
      {what?.gone ? <GonePreview key={what.gone.key} row={what.gone} /> : what?.why ? <WhyPreview why={what.why} /> : what ? <Preview key={what.dom} dom={what.dom} /> : null}
    </div>
  );
}

// Peek: a link to an item on the page (a.ref) and any element with
// data-peek="<id>" show a preview of what they name in one shared popover, on
// hover (after a short delay), focus or tap. What data-peek names, else
// where the link goes. What it shows is drawn from the document (Preview.jsx).
//
// On touch, the first tap on a link previews and the second follows it,
// except a link to something inside a closed fold, which goes there at once; a
// note badge on a map previews on every tap. Escape closes it and puts focus
// back on what opened it; ArrowDown goes from that into the preview's
// actions. It stays in the window, beside what opened it where there is room.
//
// The links are all over the page, some in markup the server drew (a
// diagram's), so one listener on the document hears them all.
//
// `peek`: what it shows, { dom, trigger, point }, or null. The panel opened
// from a preview needs it too, so it is held around both (main.jsx).

import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/react';
import { useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo } from 'react';
import { flushSync } from 'react-dom';
import { SpotsContext, usePlaces } from '../doc/context.mjs';
import { Preview } from '../doc/Preview.jsx';
import { useTravelled } from './ReaderPlace.jsx';
import { decoded } from './place.mjs';

const TRIGGER = '[data-peek], a.ref[href^="#"]';

// an item's own title (a copy's, which links to the item) previews nothing: the card is already in view
const triggerOf = (el) => {
  const t = el?.closest?.(TRIGGER);
  return t && !t.closest('.doc-head > h4') ? t : null;
};
// a box in the full-screen diagram viewer (DiagramViewer.jsx): a tap
// follows it at once, leaving the viewer, as a click does on a desktop
const inViewer = (t) => Boolean(t.closest('.rv-viewer'));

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

export function Peek({ peek, setPeek }) {
  const places = usePlaces();
  const spots = useContext(SpotsContext);
  const reference = useMemo(() => peek && referenceOf(peek), [peek]);
  const { refs, floatingStyles, elements } = useFloating({ open: Boolean(peek), placement: 'right-start', transform: false, middleware: PLACING, whileElementsMounted: autoUpdate });
  useLayoutEffect(() => refs.setPositionReference(reference), [refs, reference]);
  const hide = () => setPeek(null);
  useTravelled(hide);

  // the element id of what it names, when that is something on the page
  const named = (t) => {
    const href = t.getAttribute('href') || '';
    return [t.getAttribute('data-peek'), href.startsWith('#') ? decoded(href.slice(1)) : null].find((id) => id && places.has(id)) ?? null;
  };
  const spotOf = (t) => spots.find(`dom:${named(t)}`);
  const inClosedFold = (t) => Boolean(spotOf(t)?.around.some((f) => !f.open));
  // inside what it names: already showing where it is
  const inPlace = (t) => {
    const spot = spotOf(t);
    return !spot || spot.el.contains(t);
  };
  const inPop = (el) => Boolean(elements.floating?.contains(el));
  const show = (trigger, point) => {
    const dom = named(trigger);
    if (dom) flushSync(() => setPeek({ dom, trigger, point }));
  };
  // the handlers, with what is on the page when they are called
  const on = {
    isOpenFor: (t) => peek?.trigger === t,
    over(t) { return !inPop(t) && !inPlace(t); },
    show,
    hide: () => { if (peek) hide(); },
    focusIn(el, point) {
      const t = triggerOf(el);
      if (t && !inPop(t) && !inPlace(t) && !inViewer(t)) show(t, point);
      else if (!inPop(el) && peek) hide();
    },
    key(e) {
      if (!peek || e.defaultPrevented) return false;
      if (e.key === 'Escape') {
        e.preventDefault();
        hide();
        return true;
      }
      if (e.key === 'ArrowDown' && !e.altKey && !e.ctrlKey && !e.metaKey && peek.trigger.contains(document.activeElement)) {
        const b = elements.floating?.querySelector('.ia-acts button');
        if (b) {
          e.preventDefault();
          b.focus();
        }
      }
      return false;
    },
    click(e, { touch, atPress, point }) {
      const t = triggerOf(e.target);
      const outside = t && !inPop(t);
      if (outside && t.classList.contains('badge')) {
        e.preventDefault();
        if (peek?.trigger === t && touch) hide();
        else show(t, point);
      } else if (outside && t.tagName.toLowerCase() === 'a' && touch && atPress !== t && !inPlace(t) && !inClosedFold(t) && !inViewer(t)) {
        e.preventDefault(); // the first tap previews, the second follows the link
        show(t, point);
      } else if (!inPop(e.target) && peek) hide();
    },
    inPop,
    trigger: () => peek?.trigger ?? null,
  };
  const call = useEffectEvent((name, ...args) => on[name](...args));

  useEffect(() => {
    let timer = 0; // to show one, or to put it away
    let pointer = 'mouse';
    let refocusing = false;
    let atPress = null; // focus opens the preview mid-tap, before the click
    let point = null;
    const later = (f, ms) => {
      clearTimeout(timer);
      timer = setTimeout(f, ms);
    };
    const hideSoon = () => later(() => call('hide'), 250);
    const listen = (type, fn, opts) => {
      document.addEventListener(type, fn, opts);
      return () => document.removeEventListener(type, fn, opts);
    };
    const offs = [
      listen('pointerdown', (e) => { pointer = e.pointerType || 'mouse'; atPress = call('trigger'); }, true),
      listen('pointermove', (e) => { point = { x: e.clientX, y: e.clientY }; }, true),
      listen('pointerover', (e) => {
        if (e.pointerType !== 'mouse') return;
        if (call('inPop', e.target)) { clearTimeout(timer); return; }
        const t = triggerOf(e.target);
        if (!t) return;
        if (call('isOpenFor', t)) clearTimeout(timer);
        else if (call('over', t)) later(() => { if (t.isConnected) call('show', t, point); }, 300);
      }),
      listen('pointerout', (e) => {
        const t = triggerOf(e.target);
        const left = t && !call('inPop', t) ? !t.contains(e.relatedTarget) : call('inPop', e.target) && !call('inPop', e.relatedTarget);
        if (left) hideSoon();
      }),
      listen('focusin', (e) => {
        if (refocusing) return;
        clearTimeout(timer);
        call('focusIn', e.target, point);
      }),
      listen('focusout', (e) => { if (triggerOf(e.target) && !call('inPop', e.relatedTarget)) hideSoon(); }),
      listen('keydown', (e) => {
        const t = call('trigger');
        if (!call('key', e)) return;
        clearTimeout(timer);
        refocusing = true;
        t.focus?.({ preventScroll: true });
        refocusing = false;
      }),
      listen('click', (e) => {
        clearTimeout(timer);
        call('click', e, { touch: pointer !== 'mouse', atPress, point });
      }),
    ];
    return () => {
      for (const off of offs) off();
      clearTimeout(timer);
    };
  }, []);

  return (
    <div className="rv-peek" data-preview="" role="region" aria-label="Preview" hidden={!peek} ref={refs.setFloating} style={floatingStyles}>
      {peek && <Preview key={peek.dom} dom={peek.dom} />}
    </div>
  );
}

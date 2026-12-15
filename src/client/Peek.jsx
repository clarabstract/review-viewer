// Peek: a link to an item on the page (a.ref) and any element with
// data-peek="<id>" show a preview of what they name in one shared popover, on
// hover (after a short delay), focus or tap. What data-peek names, else
// where the link goes. What it shows is drawn from the document (Preview.jsx).
//
// On touch, the first tap on a link previews and the second follows it,
// except a link to something inside a closed fold, which goes there at once; a
// note badge on a map previews on every tap. Escape closes it and puts focus
// back on what opened it. It stays in the window, beside what opened it
// where there is room.

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { usePlaces } from '../doc/context.mjs';
import { Preview } from '../doc/Preview.jsx';
import { decoded } from './place.mjs';

const TRIGGER = '[data-peek], a.ref[href^="#"]';

const idOf = (t) => {
  const href = t.getAttribute('href') || '';
  return [t.getAttribute('data-peek'), href.startsWith('#') ? decoded(href.slice(1)) : null];
};

// beside the trigger where there is room, else below it; inside the window
function place(pop, t, point) {
  let r = t.getBoundingClientRect();
  // beside a big target (a wide box), place by the pointer rather than by the box
  if ((r.width > 260 || r.height > 80) && point) r = { left: point.x, right: point.x + 1, top: point.y, bottom: point.y + 1, width: 1, height: 1 };
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.innerHeight;
  pop.style.left = '0px';
  pop.style.top = '0px';
  pop.style.maxHeight = '';
  const w = pop.offsetWidth;
  let h = pop.offsetHeight;
  const cy = Math.max(8, Math.min(r.top, vh - h - 8));
  const mid = r.left + r.width / 2 - w / 2;
  const options = [[r.right + 8, cy], [mid, r.bottom + 8], [mid, r.top - h - 8], [r.left - w - 8, cy]];
  const pick = options.find((o) => o[0] >= 8 && o[0] + w <= vw - 8 && o[1] >= 8 && o[1] + h <= vh - 8) || options[1];
  const x = Math.max(8, Math.min(pick[0], vw - w - 8));
  let y = Math.max(8, Math.min(pick[1], vh - h - 8));
  // nowhere beside it is tall enough: take the roomier side of it and scroll inside the popover
  const covers = y < r.bottom && y + h > r.top && x < r.right && x + w > r.left;
  if (covers) {
    const below = vh - r.bottom - 16;
    const above = r.top - 16;
    const room = Math.max(120, Math.min(Math.max(below, above), h));
    pop.style.maxHeight = `${room}px`;
    h = pop.offsetHeight;
    y = below >= above ? Math.min(r.bottom + 8, vh - h - 8) : Math.max(8, r.top - h - 8);
  }
  pop.style.left = `${x + window.scrollX}px`;
  pop.style.top = `${y + window.scrollY}px`;
}

export function Peek({ page }) {
  const [shown, setShown] = useState(null); // the element id of what the preview shows
  const places = usePlaces();
  const pop = useRef(null);

  useEffect(() => {
    const p = pop.current;
    let popFor = null;
    let openTimer = 0;
    let hideTimer = 0;
    let pointer = 'mouse';
    let refocusing = false;
    let openAtPress = null; // focus opens the preview mid-tap, before the click
    let lastPoint = null;

    // an item's own title (a copy's, which links to the item) previews nothing: the card is already in view
    const triggerOf = (el) => {
      const t = el && el.closest ? el.closest(TRIGGER) : null;
      return t && !t.closest('.doc-head > h4') ? t : null;
    };
    // what it names is inside a closed fold: on touch, the tap goes straight
    // there (the page opens the fold on the way), with no preview first
    // a box in the full-screen diagram viewer (DiagramViewer.jsx): a tap
    // follows it at once, leaving the viewer, as a click does on a desktop
    // the element id of what it names, when that is something on the page
    const named = (t) => idOf(t).find((id) => id && places.has(id)) ?? null;
    const targetOf = (t) => document.getElementById(named(t));
    const inViewer = (t) => Boolean(t.closest('.rv-viewer'));
    const inClosedFold = (t) => {
      const el = targetOf(t);
      return Boolean(el && el.parentElement && el.parentElement.closest('details:not([open])'));
    };
    // already showing where it is: the summary of an open fold, or a link inside what it names
    const inPlace = (t) => {
      const el = targetOf(t);
      return !el || el.contains(t) || Boolean(t.parentElement && t.parentElement.open);
    };
    function show(t) {
      const dom = named(t);
      if (!dom) return;
      clearTimeout(hideTimer);
      clearTimeout(openTimer);
      popFor = t;
      flushSync(() => setShown(dom));
      place(p, t, lastPoint);
    }
    function hide() {
      clearTimeout(openTimer);
      clearTimeout(hideTimer);
      if (!popFor) return;
      popFor = null;
      setShown(null); // not at once: the panel taking focus as React draws it calls this
    }
    const hideSoon = () => {
      clearTimeout(openTimer);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(hide, 250);
    };
    page.hidePeek = hide;

    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      return () => target.removeEventListener(type, fn, opts);
    };
    const offs = [
      on(document, 'pointerdown', (e) => { pointer = e.pointerType || 'mouse'; openAtPress = popFor; }, true),
      on(document, 'pointermove', (e) => { lastPoint = { x: e.clientX, y: e.clientY }; }, true),
      on(document, 'pointerover', (e) => {
        const t = triggerOf(e.target);
        if (!t || e.pointerType !== 'mouse' || p.contains(t)) return;
        if (popFor === t) { clearTimeout(hideTimer); return; }
        if (inPlace(t)) return;
        clearTimeout(openTimer);
        openTimer = setTimeout(() => { if (t.isConnected) show(t); }, 300);
      }),
      on(document, 'pointerout', (e) => {
        const t = triggerOf(e.target);
        if (!t || t.contains(e.relatedTarget)) return;
        clearTimeout(openTimer);
        if (popFor === t) hideSoon();
      }),
      on(p, 'pointerenter', () => clearTimeout(hideTimer)),
      on(p, 'pointerleave', hideSoon),
      on(document, 'focusin', (e) => {
        if (refocusing) return;
        const t = triggerOf(e.target);
        if (t && !p.contains(t) && !inPlace(t) && !inViewer(t)) show(t);
        else if (!p.contains(e.target)) hide();
      }),
      on(document, 'focusout', (e) => {
        const t = triggerOf(e.target);
        if (t && !p.contains(e.relatedTarget)) hideSoon();
      }),
      on(document, 'keydown', (e) => {
        if (e.key !== 'Escape' || !popFor) return;
        const t = popFor;
        hide();
        if (t.focus) {
          refocusing = true;
          t.focus({ preventScroll: true });
          refocusing = false;
        }
      }),
      on(document, 'click', (e) => {
        const t = triggerOf(e.target);
        if (t && !p.contains(t) && t.classList.contains('badge')) {
          e.preventDefault();
          if (popFor === t && pointer !== 'mouse') hide();
          else show(t);
        } else if (t && !p.contains(t) && t.tagName.toLowerCase() === 'a' && pointer !== 'mouse' && openAtPress !== t && !inPlace(t) && !inClosedFold(t) && !inViewer(t)) {
          e.preventDefault(); // the first tap previews, the second follows the link
          show(t);
        } else if (!p.contains(e.target)) {
          hide();
        }
      }),
      on(window, 'scroll', () => { if (popFor) place(p, popFor, lastPoint); }, { passive: true }),
      on(window, 'resize', () => { if (popFor) place(p, popFor, lastPoint); }),
    ];
    return () => {
      for (const off of offs) off();
      clearTimeout(openTimer);
      clearTimeout(hideTimer);
      delete page.hidePeek;
    };
  }, [places, page]);

  return (
    <div className="rv-peek" data-preview="" role="region" aria-label="Preview" hidden={!shown} ref={pop}>
      {shown && <Preview key={shown} dom={shown} />}
    </div>
  );
}

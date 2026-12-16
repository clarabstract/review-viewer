// Where the reader is on a ReviewDoc page, in terms that survive a reload:
// the scroll position as the part of the page (spots.mjs) nearest above the
// top of the window, and how far past it the reader is. Layout, measured when
// it is wanted: for ReaderPlace.jsx, ReturnOffer.jsx and what follows them.

// closed details hide their content without taking its box away
export const shown = (el) => (el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0);

// The part nearest above the top of the window, and how far past it the
// reader is. A pinned heading is no use: it stays at the top however far the
// reader goes.
export function scrollAnchor(spots) {
  let best = null;
  for (const { id, el } of spots.parts()) {
    const r = el.getBoundingClientRect();
    if (!r.height || r.top > 1 || (best && r.top <= best.top)) continue;
    if (!shown(el) || getComputedStyle(el).position === 'sticky') continue;
    best = { id, top: r.top };
  }
  return best ? { id: best.id, offset: -best.top } : null;
}

export const here = (spots) => ({ y: window.scrollY, anchor: scrollAnchor(spots) });

export function scrollToPlace(spots, place) {
  const el = place.anchor && spots.find(`dom:${place.anchor.id}`)?.el;
  if (el && shown(el)) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY + place.anchor.offset);
  else window.scrollTo(0, place.y || 0);
}

// The first part that starts in the window, else the one the reader is in: what to hold still while the page around it changes.
export function inView(spots) {
  const top = ({ el }) => el.getBoundingClientRect().top;
  const first = spots.parts().find((p) => shown(p.el) && top(p) > 0 && top(p) < window.innerHeight);
  return first?.el ?? spots.find(`dom:${scrollAnchor(spots)?.id}`)?.el ?? null;
}

export function decoded(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

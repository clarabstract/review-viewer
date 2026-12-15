// Where the reader is on a ReviewDoc page, in terms that survive a reload:
// the scroll position as the element with an id nearest above the top of the
// window, and how far past it the reader is. Layout, read from the page when
// it is wanted: for ReaderPlace.jsx, ReturnOffer.jsx and what follows them.

// Ids that name the same thing after a reload: not the ones made for the
// review controls.
const stableId = (id) => Boolean(id) && !/^(rv|ia)-/.test(id);

// closed details hide their content without taking its box away
export const shown = (el) => (el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0);

// The element with a stable id nearest above the top of the window, and how
// far past it the reader is. A pinned heading is no use: it stays at the top
// however far the reader goes.
export function scrollAnchor(doc = document) {
  let best = null;
  for (const el of doc.querySelectorAll('main [id], .top [id]')) {
    const r = el.getBoundingClientRect();
    if (!r.height || r.top > 1 || (best && r.top <= best.top)) continue;
    if (!stableId(el.id) || !shown(el) || getComputedStyle(el).position === 'sticky') continue;
    best = { id: el.id, top: r.top };
  }
  return best ? { id: best.id, offset: -best.top } : null;
}

export const here = () => ({ y: window.scrollY, anchor: scrollAnchor() });

export function scrollToPlace(place) {
  const el = place.anchor && document.getElementById(place.anchor.id);
  if (el && shown(el)) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY + place.anchor.offset);
  else window.scrollTo(0, place.y || 0);
}

export function decoded(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

// Focus on something that takes none by itself, such as an item: only for as
// long as it has it. `pass`: it is let go at once, and Tab goes on from there.
export function focusOn(el, { pass = false } = {}) {
  const own = el.tabIndex >= 0 || el.hasAttribute('tabindex');
  if (!own) {
    el.setAttribute('tabindex', '-1');
    el.addEventListener('blur', () => el.removeAttribute('tabindex'), { once: true });
  }
  el.focus({ preventScroll: true });
  if (pass) el.blur();
}

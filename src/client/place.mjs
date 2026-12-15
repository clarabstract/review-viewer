// Where the reader is on a ReviewDoc page, in terms that survive a reload:
// folds named by what they are, and the scroll position as the element
// with an id nearest above the top of the window. Plain DOM functions, used
// by the page's behaviours (ReaderPlace.jsx, ReturnOffer.jsx), never while React is drawing.

import { flushSync } from 'react-dom';

// A <details> is named by its nearest ancestor with an id, its classes,
// what it opens (data-fill-from, data-fold) and its summary, plus a count
// among details with the same name, so the name survives content above it
// changing.
export function detailsKeys(doc = document) {
  const seen = {};
  return [...doc.querySelectorAll('details')]
    .filter((d) => !d.closest('[data-preview], [data-copy]'))
    .map((d) => {
      const holder = d.parentElement && d.parentElement.closest('[id]');
      const s = d.querySelector(':scope > summary');
      const name = [holder ? holder.id : '', d.className, d.getAttribute('data-fill-from') || d.getAttribute('data-fold') || '', s ? s.textContent.trim().slice(0, 60) : ''].join('|');
      seen[name] = (seen[name] || 0) + 1;
      return { d, key: `${name}#${seen[name]}` };
    });
}

// Ids that name the same thing after a reload: not the ones made for the
// review controls.
export const stableId = (id) => Boolean(id) && !/^(rv|ia)-/.test(id);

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

// opens or closes a fold; one whose body is drawn when it opens (Page.jsx's useFill) has it at once, so details inside it are there
export function setOpen(d, open) {
  d.open = open;
  if (open && d.hasAttribute('data-fill-from')) flushSync(() => d.dispatchEvent(new Event('toggle')));
}

export function closedAround(el) {
  const out = [];
  for (let n = el; n; n = n.parentElement) if (n.tagName === 'DETAILS' && !n.open) out.push(n);
  return out;
}

export const keysOf = (ds) => (ds.length ? detailsKeys().filter((x) => ds.includes(x.d)).map((x) => x.key) : []);

export function setFolds(keys, open) {
  if (!keys.length) return;
  for (const x of detailsKeys()) if (keys.includes(x.key)) setOpen(x.d, open);
}

export function decoded(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
export const hashId = () => decoded(location.hash.slice(1));

// Opens the folds around the element the address names, and an item the
// detail view folds.
export function openTarget() {
  const id = hashId();
  const el = id ? document.getElementById(id) : null;
  if (!el) return false;
  for (const d of closedAround(el)) setOpen(d, true);
  unfoldItems(el);
  el.scrollIntoView();
  return true;
}

// items the detail view shows only the head of, around `el`, show in full
export function unfoldItems(el) {
  for (let n = el; n; n = n.parentElement) if (n.classList && n.classList.contains('doc-item')) n.classList.add('rv-open');
}

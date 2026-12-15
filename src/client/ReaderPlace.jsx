// The reader's place on a ReviewDoc page: which folds are open and the
// scroll position live in sessionStorage, and go back when the page is
// reloaded (by hand or by the review server's live reload) or reached with
// back/forward. A fresh visit starts from the defaults. The scroll position
// is kept as the nearest element with an id above the top of the window and
// how far past it the reader is (place.mjs), so it survives content above it
// changing height (such as controls added after load).
//
// Every in-page jump is a history entry: Back returns to where the reader
// was when they made it, closing the folds the jump opened, and Forward goes
// where they went, opening them again.
//
// Draws nothing: it gives window.reviewPage savePlace, restoreScroll and
// jumpTo. Before going back or forward it calls the page's hidePeek and
// closeViewer, when there are such.

import { useLayoutEffect } from 'react';
import { closedAround, decoded, detailsKeys, hashId, here, keysOf, openTarget, scrollToPlace, setFolds, setOpen, stableId, unfoldItems } from './place.mjs';

// Keeps the reader's place from now until the function it returns is called.
function keepPlace(page) {
  const PLACE = `review-place:${location.pathname}:${document.title}`;
  const HISTORY = `review-history:${location.pathname}:${document.title}`;
  let restoredPlace = null;

  // ---- History: one entry per jump ----
  // An entry is { id, n, prev, opened, place }: its number, the entry it was
  // reached from, the folds the jump to it opened, and where the reader was
  // when they last left it. It goes into history.state as it is made and
  // left. Back and Forward can't write to the entry being left, so the same
  // records are kept in sessionStorage too, and those are the newer ones.
  let entries = {};
  try {
    entries = JSON.parse(sessionStorage.getItem(HISTORY) || '{}') || {};
  } catch {}
  let cur = null; // the id of the entry on screen
  let jumping = false;
  const keepEntries = () => {
    try {
      sessionStorage.setItem(HISTORY, JSON.stringify(entries));
    } catch {}
  };
  const stamp = () => {
    try {
      history.replaceState({ ...history.state, review: entries[cur] }, '');
    } catch {}
  };
  function newEntry(opened) {
    const from = entries[cur];
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    entries[id] = { id, n: from ? from.n + 1 : 0, prev: from ? cur : null, opened: opened || [] };
    cur = id;
    stamp();
    keepEntries();
  }
  // takes up the entry the browser is on; false if it isn't one of ours
  function adopt(state) {
    const s = state && state.review;
    if (!s) return false;
    if (!entries[s.id]) entries[s.id] = s;
    cur = s.id;
    return true;
  }
  // going back closes what the jumps being undone had opened; going forward opens it again
  function moveFolds(fromId, toId) {
    const from = entries[fromId];
    const to = entries[toId];
    if (!from || !to) return;
    for (let a = from; a && a.n > to.n; a = entries[a.prev]) setFolds(a.opened, false);
    const again = [];
    for (let b = to; b && b.n > from.n; b = entries[b.prev]) again.unshift(b);
    for (const x of again) setFolds(x.opened, true);
  }
  // A fold the reader works themselves is no longer a jump's to open or
  // close. With no keys, none of them is (the detail view was changed).
  function forgetOpened(keys) {
    for (const e of Object.values(entries)) e.opened = keys ? e.opened.filter((k) => !keys.includes(k)) : [];
    keepEntries();
  }

  // Goes to `el`, with `id` as the hash, as one history entry. The place
  // being left is saved on its entry first. Going where the reader already
  // is adds none. `fold` is something at `el` to open too, in the same jump.
  function jump(el, id, block, fold) {
    const from = here();
    if (entries[cur]) {
      entries[cur].place = from;
      stamp();
      keepEntries();
    }
    restoredPlace = null;
    const closed = closedAround(fold || el);
    for (const d of closed) setOpen(d, true);
    unfoldItems(el);
    const opened = keysOf(closed);
    let pushed = Boolean(id) && id !== hashId();
    if (pushed) {
      jumping = true;
      location.hash = id; // the browser's own jump, so :target follows
      jumping = false;
    }
    if (block === 'center' || !pushed) el.scrollIntoView({ block });
    // the same hash again, but from somewhere else: an entry to come back to
    if (!pushed && (opened.length || Math.abs(window.scrollY - from.y) > 2)) {
      try {
        history.pushState(null, '');
        pushed = true;
      } catch {}
    }
    if (pushed) newEntry(opened);
  }
  // a script's jump, to something that may have no id of its own
  function jumpTo(node, block, fold) {
    if (!node) return;
    let n = node;
    while (n && !stableId(n.id)) n = n.parentElement;
    jump(node, n ? n.id : '', block || 'center', fold);
    if (node.focus) {
      if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
      node.focus({ preventScroll: true });
    }
  }

  function onPop(e) {
    const s = e.state && e.state.review;
    // our own jump, still being made or just made
    const now = history.state && history.state.review;
    if (jumping || (s ? s.id === cur : now && now.id === cur)) return;
    // the page hasn't moved yet: this is still where the reader was
    if (entries[cur]) entries[cur].place = here();
    restoredPlace = null;
    if (page.hidePeek) page.hidePeek();
    if (page.closeViewer) page.closeViewer();
    const from = cur;
    if (adopt(e.state)) {
      moveFolds(from, cur);
      const to = entries[cur];
      const target = document.getElementById(hashId());
      if (to.place) scrollToPlace(to.place);
      else if (target) target.scrollIntoView();
      else window.scrollTo(0, 0);
      keepEntries();
    } else {
      // a hash the browser followed by itself, such as one typed in the address bar
      const el = document.getElementById(hashId());
      newEntry(el ? keysOf(closedAround(el)) : []);
      openTarget();
    }
  }
  // A link to something on this page. Listened for on window, so anything
  // that takes the click for itself (a first tap that previews) has done so.
  function onClick(e) {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || a.getAttribute('target')) return;
    const id = decoded(a.getAttribute('href').slice(1));
    const el = id && document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    jump(el, id, 'start');
  }
  function onSummary(e) {
    const s = e.target.closest && e.target.closest('summary');
    if (s && !e.target.closest('a[href]')) forgetOpened(keysOf([s.parentElement]));
  }

  // ---- Keeping and restoring the place ----
  function savePlace() {
    const open = {};
    for (const x of detailsKeys()) open[x.key] = x.d.open;
    const at = here();
    if (entries[cur]) entries[cur].place = at;
    keepEntries();
    try {
      sessionStorage.setItem(PLACE, JSON.stringify({ y: at.y, anchor: at.anchor, open, at: cur }));
    } catch {}
  }
  // puts the reader back again after something (the review server's
  // controls) changed the page's height above them
  function restoreScroll() {
    if (restoredPlace) scrollToPlace(restoredPlace);
  }
  function restorePlace() {
    const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    const again = Boolean(nav) && (nav.type === 'reload' || nav.type === 'back_forward');
    const known = adopt(history.state);
    if (!known) newEntry([]);
    if (!again) return false;
    let place = null;
    try {
      place = JSON.parse(sessionStorage.getItem(PLACE) || 'null');
    } catch {}
    if (!place || !place.open) return false;
    // opening a copy fills it, which adds details inside it: go round until nothing changes
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      for (const x of detailsKeys()) {
        if (!Object.prototype.hasOwnProperty.call(place.open, x.key) || x.d.open === place.open[x.key]) continue;
        setOpen(x.d, place.open[x.key]);
        changed = true;
      }
      if (!changed) break;
    }
    // the folds were saved on the entry last on screen, which may not be this one
    if (known) moveFolds(place.at, cur);
    restoredPlace = (known && entries[cur].place) || place;
    restoreScroll();
    return true;
  }

  Object.assign(page, { savePlace, restoreScroll, jumpTo });
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  let saveTimer = 0;
  const saveSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(savePlace, 300);
  };
  // a reload at a hash may scroll to it after this has run
  const onLoad = () => setTimeout(restoreScroll, 0);
  // the detail view sets every fold afresh
  const view = new MutationObserver(() => forgetOpened());
  view.observe(document.documentElement, { attributes: true, attributeFilter: ['data-view'] });
  window.addEventListener('popstate', onPop);
  window.addEventListener('click', onClick);
  document.addEventListener('click', onSummary, true);
  window.addEventListener('pagehide', savePlace);
  window.addEventListener('beforeunload', savePlace);
  document.addEventListener('toggle', saveSoon, true);
  window.addEventListener('scroll', saveSoon, { passive: true });
  window.addEventListener('load', onLoad);
  // what the address names is a place to go back to as well: controls drawn above it later would push it off the screen
  if (!restorePlace() && openTarget()) restoredPlace = here();
  return () => {
    clearTimeout(saveTimer);
    view.disconnect();
    window.removeEventListener('popstate', onPop);
    window.removeEventListener('click', onClick);
    document.removeEventListener('click', onSummary, true);
    window.removeEventListener('pagehide', savePlace);
    window.removeEventListener('beforeunload', savePlace);
    document.removeEventListener('toggle', saveSoon, true);
    window.removeEventListener('scroll', saveSoon);
    window.removeEventListener('load', onLoad);
  };
}

export function ReaderPlace({ page }) {
  // once React is done drawing, and before the browser paints: opening a fold may draw what is in it
  useLayoutEffect(() => {
    let stop = null;
    let gone = false;
    queueMicrotask(() => { if (!gone) stop = keepPlace(page); });
    return () => {
      gone = true;
      stop?.();
    };
  }, [page]);
  return null;
}

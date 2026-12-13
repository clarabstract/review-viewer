// The reader's place on a ReviewDoc page: which folds are open and the
// scroll position live in sessionStorage, and go back when the page is
// reloaded (by hand or by the review server's live reload) or reached with
// back/forward. A fresh visit starts from the defaults. The scroll position
// is kept as the nearest element with an id above the top of the window and
// how far past it the reader is (place.mjs), so it survives content above it
// changing height (such as controls added after load).
//
// Draws nothing: it gives window.reviewPage savePlace, restoreScroll and
// jumpTo.

import { useLayoutEffect } from 'react';
import { closedAround, detailsKeys, here, openTarget, scrollToPlace, setOpen, unfoldItems } from './place.mjs';

export function ReaderPlace({ page }) {
  useLayoutEffect(() => {
    const PLACE = `review-place:${location.pathname}:${document.title}`;
    let restoredPlace = null;

    function savePlace() {
      const open = {};
      for (const x of detailsKeys()) open[x.key] = x.d.open;
      const at = here();
      try {
        sessionStorage.setItem(PLACE, JSON.stringify({ y: at.y, anchor: at.anchor, open }));
      } catch {}
    }
    // puts the reader back again after something (the review server's
    // controls) changed the page's height above them
    function restoreScroll() {
      if (restoredPlace) scrollToPlace(restoredPlace);
    }

    // a script's jump, to something that may have no id of its own
    function jumpTo(node, block = 'center', fold) {
      if (!node) return;
      restoredPlace = null;
      for (const d of closedAround(fold || node)) setOpen(d, true);
      unfoldItems(node);
      node.scrollIntoView({ block });
      if (node.focus) {
        if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
        node.focus({ preventScroll: true });
      }
    }

    function restorePlace() {
      const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      const again = Boolean(nav) && (nav.type === 'reload' || nav.type === 'back_forward');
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
      restoredPlace = place;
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
    const onHash = () => openTarget();
    // a reload at a hash may scroll to it after this has run
    const onLoad = () => setTimeout(restoreScroll, 0);
    window.addEventListener('pagehide', savePlace);
    window.addEventListener('beforeunload', savePlace);
    document.addEventListener('toggle', saveSoon, true);
    window.addEventListener('scroll', saveSoon, { passive: true });
    window.addEventListener('hashchange', onHash);
    window.addEventListener('load', onLoad);
    if (!restorePlace()) openTarget();
    return () => {
      clearTimeout(saveTimer);
      window.removeEventListener('pagehide', savePlace);
      window.removeEventListener('beforeunload', savePlace);
      document.removeEventListener('toggle', saveSoon, true);
      window.removeEventListener('scroll', saveSoon);
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('load', onLoad);
    };
  }, [page]);
  return null;
}

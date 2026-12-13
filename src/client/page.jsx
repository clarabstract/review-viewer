// What a ReviewDoc page gives the client scripts (window.reviewPage) and the
// reader: the reader's place kept across a reload and jumps as history
// entries (ReaderPlace.jsx), the offer to go back to where the reader was
// (ReturnOffer.jsx), diagrams full-screen on a narrow screen and the hints
// above them (DiagramViewer.jsx), previews of what links name (Peek.jsx),
// the phone menu's hooks (menu-hooks.mjs), and a folded item that opens on
// a click on its head.
//
// A page that brings its own window.reviewPage (the planner's classic page,
// defined before the bundle runs) keeps it, and none of this is added:
// claimPage() says so before anything else in the bundle touches
// window.reviewPage.

import { DiagramHints, DiagramViewer } from './DiagramViewer.jsx';
import { menuHooks } from './menu-hooks.mjs';
import { PAGE_CSS } from './page-css.mjs';
import { Peek } from './Peek.jsx';
import { ReaderPlace } from './ReaderPlace.jsx';
import { ReturnOffer } from './ReturnOffer.jsx';

// window.reviewPage, made here, or null when the page has its own
export function claimPage() {
  if (window.reviewPage && window.reviewPage.savePlace) return null;
  return window.reviewPage || (window.reviewPage = {});
}

// Once the page's markup is all there: the behaviours, drawn now (other
// scripts may call window.reviewPage as soon as this returns).
export function mountPage(mounts, page) {
  if (!page) return false;
  menuHooks(page); // what the phone menu asks of the page
  const style = document.createElement('style');
  style.textContent = PAGE_CSS;
  document.head.appendChild(style);

  // a folded item shows only its head; a click on the head or "show" opens it
  document.addEventListener('click', (e) => {
    const h = e.target.closest && e.target.closest('.doc-item > .doc-head');
    if (!h || e.target.closest('a, input, select, textarea') || (e.target.closest('button') && !e.target.closest('.doc-show'))) return;
    if (getComputedStyle(h).cursor === 'pointer') h.parentElement.classList.add('rv-open');
  });

  mounts.add(
    'page',
    <>
      <ReaderPlace page={page} />
      <ReturnOffer />
      <DiagramViewer page={page} />
      <DiagramHints />
      <Peek page={page} />
    </>,
    document.body,
    { sync: true },
  );
  return true;
}

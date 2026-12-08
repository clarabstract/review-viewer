// The browser side of a ReviewDoc page, bundled with React into
// build/doc-client.js and inlined before the other client scripts. It draws
// the contents sidebar again as a live React component (the server drew it
// once, for a page without scripts), synchronously, so the scripts after it
// (the "what changed" control, the phone menu) find it in place. It also
// gives the page what the client scripts ask of it (window.reviewPage): keep
// and put back the reader's place across a reload, and jump to an element,
// opening any fold around it. And a folded item opens on a click on its head.

import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Sidebar } from './Sidebar.jsx';

const KEY = `review-doc-place:${location.pathname}`;

function savePlace() {
  try {
    sessionStorage.setItem(KEY, String(window.scrollY));
  } catch {}
}

function restoreScroll() {
  let y = null;
  try {
    y = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch {}
  if (y !== null && !location.hash) window.scrollTo(0, Number(y) || 0);
}

function jumpTo(node) {
  if (!node) return;
  for (let d = node.parentElement; d; d = d.parentElement) if (d.tagName === 'DETAILS') d.open = true;
  if (node.tagName === 'DETAILS') node.open = true;
  if (node.classList?.contains('doc-item')) node.classList.add('rv-open');
  node.scrollIntoView({ block: 'start' });
  if (node.focus) {
    if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
    node.focus({ preventScroll: true });
  }
}

const page = window.reviewPage || (window.reviewPage = {});
Object.assign(page, { savePlace, restoreScroll, jumpTo });

// the sidebar, live
const island = document.querySelector('[data-island="sidebar"]');
const data = document.getElementById('review-doc-nav');
if (island && data) {
  const nav = JSON.parse(data.textContent);
  const root = createRoot(island);
  flushSync(() => root.render(<Sidebar nav={nav} live />));
}

// a folded item shows only its head; a click on the head or "show" opens it
document.addEventListener('click', (e) => {
  const h = e.target.closest('.doc-item > .doc-head');
  if (!h || e.target.closest('a, input, select, textarea') || (e.target.closest('button') && !e.target.closest('.doc-show'))) return;
  if (getComputedStyle(h).cursor === 'pointer') h.parentElement.classList.add('rv-open');
});

window.addEventListener('beforeunload', savePlace);
window.addEventListener('hashchange', () => {
  const n = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (n) jumpTo(n);
});

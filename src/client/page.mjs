// What a ReviewDoc page gives the client scripts (window.reviewPage): keep
// and put back the reader's place across a reload, and jump to an element,
// opening any fold around it. A folded item opens on a click on its head.
// A page that brings its own window.reviewPage (the planner's, defined
// before the bundle runs) keeps it, and none of this is added.

const KEY = () => `review-doc-place:${location.pathname}`;

function savePlace() {
  try {
    sessionStorage.setItem(KEY(), String(window.scrollY));
  } catch {}
}

function restoreScroll() {
  let y = null;
  try {
    y = sessionStorage.getItem(KEY());
    sessionStorage.removeItem(KEY());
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

export function installPage() {
  if (window.reviewPage && window.reviewPage.savePlace) return;
  const page = window.reviewPage || (window.reviewPage = {});
  Object.assign(page, { savePlace, restoreScroll, jumpTo });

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
}

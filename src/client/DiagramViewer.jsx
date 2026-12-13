// Diagrams on a narrow screen. Below 700px a diagram is scaled to fit the
// width (page-css.mjs), and a tap on it opens it full-screen at its own
// size, to pan by scrolling and zoom with the buttons. Inside the viewer,
// boxes are links as usual, and following one leaves the viewer. Above each
// diagram, a hint says so on a narrow screen; wider, one says when the
// diagram is wider than its place and scrolls sideways.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const NARROW = '(max-width: 700px)';
const narrowNow = () => Boolean(window.matchMedia && window.matchMedia(NARROW).matches);
// diagrams of the page itself: not the viewer's copy, a preview's or a filled copy's
const ownDiagrams = () => [...document.querySelectorAll('.diagram')].filter((d) => !d.closest('[data-copy], [data-preview], [data-rv-mount]'));

function useNarrow() {
  const [narrow, setNarrow] = useState(narrowNow);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(NARROW);
    const on = () => setNarrow(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', on);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', on); };
  }, []);
  return narrow;
}

export function DiagramViewer({ page }) {
  const narrow = useNarrow();
  const [shown, setShown] = useState(null); // { svg (a copy), label, width, from }
  const [zoom, setZoom] = useState(1);
  const pane = useRef(null);
  const closeBtn = useRef(null);
  const [host] = useState(() => {
    const n = document.createElement('div');
    n.setAttribute('data-rv-mount', '');
    return n;
  });

  useEffect(() => {
    document.body.appendChild(host);
    page.closeViewer = () => setShown(null);
    return () => {
      host.remove();
      delete page.closeViewer;
    };
  }, [host, page]);

  // a tap on a diagram opens it, before anything in it takes the tap
  useEffect(() => {
    if (!narrow || shown) return undefined;
    const onClick = (e) => {
      const d = e.target.closest && e.target.closest('.diagram');
      const svg = d && !d.closest('.rv-viewer') && d.querySelector('svg');
      if (!svg) return;
      e.preventDefault();
      e.stopPropagation();
      const copy = svg.cloneNode(true);
      copy.removeAttribute('style');
      for (const el of copy.querySelectorAll('[id]')) el.removeAttribute('id');
      setZoom(1);
      setShown({ svg: copy, label: svg.getAttribute('aria-label') || 'Diagram', width: svg.viewBox && svg.viewBox.baseVal ? svg.viewBox.baseVal.width : 0, from: d });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [narrow, shown]);

  // open: the copy in the pane, the page behind it still, focus on Close, and back on the diagram after
  useLayoutEffect(() => {
    if (!shown) return undefined;
    const root = document.documentElement;
    pane.current.textContent = '';
    pane.current.appendChild(shown.svg);
    root.classList.add('rv-viewer-open');
    closeBtn.current.focus();
    const onKey = (e) => { if (e.key === 'Escape') setShown(null); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      root.classList.remove('rv-viewer-open');
      if (shown.from && shown.from.focus) {
        if (!shown.from.hasAttribute('tabindex')) shown.from.setAttribute('tabindex', '-1');
        shown.from.focus({ preventScroll: true });
      }
    };
  }, [shown]);

  useLayoutEffect(() => {
    if (!shown || !shown.width) return;
    shown.svg.style.width = `${Math.round(shown.width * zoom)}px`;
    shown.svg.style.height = 'auto';
  }, [shown, zoom]);

  const onPane = (e) => {
    if (e.target.closest('a[href^="#"]')) setShown(null); // following a box's link leaves the viewer
  };
  const by = (f) => () => setZoom((z) => Math.max(0.25, Math.min(3, z * f)));
  return createPortal(
    <div className="rv-viewer" data-copy="" role="dialog" aria-modal="true" aria-label={shown ? shown.label : 'Diagram'} hidden={!shown}>
      <div className="rv-viewer-bar">
        <button type="button" aria-label="Zoom out" onClick={by(0.8)}>
          −
        </button>
        <button type="button" aria-label="Zoom in" onClick={by(1.25)}>
          +
        </button>
        <button type="button" ref={closeBtn} onClick={() => setShown(null)}>
          Close
        </button>
      </div>
      <div className="rv-viewer-pane" ref={pane} onClick={onPane} />
    </div>,
    host,
  );
}

// The hints above each diagram: tap to open it (narrow screens, by the
// style sheet), and scroll sideways when it is wider than its place.
export function DiagramHints() {
  const [hosts] = useState(() =>
    ownDiagrams().map((d) => {
      const n = document.createElement('div');
      n.setAttribute('data-rv-mount', '');
      n.className = 'rv-hints';
      return { d, n };
    }),
  );
  const [wide, setWide] = useState(() => hosts.map(() => false));

  useEffect(() => {
    for (const { d, n } of hosts) d.parentNode.insertBefore(n, d);
    const measure = () => {
      const next = hosts.map(({ d }) => d.scrollWidth > d.clientWidth + 1);
      setWide((was) => (was.every((v, i) => v === next[i]) ? was : next));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      for (const { n } of hosts) n.remove();
    };
  }, [hosts]);

  return hosts.map(({ n }, i) =>
    createPortal(
      <>
        <p className="rv-tap-hint">Tap the diagram to open it full-screen.</p>
        <p className="rv-scroll-hint" hidden={!wide[i]}>
          Wider than the window: scroll sideways.
        </p>
      </>,
      n,
      `hint${i}`,
    ),
  );
}

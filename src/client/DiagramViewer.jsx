// Diagrams on a narrow screen. Below 700px a diagram is scaled to fit the
// width (page-css.mjs), and a tap on it (Diagram in Page.jsx) opens it
// full-screen at its own size, to pan by scrolling and zoom with the
// buttons. Inside the viewer, boxes are links as usual, and following one
// leaves the viewer.

import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DiagramContext } from '../doc/context.mjs';
import { useTravelled } from './ReaderPlace.jsx';
import { focusOn } from './place.mjs';

// the markup as it is shown here: at a size of the viewer's own, not the page's
const unsized = (svg) => svg.replace(/^(\s*<svg\b[^>]*?)\sstyle="[^"]*"/, '$1');
const widthOf = (svg) => Number(/^\s*<svg\b[^>]*?\sviewBox="[\d.-]+ [\d.-]+ ([\d.]+)/.exec(svg)?.[1] ?? 0);

function Viewer({ diagram, onClose }) {
  const { svg, label, from } = diagram;
  const [zoom, setZoom] = useState(1);
  const closeBtn = useRef(null);
  const markup = useMemo(() => ({ __html: unsized(svg) }), [svg]);
  const width = widthOf(svg);
  const onKey = useEffectEvent((e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    onClose();
  });

  // the page behind it is still, focus is on Close, and back on the diagram after
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.add('rv-viewer-open');
    closeBtn.current.focus();
    return () => {
      root.classList.remove('rv-viewer-open');
      if (from.isConnected) focusOn(from);
    };
  }, [from]);
  useEffect(() => {
    const on = (e) => onKey(e);
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, []);

  const by = (f) => () => setZoom((z) => Math.max(0.25, Math.min(3, z * f)));
  return (
    <div className="rv-viewer" data-copy="" role="dialog" aria-modal="true" aria-label={label}>
      <div className="rv-viewer-bar">
        <button type="button" aria-label="Zoom out" onClick={by(0.8)}>
          −
        </button>
        <button type="button" aria-label="Zoom in" onClick={by(1.25)}>
          +
        </button>
        <button type="button" ref={closeBtn} onClick={onClose}>
          Close
        </button>
      </div>
      <div
        className="rv-viewer-pane"
        style={width ? { '--svg-w': `${Math.round(width * zoom)}px` } : undefined}
        onClick={(e) => { if (e.target.closest('a[href^="#"]')) onClose(); }} // following a box's link leaves the viewer
        dangerouslySetInnerHTML={markup}
      />
    </div>
  );
}

// Around the page: DiagramContext opens one, { svg (markup), label, from (the element it is shown in) }.
export function DiagramViewer({ children }) {
  const [diagram, setDiagram] = useState(null);
  useTravelled(() => setDiagram(null));
  return (
    <DiagramContext.Provider value={setDiagram}>
      {children}
      {diagram && <Viewer diagram={diagram} onClose={() => setDiagram(null)} />}
    </DiagramContext.Provider>
  );
}

// Diagrams on a narrow screen. Below 700px a diagram is scaled to fit the
// width (page-css.mjs), and a tap on it (src/doc/Diagram.jsx) opens it
// full-screen at its own size, to pan by scrolling and zoom with the
// buttons. Inside the viewer, boxes are links as usual, and following one
// leaves the viewer.

import { FloatingOverlay } from '@floating-ui/react';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { DiagramContext } from '../doc/context.mjs';
import { Drawing } from '../doc/Diagram.jsx';
import { useTravelled } from './ReaderPlace.jsx';
import { focusOn } from './place.mjs';

function Viewer({ shown, onClose }) {
  const { diagram, label, from } = shown;
  const [zoom, setZoom] = useState(1);
  const closeBtn = useRef(null);
  const onKey = useEffectEvent((e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    onClose();
  });

  // focus is on Close, and back on the diagram after
  useLayoutEffect(() => {
    closeBtn.current.focus();
    return () => { if (from.isConnected) focusOn(from); };
  }, [from]);
  useEffect(() => {
    const on = (e) => onKey(e);
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, []);

  const by = (f) => () => setZoom((z) => Math.max(0.25, Math.min(3, z * f)));
  return (
    <FloatingOverlay lockScroll className="rv-viewer" data-copy="" role="dialog" aria-modal="true" aria-label={label}>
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
      <div className="rv-viewer-pane">
        <Drawing diagram={diagram} size={zoom} previews={false} onFollow={onClose} />
      </div>
    </FloatingOverlay>
  );
}

// Around the page: DiagramContext opens one, { diagram, label, from (the element it is shown in) }.
export function DiagramViewer({ children }) {
  const [shown, setShown] = useState(null);
  useTravelled(() => setShown(null));
  return (
    <DiagramContext.Provider value={setShown}>
      {children}
      {shown && <Viewer shown={shown} onClose={() => setShown(null)} />}
    </DiagramContext.Provider>
  );
}

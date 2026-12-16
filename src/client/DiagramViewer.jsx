// Diagrams on a narrow screen. Below 700px a diagram is scaled to fit the
// width (page-css.mjs), and a tap on it (src/doc/Diagram.jsx) opens it
// full-screen at its own size, to pan by scrolling and zoom with the
// buttons. Inside the viewer, boxes are links as usual, and following one
// leaves the viewer. Back closes it too.

import { FloatingFocusManager, FloatingOverlay, useDismiss, useFloating, useInteractions } from '@floating-ui/react';
import { useEffectEvent as useHandler } from '@floating-ui/react/utils'; // the same function throughout, with the state as it is when called
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { DiagramContext } from '../doc/context.mjs';
import { Drawing } from '../doc/Diagram.jsx';

const OVER = { capture: { escapeKey: true }, outsidePress: false }; // over everything else that Escape closes

function Viewer({ shown, onClose, onFollow }) {
  const { diagram, label, from } = shown;
  const [zoom, setZoom] = useState(1);
  const closeBtn = useRef(null);
  const { refs, context } = useFloating({ open: true, onOpenChange: onClose });
  const { getFloatingProps } = useInteractions([useDismiss(context, OVER)]);
  // Back on the diagram after, before anything a box in it leads to has focus.
  // (The focus manager would give it to the first box in the diagram.)
  useLayoutEffect(() => () => from.focus({ preventScroll: true }), [from]);

  const by = (f) => () => setZoom((z) => Math.max(0.25, Math.min(3, z * f)));
  return (
    <FloatingFocusManager context={context} initialFocus={closeBtn} returnFocus={false}>
      <FloatingOverlay lockScroll className="rv-viewer" data-copy="" ref={refs.setFloating} role="dialog" aria-modal="true" aria-label={label} {...getFloatingProps()}>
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
          <Drawing diagram={diagram} size={zoom} previews={false} onFollow={onFollow} />
        </div>
      </FloatingOverlay>
    </FloatingFocusManager>
  );
}

// Around the page: DiagramContext opens one, { diagram, label, from (the
// element it is shown in) }. While it is open the page has an entry of its own
// in the history (ReaderPlace.jsx has the rest), which Back leaves and a box's
// link takes the place of.
export function DiagramViewer({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [shown, setShown] = useState(null);
  const open = useHandler((what) => {
    setShown(what);
    navigate({ search: location.search, hash: location.hash }, { state: { ...location.state, viewer: true } });
  });
  // reloaded, or come back to, on its entry: there is nothing to show, so off it, or the first Back would do nothing
  const stepOff = useEffectEvent(() => { if (location.state?.viewer) navigate(-1); });
  useEffect(() => stepOff(), []);
  const close = () => {
    setShown(null);
    navigate(-1);
  };
  return (
    <DiagramContext.Provider value={open}>
      {children}
      {shown && location.state?.viewer && <Viewer shown={shown} onClose={close} onFollow={() => setShown(null)} />}
    </DiagramContext.Provider>
  );
}

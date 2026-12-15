// One React root for the whole page, on a hidden host of its own, and
// portals from it into the elements the server drew. React never takes over
// an element it didn't make: what it draws goes into a marker element whose
// server-drawn content it replaces (the sidebar island), or into a host it
// adds itself. Scanners that read the page's text skip [data-rv-root].
//
// add(key, element, node, { sync, served }) draws `element` into `node`; with
// sync it is on the page when add returns (scripts after the bundle need it).
// A `served` part needs the review server: it is drawn inside what serve()
// wraps it in (the Apollo provider and the live connection), and only once
// serve() has been called. serve(wrap) is called once, on a page the review
// server serves; `wrap(children)` returns the element around them. The parts
// that work without a server sit beside it, so they are never drawn again
// from scratch when it comes.

import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { PageShared } from '../ui/PageShared.jsx';

export function createMounts(doc = document) {
  const host = doc.createElement('div');
  host.setAttribute('data-rv-root', '');
  host.hidden = true;
  doc.body.appendChild(host);
  const root = createRoot(host);
  const parts = new Map();
  const served = new Map();
  let wrap = null;
  const portals = (map) => [...map].map(([key, [element, node]]) => createPortal(element, node, key));
  const draw = () => root.render(<PageShared>{portals(parts)}{wrap ? wrap(portals(served)) : null}</PageShared>);
  return {
    add(key, element, node, { sync = false, served: needsServer = false } = {}) {
      (needsServer ? served : parts).set(key, [element, node]);
      if (sync) flushSync(draw);
      else draw();
    },
    serve(w) {
      wrap = w;
      draw();
    },
  };
}

// Runs `fn` once the page's markup is all there: now, if it already is.
export function whenReady(fn, doc = document) {
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', fn, { once: true });
  else fn();
}

// Bars pinned over the top of the page, one under the other. While any shows,
// the custom property `vars.total` on the root element is their height
// together and `vars.first` the first bar's alone, and the root has the class
// `rootClass`: the page starts below them and everything pinned steps down by
// them, so nothing is stuck underneath (the page's styles say how). A bar's text wraps differently as
// the window changes width, so their sizes are watched.
//
// `bars`: [{ key, show, className, role, children }]; `rootClass` and `vars`
// ({ first, total }) name the class and the properties.
// A bar that has shown
// once stays in the page, hidden, so a live region keeps its place.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

function fit(nodes, rootClass, vars) {
  const root = document.documentElement;
  const heights = nodes.map((n) => (n && !n.hidden ? n.offsetHeight : 0));
  const h = heights.reduce((a, b) => a + b, 0);
  root.classList.toggle(rootClass, h > 0);
  for (const [name, v] of [[vars.first, heights[0] || 0], [vars.total, h]]) {
    if (h) root.style.setProperty(name, `${v}px`);
    else root.style.removeProperty(name);
  }
}

export function TopBars({ bars, rootClass, vars }) {
  // the bars that have shown, which stay in the page
  const [shown, setShown] = useState(() => new Set());
  const adding = bars.filter((b) => b.show && !shown.has(b.key));
  if (adding.length) setShown(new Set([...shown, ...adding.map((b) => b.key)]));
  // handles, not state: the bars' DOM nodes, the observer, and the refit with the latest bars
  const nodes = useRef([]);
  const refit = () => fit(bars.map((_, i) => nodes.current[i]), rootClass, vars);
  const latest = useRef(refit);
  latest.current = refit;
  useLayoutEffect(refit);
  // one observer for the life of the bars; a bar is watched from the render that adds it
  const sizes = useRef(null);
  useEffect(() => {
    if (typeof ResizeObserver !== 'function') return undefined;
    sizes.current = new ResizeObserver(() => latest.current());
    for (const n of nodes.current) if (n) sizes.current.observe(n);
    return () => { sizes.current.disconnect(); sizes.current = null; };
  }, []);
  return bars.map((b, i) =>
    shown.has(b.key) || b.show ? (
      <div key={b.key} ref={(n) => { nodes.current[i] = n; if (n && sizes.current) sizes.current.observe(n); }} className={b.className} role={b.role} hidden={!b.show}>
        {b.children}
      </div>
    ) : null,
  );
}

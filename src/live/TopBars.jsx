// Bars pinned over the top of the page, one under the other. While any shows,
// --conn-h on the root element is their height together and --banner-h the
// first bar's alone, and the root has the class rv-conn-on: the page starts
// below them and everything pinned steps down by them, so nothing is stuck
// underneath (the page's styles say how). A bar's text wraps differently as
// the window changes width, so their sizes are watched.
//
// `bars`: [{ key, show, className, role, children }]. A bar that has shown
// once stays in the page, hidden, so a live region keeps its place.

import { useEffect, useLayoutEffect, useRef } from 'react';

function fit(nodes) {
  const root = document.documentElement;
  const heights = nodes.map((n) => (n && !n.hidden ? n.offsetHeight : 0));
  const h = heights.reduce((a, b) => a + b, 0);
  root.classList.toggle('rv-conn-on', h > 0);
  for (const [name, v] of [['--banner-h', heights[0] || 0], ['--conn-h', h]]) {
    if (h) root.style.setProperty(name, `${v}px`);
    else root.style.removeProperty(name);
  }
}

export function TopBars({ bars }) {
  const nodes = useRef([]);
  const shown = useRef(new Set());
  for (const b of bars) if (b.show) shown.current.add(b.key);
  const refit = () => fit(bars.map((_, i) => nodes.current[i]));
  const latest = useRef(refit);
  latest.current = refit;
  useLayoutEffect(refit);
  useEffect(() => {
    if (typeof ResizeObserver !== 'function') return undefined;
    const sizes = new ResizeObserver(() => latest.current());
    for (const n of nodes.current) if (n) sizes.observe(n);
    return () => sizes.disconnect();
  });
  return bars.map((b, i) =>
    shown.current.has(b.key) ? (
      <div key={b.key} ref={(n) => { nodes.current[i] = n; }} className={b.className} role={b.role} hidden={!b.show}>
        {b.children}
      </div>
    ) : null,
  );
}

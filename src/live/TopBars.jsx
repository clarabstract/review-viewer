// Bars pinned over the top of the page, one under the other. While any shows,
// the custom property `property` on the root element is their height: the
// page starts below them and everything pinned steps down by it, so nothing
// is stuck underneath (the page's styles say how). A bar's text wraps
// differently as the window changes width, so their size is watched.
//
// `bars`: [{ key, show, className, role, children }]. `height` and
// `onHeight`: the height, kept by the parent, for what else goes below them.
// A bar that has shown once stays in the page, hidden, so a live region keeps
// its place.

import { useLayoutEffect, useRef, useState } from 'react';

export function TopBars({ bars, className, property, height, onHeight }) {
  // the bars that have shown, which stay in the page
  const [shown, setShown] = useState(() => new Set());
  const adding = bars.filter((b) => b.show && !shown.has(b.key));
  if (adding.length) setShown(new Set([...shown, ...adding.map((b) => b.key)]));
  const all = useRef(null);
  useLayoutEffect(() => onHeight(all.current.offsetHeight)); // with the bars it is drawn with, before they are seen
  useLayoutEffect(() => {
    if (typeof ResizeObserver !== 'function') return undefined;
    const sizes = new ResizeObserver(() => { if (all.current) onHeight(all.current.offsetHeight); });
    sizes.observe(all.current);
    return () => sizes.disconnect();
  }, [onHeight]);
  return (
    <>
      {height > 0 && <style>{`:root { ${property}: ${height}px; }`}</style>}
      <div className={className} ref={all}>
        {bars.map((b) => (shown.has(b.key) || b.show ? (
          <div key={b.key} className={b.className} role={b.role} hidden={!b.show}>
            {b.children}
          </div>
        ) : null))}
      </div>
    </>
  );
}

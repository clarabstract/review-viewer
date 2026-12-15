// A fold in the document. It may be open before React has the page: the
// browser opens the ones around what an address names, and a reader can be
// quicker than the script. Such a fold stays open, so the server's HTML may
// differ here. `onOpen`: called when it opens, or was open already.

import { useEffect, useEffectEvent, useRef } from 'react';

export function Fold({ onOpen, ...props }) {
  const ref = useRef(null);
  const opened = useEffectEvent(() => { if (ref.current.open) onOpen?.(); });
  useEffect(opened, []);
  return <details {...props} ref={ref} suppressHydrationWarning onToggle={onOpen && ((e) => { if (e.target === e.currentTarget && e.currentTarget.open) onOpen(); })} />;
}

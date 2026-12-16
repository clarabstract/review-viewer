// What the things that float beside something share.

import { size } from '@floating-ui/react';
import { useMemo, useState } from 'react';
import { flushSync } from 'react-dom';

// No taller than the room there is for it, and scrolling inside: Floating
// UI's middleware that measures the room, and the height to draw it at.
// `least`: never less than this.
export function useRoom(least) {
  const [maxHeight, setMaxHeight] = useState(null);
  const room = useMemo(() => size({
    padding: 8,
    // drawn at once: what is measured next is what it then is
    apply: ({ availableHeight }) => flushSync(() => setMaxHeight(Math.round(Math.max(least, availableHeight)))),
  }), [least]);
  return [room, maxHeight];
}

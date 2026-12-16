// What only the browser knows. While React takes over the server's HTML each
// gives the server's answer, and then the real one.

import { useMemo, useSyncExternalStore } from 'react';

const never = () => () => {};
// false on the server and while the page is being taken over, then true
export const useHydrated = () => useSyncExternalStore(never, () => true, () => false);

// Whether a media query matches; `server`: what the server's HTML was drawn for.
export function useMediaQuery(query, server = false) {
  const [subscribe, matches] = useMemo(() => {
    const list = typeof window === 'undefined' || !window.matchMedia ? null : window.matchMedia(query);
    return [
      (changed) => {
        // eslint-disable-next-line no-restricted-syntax -- a media query is the only thing that says it changed
        list?.addEventListener('change', changed);
        return () => list?.removeEventListener('change', changed);
      },
      () => (list ? list.matches : server),
    ];
  }, [query, server]);
  return useSyncExternalStore(subscribe, matches, () => server);
}

const watchViewport = (changed) => {
  const vv = window.visualViewport;
  for (const type of ['resize', 'scroll']) {
    window.addEventListener(type, changed, { passive: true });
    // eslint-disable-next-line no-restricted-syntax -- the on-screen keyboard and pinch-zoom show only here
    vv?.addEventListener(type, changed);
  }
  return () => {
    for (const type of ['resize', 'scroll']) {
      window.removeEventListener(type, changed);
      vv?.removeEventListener(type, changed);
    }
  };
};
// Something about the part of the window that is in view, kept as it changes:
// `read` gives a number or a string. `server`: what it is until the browser says.
export const useViewport = (read, server = 0) => useSyncExternalStore(watchViewport, read, () => server);

// How high the window is above the on-screen keyboard, 0 while there is none (or the page is zoomed).
const aboveKeyboard = () => {
  const vv = window.visualViewport;
  return vv && vv.scale <= 1.01 && window.innerHeight - vv.height > 120 ? Math.round(vv.height) : 0;
};
export const useAboveKeyboard = () => useViewport(aboveKeyboard);

// diagrams fit the width, and their keys fold, below this
export const useNarrow = () => useMediaQuery('(max-width: 700px)');

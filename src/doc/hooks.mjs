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
        list?.addEventListener('change', changed);
        return () => list?.removeEventListener('change', changed);
      },
      () => (list ? list.matches : server),
    ];
  }, [query, server]);
  return useSyncExternalStore(subscribe, matches, () => server);
}

// diagrams fit the width, and their keys fold, below this
export const useNarrow = () => useMediaQuery('(max-width: 700px)');

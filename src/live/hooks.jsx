// React's view of the store (store.mjs): each hook re-renders its component
// when what it reads changes.
import { useEffect, useState, useSyncExternalStore } from 'react';

const use = (live, read) => useSyncExternalStore(live.subscribe, () => read(live));

export const useConnection = (live) => use(live, (l) => l.connection());
export const useNotice = (live) => use(live, (l) => l.notice());
export const useServerState = (live) => use(live, (l) => l.state());
export const useUnreadable = (live) => use(live, (l) => l.unreadable());

// The time now, again every `ms` while `on`: for text that says how long ago.
export function useNow(on, ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [on, ms]);
  return on ? now : Date.now();
}

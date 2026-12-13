// React's view of what is left of the REST store (store.mjs), for the parts
// not moved to Apollo yet, and the connection as the page's LiveRoot has it.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLive } from './live-context.mjs';

// The connection (connection.mjs's state). `live` is no longer read; the parts still pass it.
export const useConnection = (_live) => useLive().connection;
// The server's state as the REST store last read it.
export const useServerState = (live) => useSyncExternalStore(live.subscribe, () => live.state());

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

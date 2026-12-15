// Unsaved text survives a reload, per tab and per page: sessionStorage, if
// it is there. Keys are `${prefix}${location.pathname}|${key}`. An empty
// text is a text: what is saved there is being taken away. `get` gives null for none.
export function createDrafts(prefix, storage = () => window.sessionStorage) {
  const full = (k) => `${prefix}${location.pathname}|${k}`;
  return {
    get(k) {
      try { return storage().getItem(full(k)); } catch { return null; }
    },
    set(k, v) {
      try { storage().setItem(full(k), v); } catch {}
    },
    clear(k) {
      try { storage().removeItem(full(k)); } catch {}
    },
  };
}

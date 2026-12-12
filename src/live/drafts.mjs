// Unsaved text survives a reload, per tab and per page: sessionStorage, if
// it is there. Keys are `${prefix}${location.pathname}|${key}`.
export function createDrafts(prefix, storage = () => window.sessionStorage) {
  const full = (k) => `${prefix}${location.pathname}|${k}`;
  return {
    get(k) {
      try { return storage().getItem(full(k)) || ''; } catch { return ''; }
    },
    set(k, v) {
      try { if (v) storage().setItem(full(k), v); else storage().removeItem(full(k)); } catch {}
    },
    clear(k) {
      try { storage().removeItem(full(k)); } catch {}
    },
  };
}

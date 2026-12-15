// What a box or a badge of a diagram previews when it is hovered, focused or
// tapped (src/client/Peek.jsx), as its component says it, by its element.

import { useCallback } from 'react';

const targets = new WeakMap();

// { names, always } of an element that previews something, or null.
export const previewTarget = (el) => targets.get(el) ?? null;

// A ref for the element that previews the element id `peek`, or `to` (where
// its link goes) when `peek` is not on the page. No `peek`: it previews
// nothing. `always`: a tap only previews, and never follows its link.
export function usePreviewTarget(peek, { to = null, always = false } = {}) {
  return useCallback((el) => {
    if (!el || peek == null) return undefined;
    targets.set(el, { names: [peek, to], always });
    return () => { targets.delete(el); };
  }, [peek, to, always]);
}

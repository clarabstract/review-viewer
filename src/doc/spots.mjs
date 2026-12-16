// Where things are on the page, so that a jump can go to one: each part of
// the page that can be gone to says where its element is, which folds are
// around it and the element id nearest around it, which the address then
// names (`at`), as it is drawn (useSpot). A spot's name says what it is:
//   dom:<element id>     a section, a block or an item's own entry
//   card:<target>        an item, wherever it is shown
//   bubble:<target>      its speech bubble
//   pill:<target>        its rating
//   answer:<target>      the box its answer is typed in
//   fold:<fold's name>   a fold (folds.mjs)
//   hide:<element id>    the Hide approved switch of a list
// and the same after `preview:` for what a preview shows.
// Several elements can have one name; the first on the page that shows is it.

import { useCallback, useContext } from 'react';
import { AroundContext, ScopeContext, SpotsContext, usePlace } from './context.mjs';
import { domOf } from './folds.mjs';

const inPageOrder = (a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);

export function createSpots() {
  const spots = new Map();
  return {
    add(name, spot) {
      spots.set(name, [...(spots.get(name) ?? []), spot]);
      return () => {
        const left = spots.get(name).filter((s) => s !== spot);
        if (left.length) spots.set(name, left); else spots.delete(name);
      };
    },
    // { el, around, at, own }, or null. One a filter hides is still there to go to, when its own entry is: the address then names it, and it shows.
    find(name) {
      const all = [...(spots.get(name) ?? [])].sort(inPageOrder);
      return all.find((s) => !s.el.closest('[hidden]')) ?? all.find((s) => s.own) ?? all[0] ?? null;
    },
    // of this name, the one that `el` is in, and the first that is in `el`, or null
    around: (name, el) => spots.get(name)?.find((s) => s.el.contains(el)) ?? null,
    inside: (name, el) => [...(spots.get(name) ?? [])].sort(inPageOrder).find((s) => el.contains(s.el)) ?? null,
    // every part of the page with an element id, in page order: [{ id, el }]
    parts: () => [...spots]
      .filter(([name]) => name.startsWith('dom:'))
      .flatMap(([name, all]) => all.map(({ el }) => ({ id: name.slice(4), el })))
      .sort(inPageOrder),
  };
}

// A ref for the element of the spots `names` (those that are null are left
// out). `around` and `at`, when they are not what they are here. What a jump
// goes to takes focus, so it has a tabIndex, -1 if nothing else.
export function useSpot(names, { around, at } = {}) {
  const spots = useContext(SpotsContext);
  const here = useContext(AroundContext);
  const place = usePlace();
  const scope = useContext(ScopeContext);
  const folds = around ?? here;
  const dom = at ?? domOf(scope);
  const key = names.filter(Boolean).map((name) => (place === 'preview' ? `preview:${name}` : name)).join('\n');
  return useCallback((el) => {
    if (!el || !spots || !key) return undefined;
    const offs = key.split('\n').map((name) => spots.add(name, { el, around: folds, at: dom, own: place === 'page' }));
    return () => { for (const off of offs) off(); };
  }, [spots, key, folds, dom, place]);
}

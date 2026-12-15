// The reader's place on a ReviewDoc page: which folds are open and the
// scroll position are kept in sessionStorage, and go back when the page is
// reloaded or reached with Back or Forward. A fresh visit starts from the
// defaults. The scroll position is kept as the nearest element with an id
// above the top of the window and how far past it the reader is (place.mjs),
// so it survives content above it changing height.
//
// Every in-page jump is a history entry: Back returns to where the reader
// was when they made it, closing the folds the jump opened, and Forward goes
// where they went, opening them again. The address is React Router's; each
// of its entries has an id of ours in its state ({ entry }), and what is
// known of them is kept in sessionStorage:
//   { [entry]: { n, prev, place, card } }   its number, the entry it was
//   reached from, where the reader was when they last left it, and the item
//   its jump went to, outlined as one the address names is
//
// Around the page, inside its folds (Folds.jsx): it gives what the address
// names (TargetContext) and the way to go somewhere (JumpContext). A link to
// something on the page goes there the same way.

import { useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { FoldActionsContext, FoldsContext, JumpContext, LandedContext, ReviewContext, SpotsContext, TargetContext, ViewContext } from '../doc/context.mjs';
import { forView, kindOf, scopeOf } from '../doc/folds.mjs';
import { useHydrated } from '../doc/hooks.mjs';
import { decoded, focusOn, here, scrollToPlace } from './place.mjs';

const read = (key) => {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

// the entries of this page's history
const trailOf = (key) => ({
  get: () => read(key) ?? {},
  // `place`: where the reader is, as they leave the entry
  leave: (id, place) => {
    const all = read(key) ?? {};
    if (all[id]) write(key, { ...all, [id]: { ...all[id], place } });
  },
  add: (id, prev, card = null) => {
    const all = read(key) ?? {};
    write(key, { ...all, [id]: { n: all[prev] ? all[prev].n + 1 : 0, prev: all[prev] ? prev : null, card } });
  },
});

// the entries whose jumps are undone, and made again, going from one to another
export function between(trail, from, to) {
  const undone = [];
  const redone = [];
  if (trail[from] && trail[to]) {
    for (let a = from; trail[a] && trail[a].n > trail[to].n; a = trail[a].prev) undone.push(a);
    for (let b = to; trail[b] && trail[b].n > trail[from].n; b = trail[b].prev) redone.push(b);
  }
  return [undone, redone];
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const closedAround = (spot) => spot.around.filter((f) => !f.open).map((f) => f.id);
// the item a spot is in, innermost, as its scope: each has a fold of its own around it
const cardOf = (spot) => {
  const fold = spot.around.findLast((f) => kindOf(f.id) === 'shown');
  return fold ? scopeOf(fold.id) : null;
};
const reached = () => performance.getEntriesByType?.('navigation')[0]?.type;

export function ReaderPlace({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const folds = useContext(FoldsContext);
  const view = useContext(ViewContext);
  const { openFolds, moveFolds, putFolds } = useContext(FoldActionsContext);
  const spots = useContext(SpotsContext);
  const live = useHydrated();
  const reviewIn = useContext(ReviewContext) !== null;
  const { PLACE, trail } = useMemo(() => ({
    PLACE: `review-place:${window.location.pathname}:${document.title}`,
    trail: trailOf(`review-history:${window.location.pathname}:${document.title}`),
  }), []);
  const named = decoded(location.hash.slice(1)) || null;
  const entry = location.state?.entry ?? null;
  const [at, setAt] = useState(null); // the entry the page shows
  const [landed, setLanded] = useState(null); // the item its jump went to
  // where the page is to be, once it is drawn: { place }, or { named } for what the address names
  const [going, setGoing] = useState(null);
  const [kept, setKept] = useState(null); // the place from before a reload, for when the page has grown above it

  // what is not one of the page's parts (an id in a diagram, say) has no folds that are known
  const spotOf = useCallback((id) => {
    const el = spots.find(`dom:${id}`) ?? document.getElementById(id);
    return el instanceof Element ? { el, around: [], at: id } : el;
  }, [spots]);

  // Goes to a spot (spots.mjs), as one history entry, and puts focus on it.
  // The place being left is kept on its entry. Going where the reader
  // already is adds none. `block`: where in the window it goes. `fold`: a
  // spot in it whose folds open too. `pass`: for a link, which leaves no focus behind.
  const jump = useCallback((spot, { block = 'center', fold = spot, pass = false } = {}) => {
    const from = here();
    trail.leave(at, from);
    const next = newId();
    const closed = [...new Set([...closedAround(spot), ...closedAround(fold)])];
    const card = pass ? null : cardOf(spot);
    const go = (hash) => {
      trail.add(next, at, card);
      navigate({ search: location.search, hash }, { state: { entry: next } });
      setAt(next);
    };
    const moves = Boolean(spot.at) && spot.at !== named;
    flushSync(() => {
      setKept(null);
      setLanded(card);
      if (closed.length) openFolds(closed, next);
      if (moves) go(`#${encodeURI(spot.at)}`);
    });
    spot.el.scrollIntoView({ block });
    // the same address again, but from somewhere else: an entry to come back to
    if (!moves && (closed.length || Math.abs(window.scrollY - from.y) > 2)) flushSync(() => go(location.hash));
    focusOn(spot.el, { pass });
  }, [trail, at, named, location.search, location.hash, navigate, openFolds]);

  // an entry nobody here made: the first one, or an address typed in
  const adopt = (id, prev) => {
    trail.add(id, prev);
    setLanded(null);
    navigate({ search: location.search, hash: location.hash }, { replace: true, state: { ...location.state, entry: id } });
    setAt(id);
  };
  const openNamed = (by) => {
    const spot = named && spotOf(named);
    if (!spot) return false;
    const closed = closedAround(spot);
    if (closed.length) openFolds(closed, by);
    setGoing({ named });
    return true;
  };

  const arrive = useEffectEvent(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    const known = entry !== null && Boolean(trail.get()[entry]);
    const id = known ? entry : newId();
    if (known) {
      setAt(id);
      setLanded(trail.get()[id].card ?? null);
    } else adopt(id, null);
    const saved = reached() === 'reload' || reached() === 'back_forward' ? read(PLACE) : null;
    if (saved?.folds) {
      putFolds(saved.view === view ? saved.folds : forView(saved.folds));
      // the folds were kept on the entry last on screen, which may not be this one
      if (known) moveFolds(...between(trail.get(), saved.at, id));
      setGoing({ place: (known && trail.get()[id].place) || saved, keep: true });
    } else openNamed(id);
  });
  useLayoutEffect(() => {
    if (live) arrive();
  }, [live]);

  // Back, Forward, or an address typed in
  const type = useNavigationType();
  const travel = useEffectEvent(() => {
    if (!at || entry === at || type !== 'POP') return;
    setKept(null);
    const all = trail.get();
    if (!all[entry]) {
      const id = newId();
      adopt(id, at);
      openNamed(id);
      return;
    }
    moveFolds(...between(all, at, entry));
    setAt(entry);
    setLanded(all[entry].card ?? null);
    setGoing(all[entry].place ? { place: all[entry].place } : { named });
  });
  useLayoutEffect(() => travel(), [location]);

  // the page is drawn with the folds as they are to be: there
  const settle = useEffectEvent(() => {
    if (going.place) scrollToPlace(going.place);
    else if (going.named) spotOf(going.named)?.el.scrollIntoView();
    else window.scrollTo(0, 0);
    // what the address names is a place to go back to as well: controls drawn above it later would push it off the screen
    if (going.keep) setKept(going.place);
    else if (going.named) setKept(here());
    setGoing(null);
  });
  useLayoutEffect(() => {
    if (going) settle();
  }, [going]);

  // The place again, once something has changed the page's height above it:
  // the first review's controls, or the browser scrolling to the address as the page finishes loading
  const again = useEffectEvent(() => { if (kept) scrollToPlace(kept); });
  useEffect(() => {
    if (!reviewIn) return undefined;
    const t = setTimeout(() => again());
    return () => clearTimeout(t);
  }, [reviewIn]);

  const save = useEffectEvent(() => {
    if (!at) return;
    const place = here();
    trail.leave(at, place);
    write(PLACE, { ...place, folds, view, at });
  });
  // the page hasn't moved yet: this is still where the reader was
  const leave = useEffectEvent(() => trail.leave(at, here()));
  // A link to something on this page. Listened for on window, so anything
  // that takes the click for itself (a first tap that previews) has done so;
  // some are in markup the server drew, as a diagram's boxes are.
  const onClick = useEffectEvent((e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href^="#"]');
    if (!a || a.getAttribute('target')) return;
    const id = decoded(a.getAttribute('href').slice(1));
    const spot = id && spotOf(id);
    if (!spot) return;
    e.preventDefault();
    jump(spot, { block: 'start', pass: true });
  });
  useEffect(() => {
    let timer = 0;
    const saveSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => save(), 300);
    };
    const saveNow = () => save();
    const onPop = () => leave();
    const click = (e) => onClick(e);
    const onLoad = () => setTimeout(() => again());
    window.addEventListener('popstate', onPop, true);
    window.addEventListener('click', click);
    window.addEventListener('pagehide', saveNow);
    window.addEventListener('beforeunload', saveNow);
    window.addEventListener('scroll', saveSoon, { passive: true });
    window.addEventListener('load', onLoad);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('popstate', onPop, true);
      window.removeEventListener('click', click);
      window.removeEventListener('pagehide', saveNow);
      window.removeEventListener('beforeunload', saveNow);
      window.removeEventListener('scroll', saveSoon);
      window.removeEventListener('load', onLoad);
    };
  }, []);
  useEffect(() => {
    const t = setTimeout(() => save(), 300);
    return () => clearTimeout(t);
  }, [folds, at]);

  return (
    <TargetContext.Provider value={live ? named : null}>
      <LandedContext.Provider value={landed}>
        <JumpContext.Provider value={jump}>{children}</JumpContext.Provider>
      </LandedContext.Provider>
    </TargetContext.Provider>
  );
}

// Calls `then` when the reader goes back or forward: what floats over the page closes.
export function useTravelled(then) {
  const location = useLocation();
  const type = useNavigationType();
  const onTravel = useEffectEvent(then);
  useEffect(() => {
    if (type === 'POP') onTravel();
  }, [location, type]);
}

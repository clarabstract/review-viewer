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

import { useEffectEvent as useHandler } from '@floating-ui/react/utils'; // the same function throughout, with the state as it is when called
import { useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import useSessionStorageState from 'use-session-storage-state';
import { FoldActionsContext, FoldsContext, FollowContext, JumpContext, LandedContext, ReviewContext, SpotsContext, TargetContext, TravelledContext, ViewContext } from '../doc/context.mjs';
import { forView, kindOf, scopeOf } from '../doc/folds.mjs';
import { useHydrated } from '../doc/hooks.mjs';
import { focusOn } from '../doc/spots.mjs';
import { decoded, here, scrollToPlace } from './place.mjs';

// The entries of this page's history, and what happens to them.
// `place`: where the reader is, as they leave the entry
const left = (id, place) => (all = {}) => (all[id] ? { ...all, [id]: { ...all[id], place } } : all);
const added = (id, prev, card = null) => (all = {}) => ({ ...all, [id]: { n: all[prev] ? all[prev].n + 1 : 0, prev: all[prev] ? prev : null, card } });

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
  const [page] = useState(() => `${location.pathname}:${document.title}`);
  const [lastPlace, setLastPlace] = useSessionStorageState(`review-place:${page}`);
  const [trail = {}, setTrail] = useSessionStorageState(`review-history:${page}`);
  const named = decoded(location.hash.slice(1)) || null;
  const entry = location.state?.entry ?? null;
  const [at, setAt] = useState(null); // the entry the page shows
  const [landed, setLanded] = useState(null); // the item its jump went to
  // where the page is to be, once it is drawn: { place }, or { named } for what the address names
  const [going, setGoing] = useState(null);
  const [kept, setKept] = useState(null); // the place from before a reload, for when the page has grown above it

  // what is not one of the page's parts (an id in a diagram, say) has no folds that are known
  const spotOf = useCallback((id) => {
    const spot = spots.find(`dom:${id}`);
    if (spot) return spot;
    // eslint-disable-next-line no-restricted-properties -- an address can name any id on the page, not only what React draws a spot for
    const el = document.getElementById(id);
    return el && { el, around: [], at: id };
  }, [spots]);

  // Goes to a spot (spots.mjs), as one history entry, and puts focus on it.
  // The place being left is kept on its entry. Going where the reader
  // already is adds none. `block`: where in the window it goes. `fold`: a
  // spot in it whose folds open too. `pass`: for a link, which leaves no focus behind.
  const jump = useHandler((spot, { block = 'center', fold = spot, pass = false } = {}) => {
    const from = here(spots);
    setTrail(left(at, from));
    const next = newId();
    const closed = [...new Set([...closedAround(spot), ...closedAround(fold)])];
    const card = pass ? null : cardOf(spot);
    const viewer = Boolean(location.state?.viewer); // the diagram viewer's entry: it is left for this one
    const go = (hash) => {
      setTrail(added(next, at, card));
      navigate({ search: location.search, hash }, { state: { entry: next }, replace: viewer });
      setAt(next);
    };
    const moves = Boolean(spot.at) && spot.at !== named;
    flushSync(() => {
      setKept(null);
      setLanded(card);
      if (closed.length) openFolds(closed, next);
      if (moves) go(`#${encodeURI(spot.at)}`);
    });
    // one too tall to centre goes by its start, or its heading would be out of the window
    const room = window.innerHeight - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0) - (parseFloat(getComputedStyle(spot.el).scrollMarginTop) || 0);
    spot.el.scrollIntoView({ block: block === 'center' && spot.el.getBoundingClientRect().height > room ? 'start' : block });
    // the same address again, but from somewhere else: an entry to come back to
    if (!moves && (viewer || closed.length || Math.abs(window.scrollY - from.y) > 2)) flushSync(() => go(location.hash));
    flushSync(() => focusOn(spot, { pass }));
  });

  // an entry nobody here made: the first one, or an address typed in
  const adopt = (id, prev) => {
    setTrail(added(id, prev));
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
    const known = entry !== null && Boolean(trail[entry]);
    const id = known ? entry : newId();
    if (known) {
      setAt(id);
      setLanded(trail[id].card ?? null);
    } else adopt(id, null);
    const saved = reached() === 'reload' || reached() === 'back_forward' ? lastPlace : null;
    if (saved?.folds) {
      putFolds(saved.view === view ? saved.folds : forView(saved.folds));
      // the folds were kept on the entry last on screen, which may not be this one
      if (known) moveFolds(...between(trail, saved.at, id));
      setGoing({ place: (known && trail[id].place) || saved, keep: true });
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
    if (!trail[entry]) {
      const id = newId();
      adopt(id, at);
      openNamed(id);
      return;
    }
    moveFolds(...between(trail, at, entry));
    setAt(entry);
    setLanded(trail[entry].card ?? null);
    setGoing(trail[entry].place ? { place: trail[entry].place } : { named });
  });
  useLayoutEffect(() => travel(), [location]);

  // the page is drawn with the folds as they are to be: there
  const settle = useEffectEvent(() => {
    if (going.place) scrollToPlace(spots, going.place);
    else if (going.named) spotOf(going.named)?.el.scrollIntoView();
    else window.scrollTo(0, 0);
    // what the address names is a place to go back to as well: controls drawn above it later would push it off the screen
    if (going.keep) setKept(going.place);
    else if (going.named) setKept(here(spots));
    setGoing(null);
  });
  useLayoutEffect(() => {
    if (going) settle();
  }, [going]);

  // The place again, once something has changed the page's height above it:
  // the first review's controls, or the browser scrolling to the address as the page finishes loading
  const again = useEffectEvent(() => { if (kept) scrollToPlace(spots, kept); });
  useEffect(() => {
    if (!reviewIn) return undefined;
    const t = setTimeout(() => again());
    return () => clearTimeout(t);
  }, [reviewIn]);

  const save = useEffectEvent(() => {
    if (!at) return;
    const place = here(spots);
    setTrail(left(at, place));
    setLastPlace({ ...place, folds, view, at });
  });
  // the page hasn't moved yet: this is still where the reader was
  const leave = useEffectEvent(() => setTrail(left(at, here(spots))));
  // A click on a link to something on this page, unless something has taken it for itself (a first tap that previews).
  const follow = useHandler((e, id) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const spot = spotOf(decoded(id));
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
    const onLoad = () => setTimeout(() => again());
    window.addEventListener('popstate', onPop, true);
    window.addEventListener('pagehide', saveNow);
    window.addEventListener('beforeunload', saveNow);
    window.addEventListener('scroll', saveSoon, { passive: true });
    window.addEventListener('load', onLoad);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('popstate', onPop, true);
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
        <JumpContext.Provider value={jump}>
          <FollowContext.Provider value={follow}>
            <TravelledContext.Provider value={type === 'POP' ? location.key : null}>{children}</TravelledContext.Provider>
          </FollowContext.Provider>
        </JumpContext.Provider>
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

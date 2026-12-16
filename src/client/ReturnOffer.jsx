// Back to where you were. Per device and per document, in localStorage: the
// nearest element id above the top of the window, the title of its section
// and the time. Saved (debounced) only once the reader has scrolled in this
// visit, and when the page is hidden, so opening the page and leaving never
// overwrites the place with the top. A visit that opens with no hash, near
// the top, at least 20 seconds after the saved place, offers a link to it
// under the title. The link is an ordinary in-page link (ReaderPlace.jsx
// opens its folds and adds the history entry); nothing scrolls until it is
// tapped. It goes when the reader has scrolled a screen on their own, or
// dismisses it.

import { useContext, useEffect, useEffectEvent, useState } from 'react';
import useLocalStorageState from 'use-local-storage-state';
import { DocumentContext, SpotsContext, usePlaces } from '../doc/context.mjs';
import { ItemLink } from '../doc/ItemLink.jsx';
import { scrollAnchor } from './place.mjs';

export const RETURN_AFTER = 20000;

const usable = (r) => (r && typeof r.id === 'string' && typeof r.at === 'number' ? r : null);

// `name`: the document's.
export function ReturnOffer({ name }) {
  const [kept, keep] = useLocalStorageState(`review-return:${name}`);
  const { holders } = useContext(DocumentContext);
  const places = usePlaces();
  const spots = useContext(SpotsContext);
  // the title of the section an element id is in, as its heading says it
  const titleOf = (id) => {
    const s = places.get(holders.get(id)?.section)?.section;
    return s ? `${s.num != null ? `${s.num}. ` : ''}${s.title}`.slice(0, 80) : '';
  };
  const [offer, setOffer] = useState(null); // { id, title, from }
  const [gone, setGone] = useState(null); // 'away' (scrolled away: its space kept) or 'closed'

  // remembering the place, once the reader has moved
  const remember = useEffectEvent(() => {
    const a = scrollAnchor(spots);
    if (a) keep({ id: a.id, title: titleOf(a.id), y: window.scrollY, at: Date.now() });
  });
  useEffect(() => {
    let moved = false;
    let timer = 0;
    const now = () => { if (moved) remember(); };
    const onScroll = () => {
      moved = true;
      clearTimeout(timer);
      timer = setTimeout(now, 500);
    };
    const onHidden = () => { if (document.visibilityState === 'hidden') now(); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', now);
    window.addEventListener('visibilitychange', onHidden);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', now);
      window.removeEventListener('visibilitychange', onHidden);
    };
  }, []);

  // offering it, once the page has loaded (and anything else put the reader somewhere)
  const check = useEffectEvent(() => {
    if (location.hash || window.scrollY > window.innerHeight / 2) return;
    const r = usable(kept);
    if (!r || !spots.find(`dom:${r.id}`) || Date.now() - r.at < RETURN_AFTER || !(r.y > window.innerHeight)) return;
    setOffer({ id: r.id, title: r.title, from: window.scrollY });
  });
  useEffect(() => {
    let timer = 0;
    const onLoad = () => { timer = setTimeout(() => check(), 60); };
    if (document.readyState === 'complete') onLoad();
    else window.addEventListener('load', onLoad);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('load', onLoad);
    };
  }, []);

  // scrolled a screen away from it: it goes, keeping its space so nothing shifts
  useEffect(() => {
    if (!offer || gone) return undefined;
    const onScroll = () => { if (Math.abs(window.scrollY - offer.from) > window.innerHeight) setGone('away'); };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [offer, gone]);

  if (!offer) return null;
  const close = () => setGone('closed');
  return (
    <p className="rv-return" hidden={gone === 'closed'} style={gone === 'away' ? { visibility: 'hidden' } : undefined}>
      <ItemLink className="rv-go" to={offer.id} tap="follow" onClick={close}>
        {`Back to where you were${offer.title ? `: ${offer.title}` : ''}`}
      </ItemLink>
      <button type="button" className="rv-x" aria-label="Dismiss: back to where you were" onClick={close}>
        ×
      </button>
    </p>
  );
}

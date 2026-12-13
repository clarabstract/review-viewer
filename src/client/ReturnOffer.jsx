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

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { scrollAnchor } from './place.mjs';

export const RETURN_AFTER = 20000;

// the document's name: the title in code if it has one, else the page's title
const keyOf = (h1) => {
  const code = h1 && h1.querySelector('code');
  return `review-return:${code ? code.textContent.trim() : document.title}`;
};

function readReturn(key) {
  try {
    const r = JSON.parse(localStorage.getItem(key) || 'null');
    return r && typeof r.id === 'string' && typeof r.at === 'number' ? r : null;
  } catch {
    return null;
  }
}

// the heading's own words: not the controls that were added to it
function sectionTitle(el) {
  const s = el.closest ? el.closest('section') : null;
  const h = s && s.querySelector('h2');
  if (!h) return '';
  const t = [...h.childNodes].filter((n) => n.nodeType === 3 || (n.classList && n.classList.contains('num'))).map((n) => n.textContent).join('');
  return t.replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function ReturnOffer() {
  const [h1] = useState(() => document.querySelector('header.top h1'));
  const [host] = useState(() => {
    const n = document.createElement('div');
    n.setAttribute('data-rv-mount', '');
    return n;
  });
  const [offer, setOffer] = useState(null); // { id, title, from }
  const [gone, setGone] = useState(null); // 'away' (scrolled away: its space kept) or 'closed'

  // remembering the place, once the reader has moved
  useEffect(() => {
    if (!h1) return undefined;
    const key = keyOf(h1);
    let moved = false;
    let timer = 0;
    const remember = () => {
      if (!moved) return;
      const a = scrollAnchor();
      const el = a && document.getElementById(a.id);
      if (!el) return;
      try {
        localStorage.setItem(key, JSON.stringify({ id: a.id, title: sectionTitle(el), y: window.scrollY, at: Date.now() }));
      } catch {}
    };
    const onScroll = () => {
      moved = true;
      clearTimeout(timer);
      timer = setTimeout(remember, 500);
    };
    const onHidden = () => { if (document.visibilityState === 'hidden') remember(); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', remember);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', remember);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [h1]);

  // offering it, once the page has loaded (and anything else put the reader somewhere)
  useEffect(() => {
    if (!h1) return undefined;
    h1.parentNode.insertBefore(host, h1.nextSibling);
    let timer = 0;
    const check = () => {
      if (location.hash || window.scrollY > window.innerHeight / 2) return;
      const r = readReturn(keyOf(h1));
      const el = r && document.getElementById(r.id);
      if (!el || Date.now() - r.at < RETURN_AFTER || !(r.y > window.innerHeight)) return;
      setOffer({ id: r.id, title: r.title, from: window.scrollY });
    };
    const onLoad = () => { timer = setTimeout(check, 60); };
    if (document.readyState === 'complete') onLoad();
    else window.addEventListener('load', onLoad);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('load', onLoad);
      host.remove();
    };
  }, [h1, host]);

  // scrolled a screen away from it: it goes, keeping its space so nothing shifts
  useEffect(() => {
    if (!offer || gone) return undefined;
    const onScroll = () => { if (Math.abs(window.scrollY - offer.from) > window.innerHeight) setGone('away'); };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [offer, gone]);

  if (!offer) return null;
  const close = () => setGone('closed');
  return createPortal(
    <p className="rv-return" hidden={gone === 'closed'} style={gone === 'away' ? { visibility: 'hidden' } : undefined}>
      <a className="rv-go" href={`#${encodeURIComponent(offer.id)}`} onClick={close}>
        {`Back to where you were${offer.title ? `: ${offer.title}` : ''}`}
      </a>
      <button type="button" className="rv-x" aria-label="Dismiss: back to where you were" onClick={close}>
        ×
      </button>
    </p>,
    host,
  );
}

// The phone menu: below 61em, where the contents are not a sidebar, a bar
// pinned at the top with the section being read and a button that opens the
// contents as a modal panel. App.jsx draws the contents in the panel there,
// and in the sidebar otherwise (useInMenu).
//
// In the panel a contents entry closes it first, so the page can scroll to
// what it names; a control used in it leaves it open, and the line at its
// top says what the controls did: the detail view, and the comparison if
// there is one.

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useHydrated, useMediaQuery } from '../doc/hooks.mjs';

// whether the contents are in the menu: never on the server, nor in a browser without modal dialogs
export function useInMenu() {
  const beside = useMediaQuery('(min-width: 61em)', true);
  const hydrated = useHydrated();
  return hydrated && !beside && typeof HTMLDialogElement === 'function' && typeof HTMLDialogElement.prototype.showModal === 'function';
}

const VIEW = { high: 'Must look', all: 'All shown', default: 'Normal' };

// `view`: the detail view, null on a page without the control. `first`: how
// many things rated Look are left to decide, null when that is not known.
// `changes`: the comparison on show, { tally, only }, its words and whether only what changed shows.
export function menuEffect({ view, first, changes }) {
  const out = [];
  if (view) out.push(`${VIEW[view] || VIEW.default}${view === 'high' && first ? `: ${first} to look at first` : ''}`);
  if (changes) out.push(`Changes: ${changes.tally}${changes.only ? ' (changed only)' : ''}`);
  return out.join(' · ');
}

const BarIcon = () => (
  <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" focusable="false">
    <path d="M3 6h16M3 11h16M3 16h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

// `where`: the section being read. `children`: the contents, while they are in the menu (`inMenu`).
export function Menu({ inMenu = false, where = '', view = null, first = null, changes = null, children = null }) {
  const btn = useRef(null);
  const dlg = useRef(null);
  const body = useRef(null);
  const closeBtn = useRef(null);
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false); // the line says nothing until the panel has been opened

  // with the on-screen keyboard up the panel shrinks to what is left, so its text boxes stay in reach
  const size = () => {
    const vv = window.visualViewport;
    const keyboard = vv && vv.scale <= 1.01 && window.innerHeight - vv.height > 120;
    if (keyboard) dlg.current.style.setProperty('--menu-h', `${Math.round(vv.height)}px`); else dlg.current.style.removeProperty('--menu-h');
  };
  const openMenu = () => {
    if (!inMenu || dlg.current.open) return;
    size();
    flushSync(() => {
      setUsed(true);
      setOpen(true);
    });
    dlg.current.showModal();
    closeBtn.current.focus({ preventScroll: true });
    const cur = body.current.querySelector('a[aria-current="true"]') || body.current.querySelector('a[aria-current]');
    if (cur) body.current.scrollTop += cur.getBoundingClientRect().top - body.current.getBoundingClientRect().top - (body.current.clientHeight - cur.offsetHeight) / 2;
  };
  // however it closed: the button, a contents entry, the backdrop, Escape
  const closed = () => {
    if (!open) return;
    flushSync(() => setOpen(false));
    if (btn.current.offsetParent !== null || getComputedStyle(btn.current).display !== 'none') btn.current.focus({ preventScroll: true });
  };
  const close = () => {
    if (!dlg.current?.open) return;
    dlg.current.close();
    closed();
  };
  const onClick = (e) => {
    if (e.target === dlg.current) { // the backdrop, or the panel's own padding
      const r = dlg.current.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
      return;
    }
    const a = e.target.closest('a[href^="#"]');
    if (a && !a.getAttribute('target')) close();
  };

  // the page makes room for the bar, and stands still behind the panel
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('menu-on', inMenu);
    return () => document.documentElement.classList.remove('menu-on');
  }, [inMenu]);
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('menu-open', open);
    return () => document.documentElement.classList.remove('menu-open');
  }, [open]);
  const onBack = useEffectEvent(close);
  const onViewport = useEffectEvent(() => { if (open) size(); });
  useEffect(() => {
    const vv = window.visualViewport;
    window.addEventListener('popstate', onBack);
    vv?.addEventListener('resize', onViewport);
    return () => {
      window.removeEventListener('popstate', onBack);
      vv?.removeEventListener('resize', onViewport);
    };
  }, []);
  if (open && !inMenu) setOpen(false); // the window grew: the contents are the sidebar again

  return (
    <>
      <div className="menu-bar">
        <button type="button" className="menu-btn" aria-label="Menu" aria-haspopup="dialog" aria-expanded={open} ref={btn} onClick={openMenu}>
          <BarIcon />
        </button>
        <span className="menu-where" aria-hidden="true">{where}</span>
      </div>
      {inMenu && (
        <dialog className="menu-dialog" aria-label="Contents" ref={dlg} onClick={onClick} onClose={closed}>
          <div className="menu-head">
            <span className="menu-title">Contents</span>
            <button type="button" className="menu-close" aria-label="Close menu" ref={closeBtn} onClick={close}>×</button>
            <p className="menu-effect" aria-live="polite">{used ? menuEffect({ view, first, changes }) : ''}</p>
          </div>
          <div className="menu-body" ref={body}>{children}</div>
        </dialog>
      )}
    </>
  );
}

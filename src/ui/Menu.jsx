// The phone menu of a page with a contents sidebar: below 61em, where the
// sidebar is not a sidebar, the bar pinned at the top (.menu-bar, drawn by
// the server, styled by MENU_CSS in menu.mjs) holds a menu button and the
// name of the section being read, and the button opens the contents nav as a
// modal panel. The nav element itself moves into the panel and back, so its
// controls keep one state; what React draws in it (the live sidebar, the What
// changed control) is in hosts of its own inside the nav, which go with it.
//
// A line at the panel's top says what its controls did (menuEffect in
// menu-hooks.mjs).
//
// A hook on window.reviewPage: beforeMenu() runs as the panel opens. openMenu, closeMenu and
// keepMenu (call before a reload that should bring the panel back) are added.

import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { menuEffect } from '../client/menu-hooks.mjs';
import { usePageShared } from './PageShared.jsx';

function Icon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" focusable="false">
      <path d="M3 6h16M3 11h16M3 16h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Menu({ nav, dialogHost }) {
  const btn = useRef(null);
  const dlg = useRef(null);
  const body = useRef(null);
  const closeBtn = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const { first, changes } = usePageShared();
  const [used, setUsed] = useState(false); // the line says nothing until the panel has been opened
  const [view, setView] = useState(null); // the detail view, as it was when last looked at
  const [where, setWhere] = useState('');

  useLayoutEffect(() => {
    const menuDlg = dlg.current;
    const menuBody = body.current;
    const page = window.reviewPage || (window.reviewPage = {});
    const root = document.documentElement;
    const home = nav.parentNode;
    const side = window.matchMedia ? window.matchMedia('(min-width: 61em)') : { matches: true };
    const REOPEN = `review-menu-reopen:${location.pathname}:${document.title}`;

    function placeNav() {
      if (!side.matches) {
        if (nav.parentNode !== menuBody) menuBody.appendChild(nav);
        const t = nav.querySelector('details.toc');
        if (t) t.open = true;
      } else {
        closeMenu();
        if (nav.parentNode !== home) home.insertBefore(nav, home.firstChild);
      }
    }
    const showEffect = () => {
      setUsed(true);
      setView(root.getAttribute('data-view'));
    };
    // with the on-screen keyboard up the panel shrinks to what is left, so its text boxes stay in reach
    function sizeMenu() {
      const vv = window.visualViewport;
      const keyboard = vv && vv.scale <= 1.01 && window.innerHeight - vv.height > 120;
      if (keyboard) menuDlg.style.setProperty('--menu-h', `${Math.round(vv.height)}px`); else menuDlg.style.removeProperty('--menu-h');
    }
    function tidy() {
      if (!root.classList.contains('menu-open')) return;
      root.classList.remove('menu-open');
      setExpanded(false);
      if (getComputedStyle(btn.current).display !== 'none') btn.current.focus({ preventScroll: true });
    }
    function closeMenu() {
      if (menuDlg.open) menuDlg.close();
      tidy();
    }
    function openMenu() {
      if (side.matches || menuDlg.open) return;
      if (page.beforeMenu) page.beforeMenu();
      showEffect();
      sizeMenu();
      root.classList.add('menu-open');
      setExpanded(true);
      menuDlg.showModal();
      closeBtn.current.focus({ preventScroll: true });
      const cur = nav.querySelector('a[aria-current="true"]') || nav.querySelector('a[aria-current]');
      if (cur) menuBody.scrollTop += cur.getBoundingClientRect().top - menuBody.getBoundingClientRect().top - (menuBody.clientHeight - cur.offsetHeight) / 2;
    }
    // the bar names the section being read: the contents entry marked current
    function showWhere() {
      const cur = nav.querySelector('.toc > ul > li > a[aria-current], .toc > ol > li > a[aria-current], .toc-sec > summary > a[aria-current]');
      setWhere(cur ? cur.textContent.trim() : '');
    }
    const onDialogClick = (e) => {
      if (e.target === menuDlg) { // the backdrop, or the panel's own padding
        const r = menuDlg.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeMenu();
        return;
      }
      if (e.target.closest('.menu-close')) { closeMenu(); return; }
      // a contents entry: close first, so the page can scroll to it
      const a = e.target.closest('a[href^="#"]');
      if (a && !a.getAttribute('target')) closeMenu();
    };
    // a control used in the panel leaves it open and says what happened
    const later = () => setTimeout(showEffect, 0);
    const onLoad = () => { if (menuDlg.open) showEffect(); };
    const onViewport = () => { if (menuDlg.open) sizeMenu(); };

    root.classList.add('menu-on');
    placeNav();
    if (side.addEventListener) side.addEventListener('change', placeNav);
    btn.current.addEventListener('click', openMenu);
    menuDlg.addEventListener('close', tidy); // Escape
    menuDlg.addEventListener('click', onDialogClick);
    menuBody.addEventListener('click', later);
    menuBody.addEventListener('change', later);
    window.addEventListener('popstate', closeMenu);
    window.addEventListener('load', onLoad);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onViewport);
    const watch = window.MutationObserver ? new MutationObserver(showWhere) : null;
    if (watch) watch.observe(nav, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
    showWhere();
    page.keepMenu = () => {
      if (menuDlg.open) try { sessionStorage.setItem(REOPEN, String(Date.now())); } catch {}
    };
    page.openMenu = openMenu;
    page.closeMenu = closeMenu;
    let reopen = false;
    try {
      const at = Number(sessionStorage.getItem(REOPEN));
      sessionStorage.removeItem(REOPEN);
      reopen = Boolean(at) && Date.now() - at < 15000;
    } catch {}
    if (reopen) openMenu();
    return () => {
      if (side.removeEventListener) side.removeEventListener('change', placeNav);
      window.removeEventListener('popstate', closeMenu);
      window.removeEventListener('load', onLoad);
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', onViewport);
      if (watch) watch.disconnect();
    };
  }, [nav]);

  return (
    <>
      <button type="button" className="menu-btn" aria-label="Menu" aria-haspopup="dialog" aria-expanded={expanded ? 'true' : 'false'} ref={btn}>
        <Icon />
      </button>
      <span className="menu-where" aria-hidden="true">{where}</span>
      {createPortal(
        <dialog className="menu-dialog" aria-label="Contents" ref={dlg}>
          <div className="menu-head">
            <span className="menu-title">Contents</span>
            <button type="button" className="menu-close" aria-label="Close menu" ref={closeBtn}>×</button>
            <p className="menu-effect" aria-live="polite">{used ? menuEffect({ view, first, changes }) : ''}</p>
          </div>
          <div className="menu-body" ref={body} />
        </dialog>,
        dialogHost,
      )}
    </>
  );
}

// Draws the menu into the page's .menu-bar, now (the page's scripts after the
// bundle may open it), unless the page has no bar or contents, the browser
// has no modal dialogs, or the menu is drawn already.
export function mountMenu(mounts) {
  const bar = document.querySelector('.menu-bar');
  const nav = document.querySelector('nav.toc-nav');
  const claimed = document.documentElement.classList.contains('menu-on');
  if (!bar || !nav || !nav.parentNode || claimed || typeof document.createElement('dialog').showModal !== 'function') return false;
  // the dialog goes in a host of its own at the end of the page
  const dialogHost = document.createElement('div');
  dialogHost.setAttribute('data-rv-mount', '');
  document.body.appendChild(dialogHost);
  bar.textContent = ''; // the server drew it for the markup; React draws it again, live
  mounts.add('menu', <Menu nav={nav} dialogHost={dialogHost} />, bar, { sync: true });
  return true;
}

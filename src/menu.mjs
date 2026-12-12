// The phone menu, for review pages built as strings: below 61em, where the contents
// sidebar is not a sidebar, a bar pinned at the top holds a menu button (and
// the name of the section being read), and the button opens the contents nav
// as a modal panel. The nav element itself moves into the panel and back, so
// its controls keep one state. Without the script neither shows.
//
// The page needs: MENU_BAR and MENU_DIALOG in its markup, a <nav class="toc-nav">
// (with a <details class="toc"> inside, opened in the panel), MENU_CSS, and
// MENU_SCRIPT run after window.reviewPage exists. Optional hooks on
// window.reviewPage: beforeMenu() runs as the panel opens; menuEffect() returns
// a line saying what the panel's controls did. MENU_SCRIPT adds openMenu,
// closeMenu and keepMenu (call before a reload that should bring the panel back).
// A ReviewDoc page has MENU_BAR and MENU_CSS only: the browser bundle draws
// the rest (src/ui/Menu.jsx), and stays out of a bar MENU_SCRIPT has claimed.

export const MENU_ICON = '<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" focusable="false"><path d="M3 6h16M3 11h16M3 16h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

export const MENU_BUTTON = `<button type="button" class="menu-btn" aria-label="Menu" aria-haspopup="dialog" aria-expanded="false">${MENU_ICON}</button>`;

// The bar: the button and the section being read (the page script fills .menu-where).
export const MENU_BAR = `<div class="menu-bar">${MENU_BUTTON}<span class="menu-where" aria-hidden="true"></span></div>`;

export const MENU_DIALOG = '<dialog class="menu-dialog" aria-label="Menu"><div class="menu-head"><span class="menu-title">Menu</span><button type="button" class="menu-close" aria-label="Close menu">×</button><p class="menu-effect" aria-live="polite"></p></div><div class="menu-body"></div></dialog>';

export const MENU_CSS = `
.menu-bar, .menu-btn, .menu-dialog:not([open]) { display: none; }
html.menu-open { overflow: hidden; scrollbar-gutter: stable; }
@media not all and (min-width: 61em) {
  html.menu-on { --bar1: 44px; }
  html.menu-on .page { padding-top: calc(44px + 0.75rem); }
  html.menu-on [id] { scroll-margin-top: calc(var(--conn-h, 0px) + 44px + 0.5rem); }
  /* under the connection banner (--conn-h), under everything that opens over the page */
  html.menu-on .menu-bar { display: flex; align-items: center; position: fixed; z-index: 5; top: var(--conn-h, 0px); left: 0; right: 0; height: 44px; background: var(--bg); border-bottom: 1px solid var(--rule); }
  html.menu-on .menu-btn { display: flex; align-items: center; justify-content: center; flex: none; width: 44px; height: 44px; margin: 0; padding: 0; border: 0; border-right: 1px solid var(--rule); background: var(--bg); color: var(--fg); cursor: pointer; }
  .menu-where { flex: 1; min-width: 0; padding: 0 0.8rem; font: 700 1rem/1.2 var(--serif, Georgia, serif); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .menu-dialog[open] { display: flex; flex-direction: column; position: fixed; inset: 0 auto auto 0; box-sizing: border-box; width: min(22rem, 88vw); max-width: none; height: 100vh; height: var(--menu-h, 100dvh); max-height: none; margin: 0; padding: 0; border: 0; border-right: 1px solid var(--accent); background: var(--bg); color: var(--fg); box-shadow: 4px 0 24px rgba(0, 0, 0, 0.35); overscroll-behavior: contain; animation: menu-in 0.2s ease-out; }
  .menu-dialog::backdrop { background: rgba(0, 0, 0, 0.5); }
  .menu-head { display: flex; flex-wrap: wrap; align-items: center; padding: 0 0 0 1rem; border-bottom: 1px solid var(--rule); }
  .menu-title { flex: 1; font-weight: 700; }
  .menu-close { min-width: 44px; min-height: 44px; border: 0; background: none; color: var(--fg); font: inherit; font-size: 1.6rem; line-height: 1; cursor: pointer; }
  .menu-effect { flex-basis: 100%; margin: 0; padding: 0 1rem 0.5rem 0; color: var(--muted); font-size: 0.85rem; }
  .menu-effect:empty { display: none; }
  .menu-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0.75rem 1rem 1.5rem; }
  .menu-body .toc { border: 0; background: transparent; padding: 0; margin: 0; }
  .menu-body .toc > summary { display: none; }
  .menu-body .toc a { min-height: 44px; display: flex; align-items: center; box-sizing: border-box; }
  .menu-body .view-ctl button, .menu-body .chg-ctl select, .menu-body .chg-ctl input, .menu-body .chg-ctl button { min-height: 44px; }
  .menu-body .chg-ctl input, .menu-body .chg-ctl select { font-size: 16px; }
  .menu-btn:focus-visible, .menu-close:focus-visible { outline-offset: -3px; }
}
@keyframes menu-in { from { transform: translateX(-100%); } to { transform: none; } }
@media (prefers-reduced-motion: reduce) { .menu-dialog[open] { animation: none; } }
`;

export const MENU_SCRIPT = `(function () {
  var menuBtn = document.querySelector('.menu-btn');
  var menuDlg = document.querySelector('dialog.menu-dialog');
  var navEl = document.querySelector('nav.toc-nav');
  var page = window.reviewPage || (window.reviewPage = {});
  if (!menuBtn || !menuDlg || !navEl || !navEl.parentNode || typeof menuDlg.showModal !== 'function') return;
  var root = document.documentElement;
  var home = navEl.parentNode;
  var body = menuDlg.querySelector('.menu-body');
  var effect = menuDlg.querySelector('.menu-effect');
  var where = document.querySelector('.menu-where');
  var side = window.matchMedia ? window.matchMedia('(min-width: 61em)') : { matches: true };
  var REOPEN = 'review-menu-reopen:' + location.pathname + ':' + document.title;
  function placeNav() {
    if (!side.matches) {
      if (navEl.parentNode !== body) body.appendChild(navEl);
      var t = navEl.querySelector('details.toc');
      if (t) t.open = true;
    } else {
      closeMenu();
      if (navEl.parentNode !== home) home.insertBefore(navEl, home.firstChild);
    }
  }
  function showEffect() { effect.textContent = page.menuEffect ? page.menuEffect() || '' : ''; }
  // with the on-screen keyboard up the panel shrinks to what is left, so its text boxes stay in reach
  function sizeMenu() {
    var vv = window.visualViewport;
    var keyboard = vv && vv.scale <= 1.01 && window.innerHeight - vv.height > 120;
    if (keyboard) menuDlg.style.setProperty('--menu-h', Math.round(vv.height) + 'px'); else menuDlg.style.removeProperty('--menu-h');
  }
  function tidy() {
    if (!root.classList.contains('menu-open')) return;
    root.classList.remove('menu-open');
    menuBtn.setAttribute('aria-expanded', 'false');
    if (getComputedStyle(menuBtn).display !== 'none') menuBtn.focus({ preventScroll: true });
  }
  function closeMenu() { if (menuDlg.open) menuDlg.close(); tidy(); }
  function openMenu() {
    if (side.matches || menuDlg.open) return;
    if (page.beforeMenu) page.beforeMenu();
    showEffect();
    sizeMenu();
    root.classList.add('menu-open');
    menuBtn.setAttribute('aria-expanded', 'true');
    menuDlg.showModal();
    menuDlg.querySelector('.menu-close').focus({ preventScroll: true });
    var cur = navEl.querySelector('a[aria-current="true"]') || navEl.querySelector('a[aria-current]');
    if (cur) body.scrollTop += cur.getBoundingClientRect().top - body.getBoundingClientRect().top - (body.clientHeight - cur.offsetHeight) / 2;
  }
  // the bar names the section being read: the contents entry marked current
  function showWhere() {
    if (!where) return;
    var cur = navEl.querySelector('.toc > ul > li > a[aria-current], .toc > ol > li > a[aria-current], .toc-sec > summary > a[aria-current]');
    where.textContent = cur ? cur.textContent.trim() : '';
  }
  root.classList.add('menu-on');
  placeNav();
  if (side.addEventListener) side.addEventListener('change', placeNav);
  menuBtn.addEventListener('click', openMenu);
  menuDlg.addEventListener('close', tidy); // Escape
  menuDlg.addEventListener('click', function (e) {
    if (e.target === menuDlg) { // the backdrop, or the panel's own padding
      var r = menuDlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeMenu();
      return;
    }
    if (e.target.closest('.menu-close')) return closeMenu();
    // a contents entry: close first, so the page can scroll to it
    var a = e.target.closest('a[href^="#"]');
    if (a && !a.getAttribute('target')) closeMenu();
  });
  // a control used in the panel leaves it open and says what happened
  body.addEventListener('click', function () { setTimeout(showEffect, 0); });
  body.addEventListener('change', function () { setTimeout(showEffect, 0); });
  window.addEventListener('popstate', closeMenu);
  window.addEventListener('load', function () { if (menuDlg.open) showEffect(); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { if (menuDlg.open) sizeMenu(); });
  if (window.MutationObserver) new MutationObserver(showWhere).observe(navEl, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  showWhere();
  page.keepMenu = function () { if (menuDlg.open) try { sessionStorage.setItem(REOPEN, String(Date.now())); } catch (e) {} };
  page.openMenu = openMenu;
  page.closeMenu = closeMenu;
  var reopen = false;
  try {
    var at = Number(sessionStorage.getItem(REOPEN));
    sessionStorage.removeItem(REOPEN);
    reopen = Boolean(at) && Date.now() - at < 15000;
  } catch (e) {}
  if (reopen) openMenu();
})();`;

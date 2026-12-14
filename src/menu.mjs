// The phone menu's markup and styles for a ReviewDoc page: below 61em, where
// the contents sidebar is not a sidebar, a bar pinned at the top holds a menu
// button (and the name of the section being read), and the button opens the
// contents nav as a modal panel. The page has MENU_BAR and MENU_CSS; the
// browser bundle draws the rest (src/ui/Menu.jsx). Without the bundle neither
// shows.

export const MENU_ICON = '<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" focusable="false"><path d="M3 6h16M3 11h16M3 16h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

export const MENU_BUTTON = `<button type="button" class="menu-btn" aria-label="Menu" aria-haspopup="dialog" aria-expanded="false">${MENU_ICON}</button>`;

// The bar: the button and the section being read (the page script fills .menu-where).
export const MENU_BAR = `<div class="menu-bar">${MENU_BUTTON}<span class="menu-where" aria-hidden="true"></span></div>`;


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
  .menu-body .toc-index a { min-height: 44px; display: inline-flex; align-items: center; box-sizing: border-box; }
  .menu-body .toc a { min-height: 44px; display: flex; align-items: center; box-sizing: border-box; }
  .menu-body .view-ctl button, .menu-body .chg-ctl select, .menu-body .chg-ctl input, .menu-body .chg-ctl button { min-height: 44px; }
  .menu-body .chg-ctl input, .menu-body .chg-ctl select { font-size: 16px; }
  .menu-btn:focus-visible, .menu-close:focus-visible { outline-offset: -3px; }
}
@keyframes menu-in { from { transform: translateX(-100%); } to { transform: none; } }
@media (prefers-reduced-motion: reduce) { .menu-dialog[open] { animation: none; } }
`;

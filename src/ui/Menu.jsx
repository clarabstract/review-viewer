// The phone menu: below 61em, where the contents are not a sidebar, a bar
// pinned at the top with the section being read and a button that opens the
// contents as a modal panel. App.jsx draws the contents in the panel there,
// and in the sidebar otherwise (useInMenu).
//
// In the panel a contents entry closes it first, so the page can scroll to
// what it names; a control used in it leaves it open, and the line at its
// top says what the controls did: the detail view, and the comparison if
// there is one.

import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { LayerContext, TravelledContext } from '../doc/context.mjs';
import { useAboveKeyboard, useHydrated, useMediaQuery } from '../doc/hooks.mjs';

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

// Escape in a dialog is the dialog's, not what floats over the page behind it.
export const keepEscape = (e) => { if (e.key === 'Escape') e.stopPropagation(); };

// `where`: the section being read. `children(close)`: the contents, drawn
// while they are in the menu (`inMenu`). `reading`: a ref to their entry for
// what is being read. The panel is a native dialog: the browser keeps the
// page behind it out of reach, closes it on Escape and gives focus back.
export function Menu({ inMenu = false, where = '', view = null, first = null, changes = null, reading, children }) {
  const [dlg, setDlg] = useState(null);
  const body = useRef(null);
  const closeBtn = useRef(null);
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false); // the line says nothing until the panel has been opened
  // with the on-screen keyboard up the panel shrinks to what is left, so its text boxes stay in reach
  const height = useAboveKeyboard();

  const openMenu = () => {
    if (!dlg || dlg.open) return;
    setUsed(true);
    setOpen(true);
    dlg.showModal();
    closeBtn.current.focus({ preventScroll: true });
    if (!reading.current) return;
    const at = reading.current.getBoundingClientRect();
    const box = body.current.getBoundingClientRect();
    body.current.scrollBy(0, at.top - box.top - (box.height - at.height) / 2);
  };
  const close = useCallback(() => dlg?.close(), [dlg]);
  const travelled = useContext(TravelledContext);
  useEffect(() => {
    if (travelled) close();
  }, [travelled, close]);
  // a press on the backdrop, not on the panel's own padding
  const onClick = (e) => {
    if (e.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  };
  if (open && !inMenu) setOpen(false); // the window grew: the contents are the sidebar again

  return (
    <>
      <div className={inMenu ? 'menu-bar menu-on' : 'menu-bar'}>
        <button type="button" className="menu-btn" aria-label="Menu" aria-haspopup="dialog" aria-expanded={open} onClick={openMenu}>
          <BarIcon />
        </button>
        <span className="menu-where" aria-hidden="true">{where}</span>
      </div>
      {/* the page behind it is still. Not html:has(dialog[open]): the browser would weigh that again each time anything opens */}
      {open && <style>{'html { overflow: hidden; scrollbar-gutter: stable; }'}</style>}
      {inMenu && (
        // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions -- a press on the backdrop closes it; the keyboard has Escape and the close button
        <dialog className="menu-dialog" aria-label="Contents" ref={setDlg} style={height ? { height } : undefined} onClick={onClick} onKeyDown={keepEscape} onClose={() => setOpen(false)}>
          <LayerContext.Provider value={dlg}>
            <div className="menu-head">
              <span className="menu-title">Contents</span>
              <button type="button" className="menu-close" aria-label="Close menu" ref={closeBtn} onClick={close}>×</button>
              <p className="menu-effect" aria-live="polite">{used ? menuEffect({ view, first, changes }) : ''}</p>
            </div>
            <div className="menu-body" ref={body}>{children(close)}</div>
          </LayerContext.Provider>
        </dialog>
      )}
    </>
  );
}

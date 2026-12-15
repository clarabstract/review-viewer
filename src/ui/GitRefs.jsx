// The message, author and date of a commit named on the page, on hover,
// focus or tap. Refs.jsx and the server (a reply's HTML) mark the commits,
// as .git-ref elements that say they are described by this; this is the one
// popover that shows them all, so one listener on the document hears them.

import { autoUpdate, flip, offset, shift, size, useDismiss, useFloating } from '@floating-ui/react';
import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { when } from './git-refs.mjs';
import { useCommits } from '../client/commits.mjs';

const PLACING = [
  offset(4),
  flip({ padding: 8 }),
  shift({ padding: 8 }),
  size({ padding: 8, apply: ({ availableHeight, elements }) => Object.assign(elements.floating.style, { maxHeight: `${Math.max(80, availableHeight)}px` }) }),
];

// nothing until the commit is looked up: one the server marked may not have been yet
function Pop({ target, setPop, hide }) {
  const commit = useCommits(target.getAttribute('data-git-ref'))(target.getAttribute('data-git-ref'));
  const { refs, floatingStyles, context } = useFloating({
    open: Boolean(commit),
    onOpenChange: (_open, e, why) => {
      if (why === 'escape-key') e.preventDefault(); // closes this, not what it is in
      hide();
    },
    elements: { reference: target },
    placement: 'bottom-start',
    strategy: 'fixed',
    transform: false,
    middleware: PLACING,
    whileElementsMounted: autoUpdate,
  });
  useDismiss(context, { outsidePress: (e) => !refOf(e.target), ancestorScroll: true, capture: { escapeKey: true } });
  const setEl = useCallback((el) => {
    refs.setFloating(el);
    setPop(el);
  }, [refs, setPop]);
  if (!commit) return null;
  return (
    <div className="git-ref-pop" id="git-ref-pop" role="tooltip" style={floatingStyles} ref={setEl}>
      <div className="git-ref-subject">{commit.subject}</div>
      <div className="git-ref-by">{`${commit.author} · ${when(commit.date)} · ${commit.sha.slice(0, 10)}`}</div>
      {commit.body ? <div className="git-ref-body">{commit.body}</div> : null}
    </div>
  );
}

const refOf = (n) => n?.closest?.('.git-ref') ?? null;

export function GitRefs() {
  const [shown, setShown] = useState(null); // the ref it is about
  const [pop, setPop] = useState(null); // the popover's element
  const inPop = (n) => Boolean(pop?.contains(n));
  const call = useEffectEvent((f, ...args) => f({ shown, inPop, pop }, ...args));

  useEffect(() => {
    let timer = 0; // to show one, or to put it away
    let pressed = null; // what was showing when the pointer went down: focus opens it mid-tap, before the click
    const show = (t) => {
      clearTimeout(timer);
      flushSync(() => setShown(t));
    };
    const hide = () => show(null);
    const later = (f, ms) => {
      clearTimeout(timer);
      timer = setTimeout(f, ms);
    };
    const hideSoon = () => later(hide, 200);
    // each handler has what is on the page when it is called
    const on = (target, type, fn, opts) => {
      const listener = (e) => call(fn, e);
      target.addEventListener(type, listener, opts);
      return () => target.removeEventListener(type, listener, opts);
    };
    const offs = [
      on(document, 'pointerover', (now, e) => {
        if (e.pointerType !== 'mouse') return;
        const t = refOf(e.target);
        if (now.inPop(e.target) || (t && t === now.shown)) clearTimeout(timer);
        else if (t) later(() => { if (t.isConnected) show(t); }, 150);
      }),
      on(document, 'pointerout', (now, e) => {
        if (e.pointerType !== 'mouse') return;
        const from = refOf(e.target) || (now.inPop(e.target) ? now.pop : null);
        if (from && !from.contains(e.relatedTarget)) hideSoon();
      }),
      on(document, 'pointerdown', (now) => { pressed = now.shown; }, true),
      on(document, 'focusin', (_now, e) => { const t = refOf(e.target); if (t) show(t); }),
      on(document, 'focusout', (now, e) => { if (refOf(e.target) && !now.inPop(e.relatedTarget)) hideSoon(); }),
      on(document, 'click', (_now, e) => {
        const t = refOf(e.target);
        if (!t || t.closest('a, button, summary, label')) return;
        if (pressed === t) hide(); else show(t);
      }),
      on(window, 'resize', (now) => { if (now.shown) hide(); }),
    ];
    return () => {
      for (const off of offs) off();
      clearTimeout(timer);
    };
  }, []);

  // a modal dialog covers everything outside it
  return shown && createPortal(<Pop key={shown.getAttribute('data-git-ref')} target={shown} setPop={setPop} hide={() => flushSync(() => setShown(null))} />, shown.closest('dialog') ?? document.body);
}

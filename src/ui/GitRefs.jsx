// The message, author and date of a commit named on the page, on hover,
// focus or tap. Refs.jsx and the server (a reply's HTML) mark the commits,
// as .git-ref elements; this is the one popover that shows them all.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { when } from './git-refs.mjs';

function place(pop, target) {
  const r = target.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const below = vh - r.bottom - 12;
  const above = r.top - 12;
  pop.style.maxHeight = '';
  pop.style.left = '0px';
  pop.style.top = '0px';
  const up = pop.offsetHeight > below && above > below;
  pop.style.maxHeight = `${Math.max(80, up ? above : below)}px`;
  pop.style.left = `${Math.max(8, Math.min(r.left, vw - pop.offsetWidth - 8))}px`;
  pop.style.top = `${up ? Math.max(8, r.top - pop.offsetHeight - 4) : r.bottom + 4}px`;
}

function Pop({ commit, target, popRef }) {
  useLayoutEffect(() => { place(popRef.current, target); });
  return (
    <div className="git-ref-pop" id="git-ref-pop" role="tooltip" ref={popRef}>
      <div className="git-ref-subject">{commit.subject}</div>
      <div className="git-ref-by">{`${commit.author} · ${when(commit.date)} · ${commit.sha.slice(0, 10)}`}</div>
      {commit.body ? <div className="git-ref-body">{commit.body}</div> : null}
    </div>
  );
}

export function GitRefs({ commits }) {
  const [shown, setShown] = useState(null); // { target, ref }
  const popRef = useRef(null);
  // where the popover is drawn: a host of its own, moved into a modal dialog when the ref is in one
  const [host] = useState(() => {
    const n = document.createElement('div');
    n.setAttribute('data-rv-mount', '');
    return n;
  });

  useEffect(() => {
    const { commitOf } = commits;
    let shownFor = null;
    let openTimer = 0;
    let hideTimer = 0;
    let pressed = null; // what was showing when the pointer went down: focus opens it mid-tap, before the click
    const inPop = (n) => Boolean(popRef.current && popRef.current.contains(n));
    const refOf = (n) => (n && n.closest ? n.closest('.git-ref') : null);

    // one the server marked may not have been looked up yet
    let wanted = null;
    function show(t) {
      const ref = t.getAttribute('data-git-ref');
      wanted = t;
      if (commitOf(ref)) open(t);
      else commits.lookUp([ref]).then(() => { if (wanted === t && t.isConnected && commitOf(ref)) open(t); });
    }
    function open(t) {
      clearTimeout(openTimer);
      clearTimeout(hideTimer);
      if (shownFor && shownFor !== t) shownFor.removeAttribute('aria-describedby');
      shownFor = t;
      t.setAttribute('aria-describedby', 'git-ref-pop');
      // a modal dialog covers everything outside it
      const container = t.closest('dialog') || document.body;
      if (host.parentNode !== container) container.appendChild(host);
      flushSync(() => setShown({ target: t, ref: t.getAttribute('data-git-ref') }));
    }
    function hide() {
      clearTimeout(openTimer);
      clearTimeout(hideTimer);
      wanted = null;
      if (!shownFor) return;
      shownFor.removeAttribute('aria-describedby');
      shownFor = null;
      flushSync(() => setShown(null));
    }
    const hideSoon = () => { clearTimeout(openTimer); clearTimeout(hideTimer); hideTimer = setTimeout(hide, 200); };

    // ---- Showing one ----
    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      return () => target.removeEventListener(type, fn, opts);
    };
    const offs = [
      on(document, 'pointerover', (e) => {
        if (e.pointerType !== 'mouse') return;
        if (inPop(e.target)) { clearTimeout(hideTimer); return; }
        const t = refOf(e.target);
        if (!t) return;
        clearTimeout(hideTimer);
        clearTimeout(openTimer);
        if (t !== shownFor) openTimer = setTimeout(() => { if (t.isConnected) show(t); }, 150);
      }),
      on(document, 'pointerout', (e) => {
        if (e.pointerType !== 'mouse') return;
        const from = refOf(e.target) || (inPop(e.target) ? popRef.current : null);
        if (from && !from.contains(e.relatedTarget)) hideSoon();
      }),
      on(document, 'pointerdown', (e) => {
        pressed = shownFor;
        if (!refOf(e.target) && !inPop(e.target)) hide();
      }, true),
      on(document, 'focusin', (e) => { const t = refOf(e.target); if (t) show(t); }),
      on(document, 'focusout', (e) => { if (refOf(e.target) && !inPop(e.relatedTarget)) hideSoon(); }),
      on(document, 'click', (e) => {
        const t = refOf(e.target);
        if (!t || t.closest('a, button, summary, label')) return;
        if (pressed === t) hide(); else show(t);
      }),
      on(document, 'keydown', (e) => {
        if (e.key !== 'Escape' || !shownFor) return;
        e.stopPropagation(); // closes this, not what it is in
        e.preventDefault();
        hide();
      }, true),
      on(window, 'scroll', (e) => { if (shownFor && !inPop(e.target)) hide(); }, { passive: true, capture: true }),
      on(window, 'resize', hide),
    ];

    return () => {
      for (const off of offs) off();
      clearTimeout(openTimer);
      clearTimeout(hideTimer);
      host.remove();
    };
  }, [commits, host]);

  const commit = shown && commits.commitOf(shown.ref);
  return shown && commit ? createPortal(<Pop commit={commit} target={shown.target} popRef={popRef} />, host) : null;
}

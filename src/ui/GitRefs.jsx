// The review server's git refs: any commit named on the page (a hash, a
// version tag, HEAD~2) shows its message, author and date on hover, focus or
// tap. What looks like a ref is looked up (git-refs.mjs); one the folder's
// repository doesn't have stays plain text.
//
// Text React draws is marked by <Refs>, HTML it puts on the page as it is
// (a reply from the server) by <Html>. Text other scripts put on the page
// is marked by a scan of the page's own DOM, which never touches what React
// owns (the root, its mount hosts, the sidebar island, the bars): it wraps
// the ref in a span in place, and looks again at whatever is added later.

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { refsIn, segments, tooltipFor, when } from './git-refs.mjs';

export const CommitsContext = createContext(null);

const NEVER = () => () => {};
// Re-renders when more commits are known.
function useCommits(commits) {
  useSyncExternalStore(commits ? commits.subscribe : NEVER, commits ? commits.version : () => 0);
  return commits;
}

// `text`, with the refs in it that name a commit marked. `compared`: HEAD alone counts.
// `control`: the text is in a link or a button, which is what takes focus and taps.
export function Refs({ text, compared = false, control = false }) {
  const commits = useCommits(useContext(CommitsContext));
  const refs = commits ? refsIn(text, compared).join(',') : '';
  useEffect(() => {
    if (refs) commits.lookUp(refs.split(','));
  }, [commits, refs]);
  if (!commits || !refs) return text;
  return segments(text, compared, commits.commitOf).map((p, i) => (typeof p === 'string' ? p : (
    <span key={i} className="git-ref" data-git-ref={p.ref} tabIndex={control ? undefined : 0}>{p.ref}</span>
  )));
}

// The tooltip a comparison source's label gets from the commits it names.
export function useTooltips() {
  const commits = useCommits(useContext(CommitsContext));
  return (text) => (commits ? tooltipFor(text, commits.commitOf) : '');
}

// Asks for the commits a list of labels name, once, as they change.
export function useLookUp(texts) {
  const commits = useContext(CommitsContext);
  const refs = commits ? texts.flatMap((t) => refsIn(t, true)).join(',') : '';
  useEffect(() => {
    if (refs) commits.lookUp(refs.split(','));
  }, [commits, refs]);
}

// not React's: scripts' own text is scanned, these are left alone
const OWNED = '[data-rv-root], [data-rv-mount], [data-island]';
const INSIDE_SKIP = 'script, style, textarea, input, select, svg, [contenteditable], .git-ref, .git-ref-pop';
const SKIP = `${INSIDE_SKIP}, ${OWNED}, .rv-conn, .rv-update, .toc-nav`;

// ---- Marking text that is already on the page ----
const reCompared = (node) => Boolean(node.parentElement.closest('.chg-strip'));
function textNodes(root, skip) {
  const out = [];
  if (root.nodeType === 3) {
    if (root.parentElement) out.push(root);
  } else if (root.nodeType === 1) {
    const w = document.createTreeWalker(root, 4);
    while (w.nextNode()) out.push(w.currentNode);
  }
  return out
    .filter((n) => n.data.length > 4 || n.data === 'HEAD')
    .filter((n) => n.isConnected && refsIn(n.data, reCompared(n)).length && !n.parentElement.closest(skip));
}
function wrap(node, commitOf) {
  const compared = reCompared(node);
  const parts = segments(node.data, compared, commitOf);
  if (!parts.some((p) => typeof p !== 'string')) return;
  // in a link or a button, that is what is focused and tapped
  const inControl = node.parentElement.closest('a, button, summary, label');
  const bits = document.createDocumentFragment();
  for (const p of parts) {
    if (typeof p === 'string') {
      bits.appendChild(document.createTextNode(p));
    } else {
      const s = document.createElement('span');
      s.className = 'git-ref';
      s.setAttribute('data-git-ref', p.ref);
      if (!inControl) s.tabIndex = 0;
      s.textContent = p.ref;
      bits.appendChild(s);
    }
  }
  node.parentNode.replaceChild(bits, node);
}
// Marks the refs in the text under `roots` (elements or text nodes) once they are looked up.
export function markRefs(roots, commits, skip = INSIDE_SKIP) {
  const nodes = roots.flatMap((r) => textNodes(r, skip));
  if (!nodes.length) return;
  commits.lookUp(nodes.flatMap((n) => refsIn(n.data, reCompared(n)))).then(() => {
    // the page may have changed while it was looked up, and two looks can overlap
    for (const n of nodes) if (n.isConnected && !n.parentElement.closest(skip)) wrap(n, commits.commitOf);
  });
}

// HTML that React puts on the page as it is (a reply or an outcome, rendered
// and escaped by the server), with the commits named in it marked.
export function Html({ html, className, tag: Tag = 'div' }) {
  const commits = useContext(CommitsContext);
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (commits && ref.current) markRefs([ref.current], commits);
  }, [commits, html]);
  return <Tag className={className} ref={ref} dangerouslySetInnerHTML={{ __html: html || '' }} />;
}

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
    const { commitOf, lookUp } = commits;
    let shownFor = null;
    let openTimer = 0;
    let hideTimer = 0;
    let pressed = null; // what was showing when the pointer went down: focus opens it mid-tap, before the click
    const inPop = (n) => Boolean(popRef.current && popRef.current.contains(n));
    const refOf = (n) => (n && n.closest ? n.closest('.git-ref') : null);

    function show(t) {
      const c = commitOf(t.getAttribute('data-git-ref'));
      if (!c) return;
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
      if (!shownFor) return;
      shownFor.removeAttribute('aria-describedby');
      shownFor = null;
      flushSync(() => setShown(null));
    }
    const hideSoon = () => { clearTimeout(openTimer); clearTimeout(hideTimer); hideTimer = setTimeout(hide, 200); };

    // an option can hold no markup: its commits go in its tooltip, and the list's
    const optionsOnPage = () => [...document.querySelectorAll('#chg-source option')].filter((o) => !o.closest(OWNED));
    function options() {
      const all = optionsOnPage();
      const refs = all.flatMap((o) => refsIn(o.textContent, true));
      if (!refs.length) return;
      lookUp(refs).then(() => {
        for (const o of all) {
          const lines = tooltipFor(o.textContent, commitOf);
          if (lines && o.title !== lines) o.title = lines;
        }
        const sel = document.getElementById('chg-source');
        const chosen = sel && sel.selectedOptions[0];
        const tip = chosen && chosen.value ? chosen.title : all.filter((o) => o.value && o.title).map((o) => o.title).join('\n\n');
        if (sel && sel.title !== tip) sel.title = tip;
      });
    }
    const look = (roots) => markRefs(roots, commits, SKIP);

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

    let waiting = [];
    let timer = 0;
    const observer = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') waiting.push(m.target);
        else m.addedNodes.forEach((n) => waiting.push(n));
      }
      if (waiting.length && !timer) {
        timer = setTimeout(() => {
          timer = 0;
          const roots = waiting.filter((n) => n.isConnected);
          waiting = [];
          look(roots);
          if (roots.some((n) => n.nodeName === 'OPTION' || (n.querySelector && n.querySelector('option')))) options();
        }, 100);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    look([document.body]);
    options();

    return () => {
      for (const off of offs) off();
      observer.disconnect();
      clearTimeout(timer);
      clearTimeout(openTimer);
      clearTimeout(hideTimer);
      host.remove();
    };
  }, [commits, host]);

  const commit = shown && commits.commitOf(shown.ref);
  return shown && commit ? createPortal(<Pop commit={commit} target={shown.target} popRef={popRef} />, host) : null;
}

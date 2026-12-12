// The review server's ask and comment actions, on every page it serves
// (never on a static copy or the error page).
//
// Every place an item is named gets the same two actions, "Ask" and
// "Comment": in the head (data-target-head) of each element the page marks
// with data-target and data-accepts, for every target the server's state
// has, and inside the preview popover (data-preview) while it shows. On a
// device that hovers they show while the item is hovered or holds focus (the
// space is kept, so nothing moves); on touch, one "more" button opens the
// panel that holds them. An item with a comment or questions shows a marker
// with a count, and "new" while a reply is unseen. Under a note's or
// finding's controls, the agent's outcome on it, which counts as read once it
// has been on screen.
//
// Both actions open one floating panel (a separate element from the shared
// preview popover, so the preview's own hover and focus rules can't close it
// while typing). It closes on Escape, its close button, or after a submit
// shows the result and the reader clicks elsewhere. It can be moved by its
// title bar. Comments are saved as whole answer entries, keeping their other
// fields; questions are sent as they are.
//
// Each set of actions is drawn into a host of its own put first in the
// target's head. The page copies content into place (lazily filled card
// bodies) and into previews: a copy of a host is dead markup, which is
// replaced. One click listener on the document opens the panel from any of
// them.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useConnection } from '../live/hooks.jsx';
import { isSendKey, keyHint } from '../live/keys.mjs';
import { useReview } from './review-hooks.mjs';
import { revealTop, scrollPlan } from './thread-plan.mjs';
import { ThreadView } from './ThreadView.jsx';
import { whyNot } from './words.mjs';

// what the page copies (data-copy, templates) and the panel's own context get no actions
const DEAD = 'template, [data-copy], .ia-panel';
const OURS = '[data-rv-mount], [data-rv-root], .ia-panel';
const HOSTS = '[data-ia-host], [data-ia-outcome]';

function makeHost(tag, attr) {
  const n = document.createElement(tag);
  n.setAttribute('data-rv-mount', '');
  n.setAttribute(attr, '');
  return n;
}
const same = (a, b) => a.length === b.length && a.every((x, i) => x.host === b[i].host && x.target === b[i].target && x.how === b[i].how);

function counts(review, id) {
  const a = review.answer(id) || {};
  const qs = review.questions(id);
  return {
    comment: a.comment ? 1 : 0,
    // an outcome shows under the comment; on its own (an overruled choice) it counts by itself
    outcome: a.outcomeHtml && !a.comment ? 1 : 0,
    hasOutcome: Boolean(a.outcomeHtml),
    questions: qs.length,
    waiting: qs.filter((q) => q.status !== 'answered').length,
    fresh: qs.filter(review.isNew).length + (review.outcomeNew(id) ? 1 : 0),
  };
}

const BUBBLE = (
  <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M2 3.5A1.5 1.5 0 0 1 3.5 2h9A1.5 1.5 0 0 1 14 3.5v6a1.5 1.5 0 0 1-1.5 1.5H7l-3 3v-3h-.5A1.5 1.5 0 0 1 2 9.5z" fill="currentColor" /></svg>
);

function Acts({ review, target, how }) {
  const name = review.label(target);
  const c = counts(review, target);
  const total = c.comment + c.outcome + c.questions;
  const parts = [];
  if (c.comment) parts.push('your comment');
  if (c.hasOutcome) parts.push('the outcome');
  if (c.questions) parts.push(`${c.questions} question${c.questions === 1 ? '' : 's'}${c.waiting ? ` (${c.waiting} waiting)` : ''}`);
  if (c.fresh) parts.push(`${c.fresh} new`);
  return (
    <span className={`ia-acts ${how === 'row' ? 'ia-row' : how === 'flex' ? 'ia-flex' : 'ia-head'}`} data-target={target}>
      <button type="button" className="ia-act" data-ia="ask" aria-label={`Ask about ${name}`}>Ask</button>
      <button type="button" className="ia-act" data-ia="comment" aria-label={`Comment on ${name}`}>Comment</button>
      <button type="button" className={`ia-mark${c.fresh ? ' ia-new' : ''}`} data-ia="view" hidden={!total} aria-label={total ? `Show ${parts.join(', ')} on ${name}` : undefined}>
        {BUBBLE}
        <span className="ia-count">{String(total)}</span>
        {c.fresh ? <span className="ia-new-tag">new</span> : null}
      </button>
      {/* touch only: opens the panel, which holds the two actions (a pinned heading has no room for them) */}
      <button type="button" className="ia-more" data-ia="view" aria-haspopup="dialog" aria-label={`Ask or comment on ${name}`}>⋯</button>
    </span>
  );
}

// The outcome alone, as under a note's verdict or answer. Shown in place, so
// reading it here counts: read once it has been on screen (at once without
// IntersectionObserver); the panel marks its own.
function OutcomeBlock({ review, id }) {
  const a = review.answer(id) || {};
  const ref = useRef(null);
  const key = `${a.outcomeHtml}|${a.resolved || ''}`;
  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') {
      review.markSeen([], id);
      return undefined;
    }
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((x) => x.isIntersecting)) return;
      watch.disconnect();
      review.markSeen([], id);
    });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="ia-outcome" ref={ref}>
      <ThreadView outcomeHtml={a.outcomeHtml} resolved={a.resolved} outcomeFresh={false} />
    </div>
  );
}

// ---- The panel ----

// A waiting question: who is answering it, as the server's state says
function waitingText(x, words) {
  if (x.answering === 'watcher') return `Waiting for a reply: the ${words.agent} is answering…`;
  if (x.answering === 'waking') return `Waiting for a reply: waking the ${words.agent}…`;
  if (x.wakeFailed) return "Waiting for a reply: couldn't be answered automatically; it's queued for the next session.";
  return 'Waiting for a reply';
}

const NEAR_END = 24;
const reduced = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const atEnd = (th) => th.scrollHeight - th.scrollTop - th.clientHeight <= NEAR_END;
// scroll the thread box itself (never the page) so an entry shows in full
function reveal(th, entry, smooth) {
  if (!entry) return;
  const er = entry.getBoundingClientRect();
  const tr = th.getBoundingClientRect();
  const top = er.top - tr.top + th.scrollTop;
  const to = revealTop(top, top + er.height, th.scrollTop, th.clientHeight);
  if (Math.abs(to - th.scrollTop) < 1) return;
  if (smooth && !reduced() && th.scrollTo && Math.abs(to - th.scrollTop) <= th.clientHeight * 2) th.scrollTo({ top: to, behavior: 'smooth' });
  else th.scrollTop = to;
}
function viewport() {
  const vv = window.visualViewport;
  return { left: vv ? vv.offsetLeft : 0, top: vv ? vv.offsetTop : 0, w: vv ? vv.width : document.documentElement.clientWidth, h: vv ? vv.height : window.innerHeight };
}
const pageRect = (r) => ({ left: r.left + window.scrollX, right: r.right + window.scrollX, top: r.top + window.scrollY, bottom: r.bottom + window.scrollY, width: r.width });

const CLOSED = { open: false, target: null, mode: 'view', hint: '', status: '', done: '', retry: false, readOnly: false, context: false, seq: 0 };

// `api` is filled with { open(target, mode, opener, fromPop, readOnly), close(refocus), isOpen(), editFirst? }.
function Panel({ live, review, api, shared }) {
  useReview(review);
  const conn = useConnection(live);
  const words = review.words;
  const [view, setView] = useState(CLOSED);
  const [text, setText] = useState('');
  const [cue, setCue] = useState(false);
  const root = useRef(null);
  const head = useRef(null);
  const th = useRef(null);
  const box = useRef(null);
  const ctx = useRef(null);
  const closeBtn = useRef(null);
  const [boxId] = useState(() => `ia-text-${Math.random().toString(36).slice(2)}`);
  // what the panel keeps between draws
  const p = useRef({ moved: null, anchor: null, beside: null, opener: null, trigger: null, drawn: null, replies: {}, asked: null, submitted: null, drafts: {}, hintNext: null, focusNext: false, sending: {}, context: [], freshShown: new Set(), atEndBefore: true });
  const viewRef = useRef(view);
  viewRef.current = view;
  const textRef = useRef(text);
  textRef.current = text;
  const P = p.current;
  if (th.current && view.open) P.atEndBefore = atEnd(th.current); // before this draw changes it
  const off = whyNot(conn);

  // what was typed and not sent: this page's, else the tab's kept copy
  const draftOf = (k) => (P.drafts[k] != null ? P.drafts[k] : review.draft.get(`ia:${k}`) || null);
  function textFor(target, mode, current) {
    if (mode === 'comment') {
      const d = draftOf(`${target}|comment`);
      return d != null ? d : (review.answer(target) || {}).comment || '';
    }
    if (mode === 'ask') return draftOf(`${target}|ask`) || '';
    return current;
  }

  function setMode(mode, focus, extra = {}) {
    const v = viewRef.current;
    // what Edit first says about the proposal it loaded; any other change of mode clears it
    const hint = P.hintNext || '';
    P.hintNext = null;
    if (focus) P.focusNext = true;
    flushSync(() => {
      setText(textFor(v.target, mode, textRef.current));
      setView({ ...v, mode, hint, status: '', done: mode !== 'view' ? '' : v.done, retry: false, ...extra });
    });
  }

  // ---- Where it sits ----
  function keepMoved() {
    const el = root.current;
    const m = P.moved;
    const vp = viewport();
    const w = el.offsetWidth;
    // how far down the panel the handle ends (its border and margins included)
    const h = Math.ceil(head.current.getBoundingClientRect().bottom - el.getBoundingClientRect().top) || 44;
    const minX = vp.left + 8;
    const maxX = Math.max(minX, vp.left + vp.w - Math.min(w, vp.w - 16) - 8);
    m.x = Math.max(minX, Math.min(m.x, maxX));
    m.y = Math.max(vp.top, Math.min(m.y, vp.top + vp.h - h));
    el.style.position = 'fixed';
    el.style.left = `${m.x}px`;
    el.style.top = `${m.y}px`;
  }
  function place() {
    const el = root.current;
    if (!el || !P.anchor) return;
    if (P.moved) { keepMoved(); return; }
    el.style.position = '';
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const w = Math.min(448, vw - 16);
    el.style.width = `${w}px`;
    // the anchor is kept in page coordinates, so a later redraw doesn't jump
    const sx = window.scrollX;
    const sy = window.scrollY;
    const a = P.anchor;
    const r = { left: a.left - sx, right: a.right - sx, top: a.top - sy, bottom: a.bottom - sy, width: a.width };
    const h = el.offsetHeight;
    let left = Math.max(8, Math.min(r.right - w, vw - w - 8));
    if (r.width > w) left = Math.max(8, Math.min(r.left, vw - w - 8));
    const below = vh - r.bottom - 8;
    // never under the bars pinned at the top (lost connection, revising, updated)
    const min = 8 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--conn-h')) || 0);
    let top = below >= h || below >= r.top - min ? r.bottom + 6 : Math.max(min, r.top - h - 6);
    // beside the item, where the window has room for it there, so the item stays readable
    if (P.beside && P.beside.isConnected) {
      const hr = P.beside.getBoundingClientRect().right;
      if (vw - hr - 20 >= w) { left = hr + 12; top = Math.max(min, Math.min(r.top - 4, vh - h - 8)); }
    }
    // never off the bottom of the window when it fits
    if (h <= vh - min - 8) top = Math.min(top, vh - h - 8);
    el.style.left = `${left + window.scrollX}px`;
    el.style.top = `${top + window.scrollY}px`;
  }
  // ---- Moving it ----
  // The title bar is a drag handle (pointer events, so mouse, pen and touch)
  // and takes the arrow keys. A moved panel is fixed to the viewport where it
  // was put, whatever is redrawn, saved or scrolled, and stays there when it
  // is opened on another item; closing it puts it back by its anchor next
  // time. The handle always stays in view; across, the panel stays wholly in
  // view when it fits (at phone width it can only be moved up and down).
  function moveTo(x, y) {
    if (!P.moved) { const r = root.current.getBoundingClientRect(); P.moved = { x: r.left, y: r.top }; }
    const ox = P.moved.x;
    const oy = P.moved.y;
    P.moved.x = x == null ? ox : x;
    P.moved.y = y == null ? oy : y;
    keepMoved();
    // a preview opened from inside the panel moves with it (it already sits above it)
    const dx = P.moved.x - ox;
    const dy = P.moved.y - oy;
    const pop = document.querySelector('[data-preview]');
    if (pop && !pop.hidden && shared.lastTrigger && root.current.contains(shared.lastTrigger) && (dx || dy)) {
      pop.style.left = `${(parseFloat(pop.style.left) || 0) + dx}px`;
      pop.style.top = `${(parseFloat(pop.style.top) || 0) + dy}px`;
    }
  }
  function moveBy(dx, dy) {
    const r = P.moved || root.current.getBoundingClientRect();
    moveTo((P.moved ? r.x : r.left) + dx, (P.moved ? r.y : r.top) + dy);
  }
  const drag = useRef(null);
  const onHeadDown = (e) => {
    // the close button is a control, not part of the handle
    if (e.target.closest('button') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); // no text selection while dragging
    head.current.focus({ preventScroll: true });
    if (!P.moved) moveBy(0, 0);
    drag.current = { id: e.pointerId, dx: e.clientX - P.moved.x, dy: e.clientY - P.moved.y };
    try { head.current.setPointerCapture(e.pointerId); } catch {}
    root.current.classList.add('ia-dragging');
  };
  const onHeadMove = (e) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    moveTo(e.clientX - d.dx, e.clientY - d.dy);
  };
  const onHeadEnd = (e) => {
    if (!drag.current || e.pointerId !== drag.current.id) return;
    drag.current = null;
    root.current.classList.remove('ia-dragging');
  };
  const onHeadKey = (e) => {
    const step = e.shiftKey ? 80 : 16;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d || e.target !== head.current || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    moveBy(d[0], d[1]);
  };

  // On a phone the on-screen keyboard covers the bottom of the screen
  function keepInView() {
    if (!viewRef.current.open || viewRef.current.mode === 'view') return;
    const form = root.current.querySelector('.ia-form');
    const vv = window.visualViewport;
    const r = form.getBoundingClientRect();
    const top = vv ? vv.offsetTop : 0;
    const bottom = top + (vv ? vv.height : window.innerHeight);
    // a moved panel doesn't scroll with the page: it moves up itself, as far as its handle allows
    if (P.moved) { if (r.bottom > bottom - 8) moveBy(0, -(r.bottom - bottom + 8)); return; }
    if (r.bottom > bottom - 8) window.scrollBy(0, r.bottom - bottom + 8);
    else if (r.top < top + 8) window.scrollBy(0, r.top - top - 8);
  }

  // ---- Opening and closing ----
  function open(target, mode, opener, fromPop, readOnly = false) {
    P.opener = opener;
    P.trigger = fromPop ? shared.lastTrigger : null;
    P.context = [];
    const pop = document.querySelector('[data-preview]');
    if (fromPop && pop) {
      // what the preview showed, so the reader keeps its context
      const r0 = pop.getBoundingClientRect();
      P.anchor = pageRect({ left: r0.left, right: r0.right, top: r0.top, bottom: r0.top, width: r0.width });
      P.beside = null;
      for (const n of pop.childNodes) {
        const c = n.cloneNode(true);
        if (c.querySelectorAll) for (const x of c.querySelectorAll(`.ia-acts, .rv, ${HOSTS}, [data-rv-host]`)) x.remove();
        P.context.push(c);
      }
    } else {
      P.anchor = pageRect(opener.getBoundingClientRect());
      P.beside = (opener.closest && opener.closest('[data-accepts][data-target^="note:"], [data-accepts][data-target^="finding:"], [data-accepts][data-target^="on:"]')) || null;
    }
    if (viewRef.current.target !== target) P.freshShown = new Set();
    const hint = P.hintNext || '';
    P.hintNext = null;
    P.focusNext = true;
    flushSync(() => {
      setText(textFor(target, mode, textRef.current));
      setView((v) => ({ open: true, target, mode, hint, status: '', done: '', retry: false, readOnly, context: P.context.length > 0, seq: v.seq + 1 }));
    });
  }
  function close(refocus) {
    if (!viewRef.current.open) return;
    P.drawn = null;
    // next time it opens by its anchor again
    P.moved = null;
    root.current.style.position = '';
    root.current.classList.remove('ia-dragging');
    flushSync(() => { setView((v) => ({ ...v, open: false })); setCue(false); });
    if (!refocus) return;
    const o = P.opener;
    const back = o && o.isConnected && o.offsetParent !== null && !o.closest('[data-preview]') ? o : P.trigger;
    if (back && back.isConnected && back.focus) back.focus({ preventScroll: true });
  }

  // ---- Sending ----
  function submit() {
    const { target: id, mode } = viewRef.current;
    const v = textRef.current;
    const status = (s, more = {}) => flushSync(() => setView((x) => ({ ...x, status: s, ...more })));
    if (review.offline()) { status(review.whyOffline()); return; }
    const key = `${id}|${mode}|${v}`;
    if (P.sending[key]) return; // a second press doesn't send it twice
    const failed = (what, err) => {
      delete P.sending[key];
      // the text stays in the box; the button becomes Retry
      if (viewRef.current.target === id) status(`${what}${err.message}. What you typed is kept.`, { retry: true });
    };
    const done = (msg) => {
      delete P.sending[key];
      const typed = P.drafts[`${id}|${mode}`];
      const here = viewRef.current.open && viewRef.current.target === id;
      if (here) P.submitted = mode === 'comment' ? 'comment' : 'ask';
      if (typed != null && typed !== v) {
        // typed on while it was on its way: that stays in the box, unsaved
        if (here) status(`${msg}. What you typed since is not.`);
      } else {
        delete P.drafts[`${id}|${mode}`];
        review.draft.clear(`ia:${id}|${mode}`);
        if (here) setMode('view', true, { done: msg });
      }
    };
    if (mode === 'comment') {
      status('Saving…');
      P.sending[key] = true;
      review.saveComment(id, v).then((saved) => done(saved.comment ? 'Comment saved' : 'Comment removed'), (err) => failed('Not saved: ', err));
      return;
    }
    if (!v.trim()) { status('Write a question first'); return; }
    status('Sending…');
    P.sending[key] = true;
    review.ask(id, v).then((q) => {
      if (q) P.asked = q.id;
      done('Question sent');
    }, (err) => failed('Not sent: ', err));
  }

  // ---- Proposed answers ----
  // The box under a reply holds Use this / Replace, Edit first and Dismiss.
  // Edit first records nothing: it puts the proposal into the reviewer's own
  // input for the target.
  function editFirst(qid) {
    const x = review.findQuestion(qid);
    const pv = x && x.proposalView;
    if (!pv) return;
    const t = pv.target;
    const target = t.note != null ? `note:${t.note}` : t.finding != null ? `finding:${t.finding}` : t.at != null ? `at:${t.at}` : `on:${t.on}`;
    const f = pv.fields || {};
    if (f.answer) {
      // an unresolved note's answer: its own box under the note, filled in and left unsaved
      const answerBox = [...document.querySelectorAll('[data-accepts][data-target^="note:"] [data-rv-answer]')].find((b) => b.closest('[data-accepts]').getAttribute('data-target') === `note:${t.note}` && !b.closest('template, [data-preview], [data-copy], .ia-panel'));
      if (!answerBox) { review.setPropStatus(qid, "That note's answer box isn't on this page."); return; }
      close(false);
      // as typed, so the box marks it unsaved and keeps it as a draft
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(answerBox), 'value').set;
      setter.call(answerBox, f.answer);
      answerBox.dispatchEvent(new Event('input', { bubbles: true }));
      window.reviewPage.jumpTo(answerBox); // opens any fold around it; Back returns from here
      answerBox.focus({ preventScroll: true });
      return;
    }
    // a verdict, a comment, or both: the comment box in this panel, on the target
    if (f.comment) {
      P.drafts[`${target}|comment`] = f.comment;
      review.draft.set(`ia:${target}|comment`, f.comment);
    }
    P.hintNext = f.verdict
      ? `Proposed verdict: ${f.verdict === 'accept' ? 'Accept' : 'Overrule'}. Nothing is recorded yet: choose it with Accept or Overrule under the note${f.comment ? ', and save the comment here.' : '.'}`
      : 'The proposed comment, not saved yet.';
    if (viewRef.current.open && viewRef.current.target === target) setMode('comment', true);
    else if (!review.open(target, 'comment')) {
      P.hintNext = null;
      review.setPropStatus(qid, "What it is on isn't on this page.");
    }
  }
  const onThreadClick = (e) => {
    const b = e.target.closest && e.target.closest('[data-prop]');
    if (!b || b.disabled) return;
    const action = b.getAttribute('data-prop');
    if (action === 'edit') editFirst(b.getAttribute('data-q'));
    else review.proposal(b.getAttribute('data-q'), action, b.getAttribute('data-fp')).then((entry) => { if (entry) review.adopt(entry); });
  };

  api.current = {
    open,
    close,
    isOpen: () => viewRef.current.open,
    mode: () => viewRef.current.mode,
    contains: (n) => Boolean(root.current && root.current.contains(n)),
    moveBy,
    focusClose: () => closeBtn.current.focus({ preventScroll: true }),
    place: () => { if (viewRef.current.open) place(); },
    keepMoved: () => { if (viewRef.current.open && P.moved) keepMoved(); },
    keepInView,
  };

  // the context the preview showed, copied in when it opens
  useLayoutEffect(() => {
    const c = ctx.current;
    c.textContent = '';
    for (const n of P.context) c.appendChild(n);
  }, [view.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  // After each draw of the thread: the reader's place in it, the panel within the window, and what has been read.
  const qs = view.open ? review.questions(view.target) : [];
  const a = (view.open && review.answer(view.target)) || {};
  const outcomeFresh = view.open && (review.outcomeNew(view.target) || P.freshShown.has(`o:${view.target}`));
  useLayoutEffect(() => {
    if (!view.open) return;
    const box2 = th.current;
    const id = view.target;
    const again = P.drawn === id;
    const replies = {};
    let newReply = null;
    for (const x of qs) {
      replies[x.id] = x.replyHtml ? x.replied || 'yes' : '';
      if (again && replies[x.id] && P.replies[x.id] !== replies[x.id]) newReply = x.id;
    }
    const submitted = P.submitted;
    P.submitted = null;
    // the reader's place in the thread: kept, unless the plan says to show an entry
    const plan = again ? scrollPlan({ submitted, atBottom: P.atEndBefore, newReply: Boolean(newReply), replyToAsked: Boolean(newReply) && P.asked === newReply }) : 'keep';
    const entries = box2.querySelectorAll('.th-qa');
    if (!again) box2.scrollTop = 0;
    if (plan === 'start') reveal(box2, entries[0], true);
    else if (plan === 'end') reveal(box2, (newReply && P.asked === newReply && box2.querySelector(`.th-qa[data-qid="${CSS.escape(newReply)}"]`)) || entries[entries.length - 1], true);
    if (!again) setCue(false);
    else if (plan === 'cue') setCue(true);
    else if (plan !== 'keep' || atEnd(box2)) setCue(false);
    if (newReply && P.asked === newReply) P.asked = null;
    P.drawn = id;
    P.replies = replies;
    // the box grew or shrank: the panel keeps within the window
    place();
    if (P.focusNext) {
      P.focusNext = false;
      if (view.mode === 'view') {
        const ask = root.current.querySelector('.ia-p-acts [data-mode="ask"]');
        if (ask && !view.readOnly) ask.focus({ preventScroll: true });
      } else {
        box.current.focus({ preventScroll: true });
        box.current.setSelectionRange(box.current.value.length, box.current.value.length);
      }
    }
    review.markSeen(qs, id);
  }, [view, review.version()]); // eslint-disable-line react-hooks/exhaustive-deps

  // a reply is shown as new for as long as the panel shows it, though it is marked read when shown
  const fresh = (x) => {
    if (review.isNew(x)) P.freshShown.add(x.id);
    return P.freshShown.has(x.id);
  };
  if (view.open && review.outcomeNew(view.target)) P.freshShown.add(`o:${view.target}`);
  const questions = qs.map((x) => {
    const ps = review.propStatus(x.id);
    return { q: x, fresh: fresh(x), waiting: waitingText(x, words), propStatus: ps && ps.text, propRetry: ps && ps.retry };
  });
  const comment = view.mode !== 'comment' ? a.comment : '';
  const hasThread = Boolean(comment || a.outcomeHtml || questions.length);
  const label = view.target ? review.label(view.target) : '';
  const ariaLabel = view.open ? `${view.mode === 'ask' ? 'Ask about ' : view.mode === 'comment' ? 'Comment on ' : 'What you said on '}${label}` : undefined;

  return (
    <div
      className="ia-panel"
      role="dialog"
      hidden={!view.open}
      aria-label={ariaLabel}
      ref={root}
      onKeyDown={(e) => {
        // Tab stays inside the panel; Escape leaves it
        if (e.key !== 'Tab') return;
        const f = [...root.current.querySelectorAll('button, textarea, a[href], .ia-p-head')].filter((x) => !x.closest('[hidden]') && x.offsetParent !== null);
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }}
    >
      <div
        className="ia-p-head"
        tabIndex={0}
        title="Drag to move, or use the arrow keys"
        aria-roledescription="drag handle"
        aria-label="Move this panel: drag it, or use the arrow keys (Shift for bigger steps)"
        ref={head}
        onPointerDown={onHeadDown}
        onPointerMove={onHeadMove}
        onPointerUp={onHeadEnd}
        onPointerCancel={onHeadEnd}
        onLostPointerCapture={onHeadEnd}
        onKeyDown={onHeadKey}
      >
        <span className="ia-grip" aria-hidden="true">⠿</span>
        <p className="ia-p-title">{label}</p>
        <button type="button" className="ia-close" aria-label="Close" ref={closeBtn} onClick={() => close(true)}>×</button>
      </div>
      <div className="ia-context" hidden={!view.context} ref={ctx} />
      <div className="ia-thread" ref={th} onClick={onThreadClick} onScroll={() => { if (cue && atEnd(th.current)) setCue(false); }}>
        {hasThread ? (
          <ThreadView comment={comment} outcomeHtml={a.outcomeHtml} resolved={a.resolved} outcomeFresh={outcomeFresh} questions={questions} propsOff={off} words={words} />
        ) : view.mode === 'view' ? <p className="ia-empty">Nothing said here yet.</p> : null}
      </div>
      <button
        type="button"
        className="ia-cue"
        hidden={!cue}
        onClick={() => {
          const all = th.current.querySelectorAll('.th-qa');
          reveal(th.current, all[all.length - 1], true);
          setCue(false);
        }}
      >
        New reply below ↓
      </button>
      <div className="ia-form" hidden={view.mode === 'view'}>
        <p className="ia-hint" role="note" hidden={!view.hint}>{view.hint}</p>
        <label className="ia-label" htmlFor={boxId}>{view.mode === 'comment' ? 'Your comment' : `Ask the ${words.agent}`}</label>
        <textarea
          className="ia-text"
          rows={4}
          id={boxId}
          ref={box}
          value={text}
          onChange={(e) => {
            const v = viewRef.current;
            setText(e.target.value);
            P.drafts[`${v.target}|${v.mode}`] = e.target.value;
            review.draft.set(`ia:${v.target}|${v.mode}`, e.target.value); // survives a reload
          }}
          onKeyDown={(e) => { if (isSendKey(e)) { e.preventDefault(); submit(); } }}
          onFocus={() => setTimeout(keepInView, 350)}
        />
        <div className="ia-row-btns">
          <button type="button" className="ia-btn ia-submit" disabled={off ? true : undefined} title={off || undefined} onClick={submit}>
            {view.retry ? 'Retry' : view.mode === 'comment' ? 'Save comment' : 'Send question'}
          </button>
          <button type="button" className="ia-btn ia-cancel" onClick={() => close(true)}>Close</button>
          <span className="ia-status" aria-live="polite">{view.status}</span>
          <span className="ia-key">{keyHint(false, view.mode === 'ask' ? 'send' : 'save')}</span>
        </div>
      </div>
      <div className="ia-p-acts" hidden={view.mode !== 'view' || view.readOnly}>
        <button type="button" className="ia-btn" data-mode="ask" onClick={() => setMode('ask', true)}>Ask a question</button>
        <button type="button" className="ia-btn" data-mode="comment" onClick={() => setMode('comment', true)}>{a.comment ? 'Edit comment' : 'Add a comment'}</button>
        <span className="ia-status ia-done" aria-live="polite">{view.done}</span>
      </div>
    </div>
  );
}

// ---- The actions on the page ----

export function ItemActions({ live, review }) {
  useReview(review);
  const [acts, setActs] = useState([]); // [{ host, target, how, key }]
  const [outs, setOuts] = useState([]); // [{ host, target, key }]
  const [panelHost] = useState(() => makeHost('div', 'data-ia-panel'));
  const panel = useRef(null);
  const shared = useRef({ lastTrigger: null }).current;
  const hosts = useRef({ heads: new Map(), asides: new Map(), live: new WeakSet(), keys: new WeakMap(), items: new WeakMap(), n: 0 }).current;
  const restored = useRef(false);

  const keyOf = (host) => {
    if (!hosts.keys.has(host)) hosts.keys.set(host, `ia${(hosts.n += 1)}`);
    return hosts.keys.get(host);
  };

  // Everything that gets actions, and the outcomes under notes and findings, now.
  function scan() {
    const pop = document.querySelector('[data-preview]');
    const popOn = Boolean(pop && !pop.hidden);
    // copies of a host, made with a card body or a preview, are dead markup
    for (const h of document.querySelectorAll(HOSTS)) if (!hosts.live.has(h)) h.remove();
    const nextActs = [];
    const nextOuts = [];
    const usedHeads = new Set();
    const usedAsides = new Set();
    for (const n of document.querySelectorAll('[data-accepts]')) {
      if (n.closest(DEAD)) continue;
      const inPop = Boolean(n.closest('[data-preview]'));
      if (inPop && !popOn) continue;
      const target = n.getAttribute('data-target') || '';
      const head = n.hasAttribute('data-target-head') ? n : n.querySelector(':scope > [data-target-head]');
      if (head && review.known(target, inPop) && !usedHeads.has(head)) {
        let host = hosts.heads.get(head);
        if (!host || host.parentNode !== head || host.dataset.for !== target) {
          if (host) host.remove();
          host = makeHost('span', 'data-ia-host');
          host.dataset.for = target;
          hosts.live.add(host);
          hosts.heads.set(head, host);
        }
        if (host.parentNode !== head) head.insertBefore(host, head.firstChild);
        usedHeads.add(head);
        n.classList.add('ia-item');
        hosts.items.set(n, host);
        nextActs.push({ host, target, how: head.getAttribute('data-target-head') || 'head', key: keyOf(host) });
      }
      // under a note's or finding's controls, the outcome written for it
      const a = !inPop && /^(note|finding):/.test(target) ? review.answer(target) : null;
      if (a && a.outcomeHtml) {
        let host = hosts.asides.get(n);
        if (!host) {
          host = makeHost('div', 'data-ia-outcome');
          hosts.live.add(host);
          hosts.asides.set(n, host);
        }
        const controls = n.querySelector(':scope > .rv-note, :scope > .rv-finding');
        if (host.parentNode !== n || (controls && host.previousSibling !== controls)) n.insertBefore(host, controls ? controls.nextSibling : null);
        usedAsides.add(n);
        nextOuts.push({ host, target, key: keyOf(host) });
      }
    }
    for (const [head, host] of hosts.heads) if (!usedHeads.has(head)) { host.remove(); hosts.heads.delete(head); }
    for (const [n, host] of hosts.asides) if (!usedAsides.has(n)) { host.remove(); hosts.asides.delete(n); }
    setActs((old) => (same(old, nextActs) ? old : nextActs));
    setOuts((old) => (same(old, nextOuts) ? old : nextOuts));
    return nextActs.length;
  }
  const scanRef = useRef(scan);
  scanRef.current = scan;

  // a new state, saved answers and read marks: what is on the page and what it says
  useLayoutEffect(() => { if (review.state()) scan(); }, [review.version()]); // eslint-disable-line react-hooks/exhaustive-deps

  // the actions just added moved what is below them: put the reader back
  useLayoutEffect(() => {
    if (restored.current || !acts.length) return;
    restored.current = true;
    if (window.reviewPage && window.reviewPage.restoreScroll) window.reviewPage.restoreScroll();
  }, [acts]);

  // Opening an item's thread, for the progress widget, the note controls and Edit first.
  useEffect(() => {
    review.provideOpen((target, mode, opener) => {
      if (!review.state()) return false;
      const found = [...document.querySelectorAll('.ia-acts[data-target]')].find((x) => x.getAttribute('data-target') === target && hosts.live.has(x.parentNode) && !x.closest('template, [data-preview], [data-copy], .ia-panel, [hidden]'));
      if (!found && opener && !review.hasName(target) && review.questions(target).length) {
        panel.current.open(target, 'view', opener, false, true);
        panel.current.moveBy(0, 0); // held in the window like the pill it opened by, not left behind on scroll
        panel.current.focusClose();
        return true;
      }
      if (!found) return false;
      window.reviewPage.jumpTo(found);
      const btn = [...found.querySelectorAll('button')].find((b) => !b.hidden && b.offsetParent !== null) || found;
      panel.current.open(target, mode || 'view', btn, false);
      return true;
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    document.body.appendChild(panelHost);
    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      return () => target.removeEventListener(type, fn, opts);
    };
    const popOf = () => document.querySelector('[data-preview]');

    // New content: lazily copied card bodies, previews, controls other parts add
    let soon = false;
    const watch = new MutationObserver((records) => {
      if (!review.state()) return;
      let popChanged = false;
      let other = false;
      const pop = popOf();
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (n.nodeType !== 1 || n.closest(OURS)) continue;
          if (pop && pop.contains(n)) popChanged = true;
          else other = true;
        }
      }
      if (popChanged && pop && !pop.hidden) {
        // the preview: actions on what it previews, and on each note in it
        flushSync(() => scanRef.current());
        // the actions made it taller after it was placed: keep it on screen
        const r = pop.getBoundingClientRect();
        const over = r.bottom - (window.innerHeight - 8);
        if (over > 0) pop.style.top = `${Math.max(window.scrollY + 8, parseFloat(pop.style.top || '0') - over)}px`;
      }
      if (other && !soon) {
        soon = true;
        requestAnimationFrame(() => { soon = false; scanRef.current(); });
      }
    });
    watch.observe(document.body, { childList: true, subtree: true });

    // ---- Hover and focus ----
    // Only the innermost item lights up, so a card inside a section shows the
    // card's actions, not the section's too.
    const itemOf = (n) => {
      const i = n && n.closest ? n.closest('.ia-item') : null;
      return i && !i.closest('[data-preview]') ? i : null;
    };
    const lit = {};
    const lightUp = (cls, item) => {
      const host = item && hosts.items.get(item);
      const next = host && host.isConnected ? host.querySelector(':scope > .ia-acts') : null;
      if (lit[cls] === next) return;
      if (lit[cls]) lit[cls].classList.remove(cls);
      if (next) next.classList.add(cls);
      lit[cls] = next;
    };
    // From a focused name, ArrowDown moves into its preview's actions.
    const trigger = (e) => {
      const t = e.target.closest && e.target.closest('[data-peek]');
      const pop = popOf();
      if (t && (!pop || !pop.contains(t))) shared.lastTrigger = t;
    };
    const offs = [
      on(document, 'pointerover', (e) => { if (e.pointerType === 'mouse') lightUp('ia-show', itemOf(e.target)); trigger(e); }),
      on(document.documentElement, 'pointerleave', () => lightUp('ia-show', null)),
      on(document, 'focusin', (e) => { lightUp('ia-showf', itemOf(e.target)); trigger(e); }),
      on(document, 'focusout', (e) => { if (!e.relatedTarget) lightUp('ia-showf', null); }),
      on(document, 'keydown', (e) => {
        const pop = popOf();
        if (e.key !== 'ArrowDown' || !pop || pop.hidden || e.altKey || e.ctrlKey || e.metaKey) return;
        const t = document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-peek]');
        if (!t || pop.contains(t)) return;
        const b = pop.querySelector('.ia-acts button:not([hidden])');
        if (!b) return;
        e.preventDefault();
        b.focus();
      }),
      // ---- Using them ----
      on(document, 'click', (e) => {
        const b = e.target.closest && e.target.closest('.ia-acts [data-ia]');
        if (!b) return;
        e.preventDefault();
        const what = b.getAttribute('data-ia');
        const pop = popOf();
        panel.current.open(b.closest('.ia-acts').getAttribute('data-target'), what === 'view' ? 'view' : what, b, Boolean(pop && pop.contains(b)));
      }),
      on(document, 'keydown', (e) => {
        if (e.key === 'Escape' && panel.current.isOpen()) { e.preventDefault(); panel.current.close(true); }
      }),
      // A click elsewhere closes it, but never while there's a box to type in
      on(document, 'pointerdown', (e) => {
        if (!panel.current.isOpen() || panel.current.contains(e.target) || panel.current.mode() !== 'view') return;
        if (e.target.closest && e.target.closest('.ia-acts')) return; // opening another
        panel.current.close(false);
      }, true),
      on(window, 'resize', () => panel.current.place()),
    ];
    // the thread box shrinks with the on-screen keyboard, so the form below it stays in view with it
    const vv = window.visualViewport;
    const vvHeight = () => document.documentElement.style.setProperty('--ia-vvh', `${viewport().h}px`);
    if (vv) {
      vvHeight();
      offs.push(
        on(vv, 'resize', () => { vvHeight(); panel.current.keepMoved(); setTimeout(() => panel.current.keepInView(), 50); }),
        on(vv, 'scroll', () => panel.current.keepMoved()),
      );
    }
    return () => {
      watch.disconnect();
      for (const off of offs) off();
      panelHost.remove();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {acts.map((x) => createPortal(<Acts review={review} target={x.target} how={x.how} />, x.host, x.key))}
      {outs.map((x) => createPortal(<OutcomeBlock review={review} id={x.target} />, x.host, x.key))}
      {createPortal(<Panel live={live} review={review} api={panel} shared={shared} />, panelHost)}
    </>
  );
}

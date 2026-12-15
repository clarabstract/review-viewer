// The review server's ask and comment actions, on every page it serves
// (never on a static copy or the error page).
//
// Every place an item is named gets the same two actions, "Ask" and
// "Comment": in the head (data-target-head) of each element the page marks
// with data-target and data-accepts, for every target the review has, and
// inside the preview popover (data-preview) while it shows. On a device that
// hovers they show while the item is hovered or holds focus (the space is
// kept, so nothing moves); on touch, one "more" button opens the panel that
// holds them. An item with a comment or questions shows a marker with a
// count, and "new" while a reply is unseen. Under a note's or finding's
// controls, the agent's outcome on it, which counts as read once it has been
// on screen.
//
// Both actions open one floating panel (a separate element from the shared
// preview popover, so the preview's own hover and focus rules can't close it
// while typing). It closes on Escape, its close button, or after a submit
// shows the result and the reader clicks elsewhere. It can be moved by its
// title bar. Comments are saved as whole answer entries, keeping their other
// fields; questions are sent as they are. What is typed is kept in the tab
// (session-draft.mjs) until it is saved.
//
// Each set of actions is drawn into a host of its own put first in the
// target's head. The page copies content into place (lazily filled card
// bodies) and into previews: a copy of a host is dead markup, which is
// replaced. The hosts are found again through the DOM: each one we made, and
// each head and item it belongs to, carries a property of ours.

import { startTransition, useActionState, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { isSendKey, keyHint } from '../live/keys.mjs';
import { useLive } from '../live/live-context.mjs';
import { errorText } from './error-text.mjs';
import { newMarks, targetOf } from './review-index.mjs';
import { useActOnProposal, useAsk, useSaveAnswer, useSendKeys } from './review-saves.mjs';
import { useReviewShared } from './ReviewShared.jsx';
import { drafts, useSessionDraft } from './session-draft.mjs';
import { revealTop, scrollPlan } from './thread-plan.mjs';
import { ThreadView } from './ThreadView.jsx';
import { whyNot } from './words.mjs';
import { Icon } from '../doc/icons.jsx';

// what the page copies (data-copy, templates) and the panel's own context get no actions
const DEAD = 'template, [data-copy], .ia-panel';
const OURS = '[data-rv-mount], [data-rv-root], .ia-panel';
const HOSTS = '[data-ia-host], [data-ia-outcome]';
// on the DOM nodes: a host we made (its portal key), a head's or item's host, an item's outcome host
const KEY = Symbol('ia-key');
const HOST = Symbol('ia-host');
const ASIDE = Symbol('ia-aside');
let made = 0;

function makeHost(tag, attr) {
  const n = document.createElement(tag);
  n.setAttribute('data-rv-mount', '');
  n.setAttribute(attr, '');
  n[KEY] = `ia${(made += 1)}`;
  return n;
}
const same = (a, b) => a.length === b.length && a.every((x, i) => x.host === b[i].host && x.target === b[i].target && x.how === b[i].how);

function counts(index, id) {
  const a = index.answer(id) || {};
  const qs = index.questions(id);
  return {
    comment: a.comment ? 1 : 0,
    // an outcome shows under the comment; on its own (an overruled choice) it counts by itself
    outcome: a.outcomeHtml && !a.comment ? 1 : 0,
    hasOutcome: Boolean(a.outcomeHtml),
    questions: qs.length,
    waiting: qs.filter((q) => q.status !== 'answered').length,
    fresh: qs.filter(index.isNew).length + (index.outcomeNew(id) ? 1 : 0),
  };
}


function Acts({ index, target, how }) {
  const name = index.label(target);
  const c = counts(index, target);
  const total = c.comment + c.outcome + c.questions;
  const parts = [];
  if (c.comment) parts.push('your comment');
  if (c.hasOutcome) parts.push('the outcome');
  if (c.questions) parts.push(`${c.questions} question${c.questions === 1 ? '' : 's'}${c.waiting ? ` (${c.waiting} waiting)` : ''}`);
  if (c.fresh) parts.push(`${c.fresh} new`);
  // one speech bubble, always there, with how much is said on the item: it
  // opens the panel, which shows the thread and offers a question or a comment
  return (
    <span className={`ia-acts ${how === 'row' ? 'ia-row' : how === 'flex' ? 'ia-flex' : 'ia-head'}`} data-target={target}>
      <button
        type="button"
        className={`ia-bubble ia-mark${total ? ' ia-has' : ''}${c.fresh ? ' ia-new' : ''}`}
        data-ia="view"
        aria-haspopup="dialog"
        aria-label={total ? `Show ${parts.join(', ')} on ${name}` : `Ask or comment on ${name}`}
        title={total ? undefined : 'Ask or comment'}
      >
        <Icon name="comment" size={15} />
        {total ? <span className="ia-count">{String(total)}</span> : null}
        {c.fresh ? <span className="ia-new-tag">new</span> : null}
      </button>
      {/* the panel's two choices, straight to their box: kept for what opens one directly (a note's overrule, a preview) */}
      <button type="button" className="ia-act" data-ia="ask" hidden aria-label={`Ask about ${name}`}>Ask</button>
      <button type="button" className="ia-act" data-ia="comment" hidden aria-label={`Comment on ${name}`}>Comment</button>
    </span>
  );
}

// The outcome alone, as under a note's verdict or answer. Shown in place, so
// reading it here counts: read once it has been on screen (at once without
// IntersectionObserver); the panel marks its own.
function OutcomeBlock({ id }) {
  const { index, markSeen } = useReviewShared();
  const a = index.answer(id) || {};
  const ref = useRef(null);
  const key = `${a.outcomeHtml}|${a.resolved || ''}`;
  const read = useEffectEvent(() => { markSeen(newMarks(index, [], id)); });
  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') {
      read();
      return undefined;
    }
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((x) => x.isIntersecting)) return;
      watch.disconnect();
      read();
    });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [key]);
  return (
    <div className="ia-outcome" ref={ref}>
      <ThreadView outcomeHtml={a.outcomeHtml} resolved={a.resolved} outcomeFresh={false} />
    </div>
  );
}

// ---- The panel ----

// A waiting question: who is answering it, as the review says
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

// The thread of one target. A reply (or outcome) is shown as new for as long
// as the panel shows it, though it is marked read as soon as it is shown:
// the ones unread when the panel opened on the target, and any that come
// while it is open, each as it was then (a later reply is new again). "Mark
// all as read" ends it (`readAll`: ReviewShared.jsx). Its parent draws it
// again from scratch (a key) for another target.
function Thread({ index, target, open, mode, propStatus, off, readAll }) {
  const words = index.words;
  const qs = open ? index.questions(target) : [];
  const a = (open && index.answer(target)) || {};
  const stamps = {};
  for (const q of qs) stamps[q.id] = q.replied || 'yes';
  stamps[`o:${target}`] = a.resolved || 'yes';
  const marked = (id) => readAll.marks[id] === stamps[id];
  const unread = open ? qs.filter(index.isNew).map((q) => q.id).concat(index.outcomeNew(target) ? [`o:${target}`] : []).filter((id) => !marked(id)) : [];
  const [held, setHeld] = useState(() => ({ n: readAll.n, shown: new Map(unread.map((id) => [id, stamps[id]])) }));
  const shown = held.n === readAll.n ? held.shown : new Map();
  const more = unread.filter((id) => shown.get(id) !== stamps[id]);
  if (more.length || held.n !== readAll.n) setHeld({ n: readAll.n, shown: new Map([...shown, ...more.map((id) => [id, stamps[id]])]) });
  const fresh = (id) => (shown.get(id) === stamps[id] || more.includes(id)) && !marked(id);
  const questions = qs.map((x) => {
    const ps = propStatus[x.id];
    return { q: x, fresh: fresh(x.id), waiting: waitingText(x, words), propStatus: ps && ps.text, propRetry: ps && ps.retry };
  });
  const comment = mode !== 'comment' ? a.comment : '';
  const hasThread = Boolean(comment || a.outcomeHtml || questions.length);
  if (hasThread) return <ThreadView comment={comment} outcomeHtml={a.outcomeHtml} resolved={a.resolved} outcomeFresh={open && fresh(`o:${target}`)} questions={questions} propsOff={off} words={words} />;
  return mode === 'view' ? <p className="ia-empty">Nothing said here yet.</p> : null;
}

const CLOSED = { open: false, target: null, mode: 'view', hint: '', done: '', readOnly: false, context: [], anchor: null, beside: null, opener: null, trigger: null, seq: 0, turn: 0 };
const NEXT = { focus: false, submitted: null, for: null };
const SENT = { turn: -1, status: '', retry: false };

function Panel() {
  const shared = useReviewShared();
  const { index } = shared;
  const words = index.words;
  const off = whyNot(useLive().connection);
  const saveAnswer = useSaveAnswer(index.answers);
  const ask = useAsk();
  const sendKeys = useSendKeys(); // a question sent again after "Not sent" goes with its first key
  const act = useActOnProposal();
  // what it shows: which target, which box, where it opened, and what the next draw does (focus, submitted)
  const [view, setView] = useState(CLOSED);
  const [mine, setNext] = useState(NEXT); // what the next draw of the thread does: focus the box or button, show what was submitted
  const [moved, setMoved] = useState(null); // { x, y } in the window, once moved by its title bar
  const [drag, setDrag] = useState(null); // { id, dx, dy } while the title bar is dragged
  const [cue, setCue] = useState(false);
  const [note, setNote] = useState(''); // said at once beside the button (offline, nothing to send)
  const [sendingKey, setSendingKey] = useState(null); // target|mode|text on its way: a second press doesn't send it again
  const [propStatus, setPropStatus] = useState({}); // question id -> { text, retry } after a failed or refused click
  const [trigger, setTrigger] = useState(null); // the last name a preview opened from ([data-peek])
  const [asked, setAsked] = useState(null); // the question sent from here, until its reply is shown
  const [drawn, setDrawn] = useState(null); // { target, replies, sig }: the thread as last drawn
  const [atEndBefore, setAtEndBefore] = useState(true); // the reader was at the end of the thread
  const root = useRef(null);
  const head = useRef(null);
  const th = useRef(null);
  const box = useRef(null);
  const ctx = useRef(null);
  const closeBtn = useRef(null);
  const [boxId] = useState(() => `ia-text-${Math.random().toString(36).slice(2)}`);

  // what was typed and not sent, kept in the tab; else, for a comment, the one saved
  const [draft, setDraft] = useSessionDraft(view.open && view.mode !== 'view' ? `ia:${view.target}|${view.mode}` : null);
  const a = (view.open && index.answer(view.target)) || {};
  const text = view.mode === 'comment' ? (draft != null ? draft : a.comment || '') : draft || '';
  // a verdict Edit first brought with a proposal: saved with the comment unless the reviewer unticks it
  const [carry, setCarry] = useState(null); // { target, verdict, on }
  const carried = carry && view.open && view.mode === 'comment' && carry.target === view.target ? carry : null;

  // ---- Sending (Ask and Comment) ----
  const [sent, dispatchSend] = useActionState(async (_prev, s) => {
    let msg;
    try {
      if (s.mode === 'comment') {
        const saved = await saveAnswer(s.id, s.verdict ? { comment: s.text.trim(), verdict: s.verdict } : { comment: s.text.trim() });
        msg = saved && saved.comment ? 'Comment saved' : 'Comment removed';
        if (s.verdict) {
          msg = `${msg}, with the verdict ${s.verdict === 'accept' ? 'Accept' : 'Overrule'}`;
          setCarry((c) => (c && c.target === s.id ? null : c));
        }
      } else {
        const q = await ask(s.id, s.text, s.key);
        sendKeys.done(`${s.id}|${s.text}`);
        if (q) setAsked(q.id);
        msg = 'Question sent';
      }
    } catch (err) {
      setSendingKey(null);
      // the text stays in the box; the button becomes Retry
      return { turn: s.turn, status: `${s.mode === 'comment' ? 'Not saved: ' : 'Not sent: '}${errorText(err)}. What you typed is kept.`, retry: true };
    }
    setSendingKey(null);
    const key = `ia:${s.id}|${s.mode}`;
    const kept = drafts.get(key);
    // typed on while it was on its way: that stays in the box, unsaved
    const since = Boolean(kept) && kept !== s.text;
    if (!since) drafts.clear(key);
    // shown in this panel, if it is still on the target: back to the thread, and the entry sent in view
    setNext({ focus: !since, submitted: s.mode === 'comment' ? 'comment' : 'ask', for: s.id });
    if (!since) setView((v) => (v.open && v.target === s.id ? { ...v, mode: 'view', hint: '', done: msg, turn: v.turn + 1 } : v));
    return since ? { turn: s.turn, status: `${msg}. What you typed since is not.`, retry: false } : SENT;
  }, SENT);

  function submit() {
    const { target: id, mode, turn } = view;
    if (off) { flushSync(() => setNote(off)); return; }
    if (mode === 'ask' && !text.trim()) { flushSync(() => setNote('Write a question first')); return; }
    const key = `${id}|${mode}|${text}`;
    if (sendingKey === key) return; // a second press doesn't send it twice
    flushSync(() => {
      setNote('');
      setSendingKey(key);
    });
    const sendKey = mode === 'ask' ? sendKeys.keyFor(`${id}|${text}`) : null;
    const verdict = mode === 'comment' && carried && carried.on ? carried.verdict : null;
    startTransition(() => dispatchSend({ id, mode, text, turn, key: sendKey, verdict }));
  }

  function setMode(mode, focus, hint = '') {
    setNote('');
    flushSync(() => {
      if (focus) setNext((n) => ({ ...n, focus: true, for: null }));
      setView((v) => ({ ...v, mode, hint, done: mode !== 'view' ? '' : v.done, turn: v.turn + 1 }));
    });
  }

  // ---- Where it sits ----
  // A moved panel is fixed in the window; its handle always stays in view and,
  // across, the whole panel when it fits.
  function clampMoved(m) {
    const el = root.current;
    const vp = viewport();
    const w = el.offsetWidth;
    // how far down the panel the handle ends (its border and margins included)
    const h = Math.ceil(head.current.getBoundingClientRect().bottom - el.getBoundingClientRect().top) || 44;
    const minX = vp.left + 8;
    const maxX = Math.max(minX, vp.left + vp.w - Math.min(w, vp.w - 16) - 8);
    return { x: Math.max(minX, Math.min(m.x, maxX)), y: Math.max(vp.top, Math.min(m.y, vp.top + vp.h - h)) };
  }
  function place() {
    const el = root.current;
    if (!el || !view.open || !view.anchor) return;
    if (moved) {
      const m = clampMoved(moved);
      el.style.position = 'fixed';
      el.style.left = `${m.x}px`;
      el.style.top = `${m.y}px`;
      if (m.x !== moved.x || m.y !== moved.y) setMoved(m);
      return;
    }
    el.style.position = '';
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const w = Math.min(448, vw - 16);
    el.style.width = `${w}px`;
    // the anchor is kept in page coordinates, so a later redraw doesn't jump
    const sx = window.scrollX;
    const sy = window.scrollY;
    const an = view.anchor;
    const r = { left: an.left - sx, right: an.right - sx, top: an.top - sy, bottom: an.bottom - sy, width: an.width };
    const h = el.offsetHeight;
    let left = Math.max(8, Math.min(r.right - w, vw - w - 8));
    if (r.width > w) left = Math.max(8, Math.min(r.left, vw - w - 8));
    const below = vh - r.bottom - 8;
    // never under the bars pinned at the top (lost connection, revising, updated)
    const min = 8 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--conn-h')) || 0);
    let top = below >= h || below >= r.top - min ? r.bottom + 6 : Math.max(min, r.top - h - 6);
    // beside the item, where the window has room for it there, so the item stays readable
    if (view.beside && view.beside.isConnected) {
      const hr = view.beside.getBoundingClientRect().right;
      if (vw - hr - 20 >= w) { left = hr + 12; top = Math.max(min, Math.min(r.top - 4, vh - h - 8)); }
    }
    // never off the bottom of the window when it fits
    if (h <= vh - min - 8) top = Math.min(top, vh - h - 8);
    el.style.left = `${left + window.scrollX}px`;
    el.style.top = `${top + window.scrollY}px`;
  }
  // every draw: the panel where it belongs (and within the window)
  useLayoutEffect(() => { place(); });

  // ---- Moving it ----
  // The title bar is a drag handle (pointer events, so mouse, pen and touch)
  // and takes the arrow keys. A moved panel is fixed to the viewport where it
  // was put, whatever is redrawn, saved or scrolled, and stays there when it
  // is opened on another item; closing it puts it back by its anchor next
  // time. Where it is now is read from the element itself.
  const fixedAt = () => {
    const el = root.current;
    if (el.style.position === 'fixed') return { x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 0 };
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top };
  };
  function moveTo(x, y) {
    const from = fixedAt();
    const next = clampMoved({ x: x == null ? from.x : x, y: y == null ? from.y : y });
    flushSync(() => setMoved(next));
    // a preview opened from inside the panel moves with it (it already sits above it)
    const dx = next.x - from.x;
    const dy = next.y - from.y;
    const pop = document.querySelector('[data-preview]');
    if (pop && !pop.hidden && trigger && root.current.contains(trigger) && (dx || dy)) {
      pop.style.left = `${(parseFloat(pop.style.left) || 0) + dx}px`;
      pop.style.top = `${(parseFloat(pop.style.top) || 0) + dy}px`;
    }
  }
  function moveBy(dx, dy) {
    const at = fixedAt();
    moveTo(at.x + dx, at.y + dy);
  }
  const onHeadDown = (e) => {
    // the close button is a control, not part of the handle
    if (e.target.closest('button') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); // no text selection while dragging
    head.current.focus({ preventScroll: true });
    const at = fixedAt();
    if (!moved) flushSync(() => setMoved(clampMoved(at)));
    const m = fixedAt();
    setDrag({ id: e.pointerId, dx: e.clientX - m.x, dy: e.clientY - m.y });
    try { head.current.setPointerCapture(e.pointerId); } catch {}
  };
  const onHeadMove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    moveTo(e.clientX - drag.dx, e.clientY - drag.dy);
  };
  const onHeadEnd = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    setDrag(null);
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
    const el = root.current;
    const form = el && el.querySelector('.ia-form');
    if (!el || el.hidden || !form || form.hidden) return;
    const vv = window.visualViewport;
    const r = form.getBoundingClientRect();
    const top = vv ? vv.offsetTop : 0;
    const bottom = top + (vv ? vv.height : window.innerHeight);
    // a moved panel doesn't scroll with the page: it moves up itself, as far as its handle allows
    if (el.style.position === 'fixed') { if (r.bottom > bottom - 8) moveBy(0, -(r.bottom - bottom + 8)); return; }
    if (r.bottom > bottom - 8) window.scrollBy(0, r.bottom - bottom + 8);
    else if (r.top < top + 8) window.scrollBy(0, r.top - top - 8);
  }

  // ---- Opening and closing ----
  // Uses nothing from this draw but the setters and the DOM, so the opener
  // given to the other controls once stays right.
  function openAt({ target, mode, opener, fromPop = false, from = null, readOnly = false, hint = '' }) {
    const pop = fromPop ? document.querySelector('[data-preview]') : null;
    let anchor;
    let beside = null;
    const context = [];
    if (pop) {
      // what the preview showed, so the reader keeps its context
      const r0 = pop.getBoundingClientRect();
      anchor = pageRect({ left: r0.left, right: r0.right, top: r0.top, bottom: r0.top, width: r0.width });
      for (const n of pop.childNodes) {
        const c = n.cloneNode(true);
        if (c.querySelectorAll) for (const x of c.querySelectorAll(`.ia-acts, .rv, ${HOSTS}, [data-rv-host]`)) x.remove();
        context.push(c);
      }
    } else {
      anchor = pageRect(opener.getBoundingClientRect());
      beside = (opener.closest && opener.closest('[data-accepts][data-target^="note:"], [data-accepts][data-target^="finding:"], [data-accepts][data-target^="on:"]')) || null;
    }
    flushSync(() => {
      setNote('');
      setNext({ focus: true, submitted: null, for: null });
      setView((v) => ({ open: true, target, mode, hint, done: '', readOnly, context, anchor, beside, opener, trigger: pop ? from : null, seq: v.seq + 1, turn: v.turn + 1 }));
    });
  }
  function close(refocus) {
    const el = root.current;
    if (el.hidden) return;
    // next time it opens by its anchor again, at the top of its thread
    el.style.position = '';
    const back = view.opener && view.opener.isConnected && view.opener.offsetParent !== null && !view.opener.closest('[data-preview]') ? view.opener : view.trigger;
    flushSync(() => {
      setMoved(null);
      setDrag(null);
      setDrawn(null);
      setCue(false);
      setView((v) => ({ ...v, open: false }));
    });
    if (refocus && back && back.isConnected && back.focus) back.focus({ preventScroll: true });
  }

  // Opening an item's thread, for the progress widget, the note controls and
  // Edit first: scrolls to the first place the item's actions sit (opening
  // any fold around it) and opens its thread; false when the item has no
  // actions on the page. A target no longer in the work has no place on the
  // page: with `from` (the widget's row), its thread opens there, to read only.
  function openThread(idx, target, mode, from, hint) {
    const found = [...document.querySelectorAll('.ia-acts[data-target]')].find((x) => x.getAttribute('data-target') === target && x.parentNode && x.parentNode[KEY] && !x.closest('template, [data-preview], [data-copy], .ia-panel, [hidden]'));
    if (!found && from && !idx.hasName(target) && idx.questions(target).length) {
      openAt({ target, mode: 'view', opener: from, readOnly: true });
      moveBy(0, 0); // held in the window like the pill it opened by, not left behind on scroll
      closeBtn.current.focus({ preventScroll: true });
      return true;
    }
    if (!found) return false;
    window.reviewPage.jumpTo(found);
    const btn = [...found.querySelectorAll('button')].find((b) => !b.hidden && b.offsetParent !== null) || found;
    openAt({ target, mode: mode || 'view', opener: btn, hint });
    return true;
  }
  useEffect(() => {
    shared.provideOpener({ open: openThread });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Proposed answers ----
  // The box under a reply holds Use this / Replace, Edit first and Dismiss.
  // Edit first records nothing: it puts the proposal into the reviewer's own
  // input for the target.
  const sayProp = (qid, s) => setPropStatus((p) => ({ ...p, [qid]: s }));
  function editFirst(qid) {
    const x = index.findQuestion(qid);
    const pv = x && x.proposalView;
    if (!pv) return;
    const target = pv.target;
    const t = targetOf(target);
    const f = pv.fields || {};
    if (f.answer) {
      // an unresolved note's answer: its own box under the note, filled in and left unsaved
      const answerBox = [...document.querySelectorAll('[data-accepts][data-target^="note:"] [data-rv-answer]')].find((b) => b.closest('[data-accepts]').getAttribute('data-target') === `note:${t.note}` && !b.closest('template, [data-preview], [data-copy], .ia-panel'));
      if (!answerBox) { sayProp(qid, { text: "That note's answer box isn't on this page." }); return; }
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
    const here = view.open && view.target === target;
    if (f.comment) {
      if (here && view.mode === 'comment') setDraft(f.comment);
      else drafts.set(`ia:${target}|comment`, f.comment);
    }
    // a proposed verdict comes along, ticked, and is saved with the comment
    setCarry(f.verdict ? { target, verdict: f.verdict, on: true } : null);
    const hint = f.verdict
      ? `Proposed verdict: ${f.verdict === 'accept' ? 'Accept' : 'Overrule'}. Nothing is recorded yet: Save comment records it with the comment.`
      : 'The proposed comment, not saved yet.';
    if (here) setMode('comment', true, hint);
    else if (!openThread(index, target, 'comment', null, hint)) sayProp(qid, { text: "What it is on isn't on this page." });
  }
  function proposal(qid, action, fp) {
    if (off) { sayProp(qid, { text: off }); return; }
    sayProp(qid, { text: action === 'use' ? 'Saving…' : 'Sending…' });
    act(qid, action, fp).then((r) => {
      setPropStatus(({ [qid]: _, ...rest }) => rest);
      // the server recorded an entry the reviewer chose but did not type: the note's answer box shows it now, over any text kept there
      if (action === 'use' && r && r.answer) {
        drafts.clear(`${r.answer.target}|answer`);
        shared.adopt(r.answer.target);
      }
    }, (err) => {
      // a refusal (out of date, changed since shown) is said as it is; a failed save can be retried
      const refused = err && err.errors && err.errors.some((x) => x.extensions && x.extensions.code === 'CONFLICT');
      sayProp(qid, refused ? { text: `Not recorded: ${errorText(err)}.` } : { text: `Not saved: ${errorText(err)}. Nothing was recorded; the proposal is kept.`, retry: action });
    });
  }
  const onThreadClick = (e) => {
    const b = e.target.closest && e.target.closest('[data-prop]');
    if (!b || b.disabled) return;
    const action = b.getAttribute('data-prop');
    if (action === 'edit') editFirst(b.getAttribute('data-q'));
    else proposal(b.getAttribute('data-q'), action, b.getAttribute('data-fp'));
  };

  // ---- The page around it ----
  const onClick = useEffectEvent((e) => {
    const b = e.target.closest && e.target.closest('.ia-acts [data-ia]');
    if (!b) return;
    e.preventDefault();
    const what = b.getAttribute('data-ia');
    const pop = document.querySelector('[data-preview]');
    const fromPop = Boolean(pop && pop.contains(b));
    openAt({ target: b.closest('.ia-acts').getAttribute('data-target'), mode: what === 'view' ? 'view' : what, opener: b, fromPop, from: trigger });
  });
  const onKey = useEffectEvent((e) => {
    if (e.key === 'Escape' && view.open) { e.preventDefault(); close(true); }
  });
  // A click elsewhere closes it, but never while there's a box to type in
  const onDown = useEffectEvent((e) => {
    if (!view.open || root.current.contains(e.target) || view.mode !== 'view') return;
    if (e.target.closest && e.target.closest('.ia-acts')) return; // opening another
    close(false);
  });
  // the name a preview opens from, so focus can go back to it
  const onTrigger = useEffectEvent((e) => {
    const t = e.target.closest && e.target.closest('[data-peek]');
    const pop = document.querySelector('[data-preview]');
    if (t && (!pop || !pop.contains(t)) && t !== trigger) setTrigger(t);
  });
  const onResize = useEffectEvent(() => place());
  const onViewport = useEffectEvent((resized) => {
    if (resized) document.documentElement.style.setProperty('--ia-vvh', `${viewport().h}px`);
    if (view.open && moved) place();
  });
  useEffect(() => {
    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      return () => target.removeEventListener(type, fn, opts);
    };
    const offs = [
      on(document, 'click', onClick),
      on(document, 'keydown', onKey),
      on(document, 'pointerdown', onDown, true),
      on(document, 'pointerover', onTrigger),
      on(document, 'focusin', onTrigger),
      on(window, 'resize', onResize),
    ];
    // the thread box shrinks with the on-screen keyboard, so the form below it stays in view with it
    const vv = window.visualViewport;
    let soon = 0;
    if (vv) {
      onViewport(true);
      offs.push(
        on(vv, 'resize', () => { onViewport(true); clearTimeout(soon); soon = setTimeout(keepInView, 50); }),
        on(vv, 'scroll', () => onViewport(false)),
      );
    }
    return () => {
      clearTimeout(soon);
      for (const x of offs) x();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the context the preview showed, copied in when it opens
  useLayoutEffect(() => {
    const c = ctx.current;
    c.textContent = '';
    for (const n of view.context) c.appendChild(n);
  }, [view.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  // After each draw of the thread: the reader's place in it, the panel within the window, and what has been read.
  const qs = view.open ? index.questions(view.target) : [];
  useLayoutEffect(() => {
    if (!view.open) return;
    const box2 = th.current;
    const id = view.target;
    const next = mine.for == null || mine.for === id ? mine : NEXT;
    const again = Boolean(drawn) && drawn.target === id;
    const replies = {};
    let newReply = null;
    for (const x of qs) {
      replies[x.id] = x.replyHtml ? x.replied || 'yes' : '';
      if (again && replies[x.id] && drawn.replies[x.id] !== replies[x.id]) newReply = x.id;
    }
    // the reader's place in the thread: kept, unless the plan says to show an entry
    const plan = again ? scrollPlan({ submitted: next.submitted, atBottom: atEndBefore, newReply: Boolean(newReply), replyToAsked: Boolean(newReply) && asked === newReply }) : 'keep';
    const entries = box2.querySelectorAll('.th-qa');
    if (!again) box2.scrollTop = 0;
    if (plan === 'start') reveal(box2, entries[0], true);
    else if (plan === 'end') reveal(box2, (newReply && asked === newReply && box2.querySelector(`.th-qa[data-qid="${CSS.escape(newReply)}"]`)) || entries[entries.length - 1], true);
    if (!again) setCue(false);
    else if (plan === 'cue') setCue(true);
    else if (plan !== 'keep' || atEnd(box2)) setCue(false);
    if (newReply && asked === newReply) setAsked(null);
    const sig = JSON.stringify(replies);
    if (!again || drawn.sig !== sig) setDrawn({ target: id, replies, sig });
    if (next.focus) {
      if (view.mode === 'view') {
        const askBtn = root.current.querySelector('.ia-p-acts [data-mode="ask"]');
        if (askBtn && !view.readOnly) askBtn.focus({ preventScroll: true });
      } else {
        box.current.focus({ preventScroll: true });
        box.current.setSelectionRange(box.current.value.length, box.current.value.length);
      }
    }
    if (mine.focus || mine.submitted) setNext(NEXT);
  }, [view, index, mine]); // eslint-disable-line react-hooks/exhaustive-deps
  // what the panel shows is read: with the server, and at once on every control.
  // Each mark goes once while the panel is open on the target: one the server
  // refuses goes back to unread in the cache, which must not send it again
  // (and again, as fast as the server answers); opening the thread again tries once more.
  const sentHere = useRef({ seq: -1, marks: {} });
  useLayoutEffect(() => {
    if (!view.open) return;
    if (sentHere.current.seq !== view.seq) sentHere.current = { seq: view.seq, marks: {} };
    const done = sentHere.current.marks;
    const marks = {};
    for (const [k, v] of Object.entries(newMarks(index, qs, view.target))) if (done[k] !== v) marks[k] = v;
    Object.assign(done, marks);
    shared.markSeen(marks);
  }, [view.open, view.target, view.seq, index]); // eslint-disable-line react-hooks/exhaustive-deps

  const pendingHere = Boolean(sendingKey) && sendingKey.startsWith(`${view.target}|${view.mode}|`);
  const status = pendingHere ? (view.mode === 'comment' ? 'Saving…' : 'Sending…') : note || (sent.turn === view.turn ? sent.status : '');
  const retry = sent.retry && sent.turn === view.turn;
  const label = view.target ? index.label(view.target) : '';
  const ariaLabel = view.open ? `${view.mode === 'ask' ? 'Ask about ' : view.mode === 'comment' ? 'Comment on ' : 'What you said on '}${label}` : undefined;

  return (
    <div
      className={`ia-panel${drag ? ' ia-dragging' : ''}`}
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
      <div className="ia-context" hidden={!view.context.length} ref={ctx} />
      <div
        className="ia-thread"
        ref={th}
        onClick={onThreadClick}
        onScroll={() => {
          const end = atEnd(th.current);
          if (end !== atEndBefore) setAtEndBefore(end);
          if (cue && end) setCue(false);
        }}
      >
        <Thread key={view.target} index={index} target={view.target} open={view.open} mode={view.mode} propStatus={propStatus} off={off} readAll={shared.readAll} />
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
        <p className="ia-kinds">A question gets an answer here. A comment goes to whoever fixes it.</p>
        <p className="ia-hint" role="note" hidden={!view.hint}>{view.hint}</p>
        {carried ? (
          <label className="ia-carry">
            <input type="checkbox" checked={carried.on} onChange={(e) => setCarry({ ...carried, on: e.target.checked })} />
            {` Also record the verdict: ${carried.verdict === 'accept' ? 'Accept' : 'Overrule'}`}
          </label>
        ) : null}
        <label className="ia-label" htmlFor={boxId}>{view.mode === 'comment' ? 'Your comment' : 'Your question'}</label>
        <textarea
          className="ia-text"
          rows={4}
          id={boxId}
          ref={box}
          value={text}
          onChange={(e) => setDraft(e.target.value)} // kept in the tab: survives a reload
          onKeyDown={(e) => { if (isSendKey(e)) { e.preventDefault(); submit(); } }}
          onFocus={() => setTimeout(keepInView, 350)}
        />
        <div className="ia-row-btns">
          <button type="button" className="ia-btn ia-submit" disabled={off ? true : undefined} title={off || undefined} onClick={submit}>
            {retry ? 'Retry' : view.mode === 'comment' ? 'Save comment' : 'Send question'}
          </button>
          <button type="button" className="ia-btn ia-cancel" onClick={() => close(true)}>Close</button>
          <span className="ia-status" aria-live="polite">{status}</span>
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

export function ItemActions() {
  const { index } = useReviewShared();
  const [acts, setActs] = useState([]); // [{ host, target, how, key }]
  const [outs, setOuts] = useState([]); // [{ host, target, key }]
  const [panelHost] = useState(() => makeHost('div', 'data-ia-panel'));

  // Everything that gets actions, and the outcomes under notes and findings, now.
  function scan() {
    if (!index) return;
    const pop = document.querySelector('[data-preview]');
    const popOn = Boolean(pop && !pop.hidden);
    // copies of a host, made with a card body or a preview, are dead markup
    for (const h of document.querySelectorAll(HOSTS)) if (!h[KEY]) h.remove();
    const nextActs = [];
    const nextOuts = [];
    const used = new Set();
    for (const n of document.querySelectorAll('[data-accepts]')) {
      if (n.closest(DEAD)) continue;
      const inPop = Boolean(n.closest('[data-preview]'));
      if (inPop && !popOn) continue;
      const target = n.getAttribute('data-target') || '';
      const head = n.hasAttribute('data-target-head') ? n : n.querySelector(':scope > [data-target-head]');
      if (head && index.known(target, inPop) && !(head[HOST] && used.has(head[HOST]))) {
        let host = head[HOST];
        if (!host || host.parentNode !== head || host.dataset.for !== target) {
          if (host) host.remove();
          host = makeHost('span', 'data-ia-host');
          host.dataset.for = target;
          head[HOST] = host;
        }
        if (host.parentNode !== head) head.insertBefore(host, head.firstChild);
        used.add(host);
        n.classList.add('ia-item');
        n[HOST] = host;
        nextActs.push({ host, target, how: head.getAttribute('data-target-head') || 'head', key: host[KEY] });
      }
      // under a note's or finding's controls, the outcome written for it
      const a = !inPop && /^(note|finding):/.test(target) ? index.answer(target) : null;
      if (a && a.outcomeHtml) {
        let host = n[ASIDE];
        if (!host) {
          host = makeHost('div', 'data-ia-outcome');
          n[ASIDE] = host;
        }
        const controls = n.querySelector(':scope > [data-rv-host]');
        if (host.parentNode !== n || (controls && host.previousSibling !== controls)) n.insertBefore(host, controls ? controls.nextSibling : null);
        used.add(host);
        nextOuts.push({ host, target, key: host[KEY] });
      }
    }
    // hosts no longer wanted go
    for (const h of document.querySelectorAll(HOSTS)) if (!used.has(h)) h.remove();
    setActs((old) => (same(old, nextActs) ? old : nextActs));
    setOuts((old) => (same(old, nextOuts) ? old : nextOuts));
  }
  const rescan = useEffectEvent(scan);

  // a new review, saved answers and read marks: what is on the page and what it says
  useLayoutEffect(() => scan(), [index]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    document.body.appendChild(panelHost);
    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      return () => target.removeEventListener(type, fn, opts);
    };
    const popOf = () => document.querySelector('[data-preview]');

    // New content: lazily copied card bodies, previews, controls other parts add
    let frame = 0;
    const watch = new MutationObserver((records) => {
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
        flushSync(() => rescan());
        // the actions made it taller after it was placed: keep it on screen
        const r = pop.getBoundingClientRect();
        const over = r.bottom - (window.innerHeight - 8);
        if (over > 0) pop.style.top = `${Math.max(window.scrollY + 8, parseFloat(pop.style.top || '0') - over)}px`;
      }
      if (other && !frame) frame = requestAnimationFrame(() => { frame = 0; rescan(); });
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
      const host = item && item[HOST];
      const next = host && host.isConnected ? host.querySelector(':scope > .ia-acts') : null;
      if (lit[cls] === next) return;
      if (lit[cls]) lit[cls].classList.remove(cls);
      if (next) next.classList.add(cls);
      lit[cls] = next;
    };
    const offs = [
      on(document, 'pointerover', (e) => { if (e.pointerType === 'mouse') lightUp('ia-show', itemOf(e.target)); }),
      on(document.documentElement, 'pointerleave', () => lightUp('ia-show', null)),
      on(document, 'focusin', (e) => lightUp('ia-showf', itemOf(e.target))),
      on(document, 'focusout', (e) => { if (!e.relatedTarget) lightUp('ia-showf', null); }),
      // From a focused name, ArrowDown moves into its preview's actions.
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
    ];
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
      for (const off of offs) off();
      panelHost.remove();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!index) return null;
  return (
    <>
      {acts.map((x) => createPortal(<Acts index={index} target={x.target} how={x.how} />, x.host, x.key))}
      {outs.map((x) => createPortal(<OutcomeBlock id={x.target} />, x.host, x.key))}
      {createPortal(<Panel />, panelHost)}
    </>
  );
}

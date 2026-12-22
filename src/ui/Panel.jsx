// The panel a speech bubble opens (Acts.jsx): what was said on one item, and
// the boxes to ask about it or comment on it. One floating panel for the
// page, separate from the preview popover, so the preview's own hover and
// focus rules can't close it while typing; opened from a preview, it shows
// the same preview at its top. It closes on Escape, its close button, or
// after a submit shows the result and the reader clicks elsewhere. It can be
// moved by its title bar, and stays where it was put. Comments are saved as whole answer entries, keeping
// their other fields; questions are sent as they are. What is typed is kept
// (drafts.jsx) until it is saved.

import { FloatingFocusManager, autoUpdate, flip, offset, shift, useDismiss, useFloating, useInteractions } from '@floating-ui/react';
import { useActionState, useCallback, useContext, useEffect, useEffectEvent, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ActionsContext, ComparisonContext, DraftsContext, FiltersContext, FoldsContext, JumpContext, OffContext, OverlaysContext, ReviewContext, ShownPreviewContext, SpotsContext, TargetContext, TopmostContext, ViewContext } from '../doc/context.mjs';
import { useViewport } from '../doc/hooks.mjs';
import { Preview } from '../doc/Preview.jsx';
import { useSpot } from '../doc/spots.mjs';
import { isSendKey, keyHint } from '../live/keys.mjs';
import { CHOOSE_FIRST, NewerSaved, dropped, notSaved, nowSaved, onItsWay, typed, useDraft } from './drafts.jsx';
import { failText, needsReload } from './error-text.mjs';
import { useLive } from '../live/live-context.mjs';
import { newMarks, targetOf } from './review-index.mjs';
import { useActOnProposal, useAsk, useSaveAnswer, useSendKeys } from './review-saves.mjs';
import { useReviewShared } from './ReviewShared.jsx';
import { revealTop, scrollPlan } from './thread-plan.mjs';
import { ThreadView } from './ThreadView.jsx';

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
const heightInView = () => Math.round(window.visualViewport?.height ?? 0);
const partInView = () => Object.values(viewport()).join(' ');
function viewport() {
  const vv = window.visualViewport;
  return { left: vv ? vv.offsetLeft : 0, top: vv ? vv.offsetTop : 0, w: vv ? vv.width : document.documentElement.clientWidth, h: vv ? vv.height : window.innerHeight };
}

// What the panel opened by, for as long as it is open: a bubble, or the top
// of the preview it is in (`from`), which closes as the panel opens, so that
// is remembered by where it was beside the name it opened from. When that is
// gone from the page, or folded away, it is where it last was.
function anchorOf(el, from) {
  const at = (r) => ({ x: r.left, y: r.top, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
  const box = from ? { ...at(from), bottom: from.top, height: 0 } : at(el.getBoundingClientRect());
  const start = el.getBoundingClientRect();
  const page = { left: box.left + window.scrollX, top: box.top + window.scrollY };
  const moved = (left, top) => ({ ...box, x: left, y: top, left, top, right: left + box.width, bottom: top + box.height });
  return {
    contextElement: el,
    getBoundingClientRect() {
      const now = el.isConnected ? el.getBoundingClientRect() : null;
      if (!now || (!now.width && !now.height)) return moved(page.left - window.scrollX, page.top - window.scrollY);
      if (!from) return now;
      return moved(box.left + now.left - start.left, box.top + now.top - start.top);
    },
  };
}

// beside the item, where the window has room for it there, so the item stays readable
const besideItem = (item, key) => ({
  name: 'besideItem',
  options: key, // compared between draws: the item itself is not
  fn({ rects, elements }) {
    if (!item?.isConnected) return {};
    const { right } = item.getBoundingClientRect();
    if (document.documentElement.clientWidth - right - 20 < rects.floating.width) return {};
    const ref = elements.reference.getBoundingClientRect();
    return { x: right + 12 - ref.left + rects.reference.x, y: rects.reference.y - 4 };
  },
});
const isItem = (target) => /^(note|finding|on):/.test(target);
const PRESS = { outsidePress: false }; // heard where a bubble can keep it to itself (Acts.jsx)
const wholeWindow = () => [document.body];

// The thread of one target. A reply (or outcome) is shown as new for as long
// as the panel shows it, though it is marked read as soon as it is shown:
// the ones unread when the panel opened on the target, and any that come
// while it is open, each as it was then (a later reply is new again). "Mark
// all as read" ends it (`readAll`: ReviewShared.jsx). Its parent draws it
// again from scratch (a key) for another target.
// `entryRef`: ThreadView's.
function Thread({ index, target, open, mode, propStatus, off, readAll, onProp, entryRef }) {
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
  const hasThread = Boolean(comment || a.outcomeTree || questions.length);
  if (hasThread) return <ThreadView comment={comment} outcomeTree={a.outcomeTree} resolved={a.resolved} outcomeFresh={open && fresh(`o:${target}`)} questions={questions} propsOff={off} onProp={onProp} words={words} entryRef={entryRef} />;
  return mode === 'view' ? <p className="ia-empty">Nothing said here yet.</p> : null;
}

const CLOSED = { target: null, mode: 'view', hint: '', done: '', readOnly: false, preview: null, anchor: null, wide: false, beside: null, pinned: false, opener: null, trigger: null, seq: 0, turn: 0 };
const NEXT = { focus: false, submitted: null, for: null, turn: null };
const SENT = { turn: -1, status: '', retry: false };

const NO_NOTE = { turn: -1, text: '' };
// What is typed in the panel, and sending it: a part of its own, so that a
// key pressed draws this again and not the thread and the rest of the panel.
// `saved`: the comment saved on what the panel is about; `label`: its name.
function Form({ view, label, saved, carry, setCarry, onAsked, onSent, onClose, onFocus, boxRef }) {
  const off = useContext(OffContext);
  const drafts = useContext(DraftsContext);
  const saveAnswer = useSaveAnswer();
  const ask = useAsk();
  const verdictVersion = useContext(ActionsContext)?.verdictVersion ?? null; // a verdict on findings says which page it was given on, as the verdict buttons' do
  const { reload } = useLive();
  const sendKeys = useSendKeys(); // a question sent again after "Not sent" goes with its first key
  const boxId = useId();
  const [note, setNote] = useState(NO_NOTE); // said at once beside the button (offline, nothing to send), until the panel shows something else
  const [sendingKey, setSendingKey] = useState(null); // target|mode|text on its way: a second press doesn't send it again
  // what was typed and not sent; else, for a comment, the one saved
  const commenting = view.mode === 'comment';
  const draft = useDraft(view.open && view.mode !== 'view' ? `ia:${view.target}|${view.mode}` : null, commenting ? saved : null, { about: () => `${commenting ? 'Your comment' : 'Your question'} on ${label}` });
  const { text } = draft;
  const carried = carry && view.open && view.mode === 'comment' && carry.target === view.target ? carry : null;

  // ---- Sending (Ask and Comment) ----
  const [sent, dispatchSend] = useActionState(async (_prev, s) => {
    let msg;
    const answered = (key) => (key === `${s.id}|${s.mode}|${s.text}` ? null : key); // another may be on its way by now
    try {
      if (s.mode === 'comment') {
        const now = await saveAnswer(s.id, s.verdict ? { comment: s.text.trim(), verdict: s.verdict, outdated: [] } : { comment: s.text.trim() }, s.verdict && /^(finding|at):/.test(s.id) ? { seenVersion: s.seen } : {});
        msg = now && now.comment ? 'Comment saved' : 'Comment removed';
        if (s.verdict) {
          msg = `${msg}, with the verdict ${s.verdict === 'accept' ? 'Accept' : 'Overrule'}`;
          setCarry((c) => (c && c.target === s.id ? null : c));
        }
      } else {
        const q = await ask(s.id, s.text, s.key);
        sendKeys.done(`${s.id}|${s.text}`);
        if (q) onAsked(q.id);
        msg = 'Question sent';
      }
    } catch (err) {
      setSendingKey(answered);
      notSaved(drafts, s.draft, s.text);
      // the text stays in the box; the button becomes Retry, or Reload when only that can help
      return { turn: s.turn, status: failText(s.mode === 'comment' ? 'Not saved' : 'Not sent', err, 'What you typed is kept.'), retry: true, reload: needsReload(err) };
    }
    setSendingKey(answered);
    // typed on while it was on its way: that stays in the box, unsaved
    const now = drafts.now(s.draft);
    const since = Boolean(now) && now.text !== s.text;
    nowSaved(drafts, s.draft, s.text);
    onSent(msg, s, s.turn, since);
    return since ? { turn: s.turn, status: `${msg}. What you typed since is not.`, retry: false } : SENT;
  }, SENT);

  // what is sent: the form's action, after onSubmit let it. The same function from key to key, since React writes a new one to the page.
  const draftKey = `ia:${view.target}|${view.mode}`;
  const verdict = carried?.on ? carried.verdict : null;
  const { target: id, mode, turn } = view;
  const send = useCallback(() => {
    const now = drafts.now(draftKey)?.text ?? (mode === 'comment' ? saved : '');
    dispatchSend({ id, mode, text: now, turn, draft: draftKey, verdict, seen: verdictVersion, key: mode === 'ask' ? sendKeys.keyFor(`${id}|${now}`) : null });
  }, [id, mode, turn, draftKey, verdict, verdictVersion, saved, drafts, sendKeys, dispatchSend]);
  function onSubmit(e) {
    const why = off || (view.mode === 'ask' && !text.trim() ? 'Write a question first' : draft.newer != null ? CHOOSE_FIRST : '');
    const key = `${view.target}|${view.mode}|${text}`;
    setNote({ turn: view.turn, text: why });
    if (why || view.mode === 'view' || sendingKey === key) { e.preventDefault(); return; } // a second press doesn't send it twice
    setSendingKey(key);
    onItsWay(drafts, draftKey, text);
  }

  const pendingHere = Boolean(sendingKey) && sendingKey.startsWith(`${view.target}|${view.mode}|`);
  const status = pendingHere ? (view.mode === 'comment' ? 'Saving…' : 'Sending…') : (note.turn === view.turn && note.text) || (sent.turn === view.turn ? sent.status : '');
  const retry = sent.retry && sent.turn === view.turn;
  const mustReload = retry && sent.reload;
  return (
    <form className="ia-form" hidden={view.mode === 'view'} onSubmit={onSubmit} action={send}>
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
        ref={boxRef}
        value={text}
        onChange={(e) => { draft.type(e.target.value); setNote(NO_NOTE); }}
        onKeyDown={(e) => { if (isSendKey(e)) { e.preventDefault(); e.currentTarget.form.requestSubmit(); } }}
        onFocus={onFocus}
      />
      <NewerSaved box={draft} button="ia-btn" />
      <div className="ia-row-btns">
        {mustReload ? (
          <button type="button" className="ia-btn ia-submit" onClick={() => reload()}>Reload</button>
        ) : (
          <button type="submit" className="ia-btn ia-submit" disabled={off ? true : undefined} title={off || undefined}>
            {retry ? 'Retry' : view.mode === 'comment' ? 'Save comment' : 'Send question'}
          </button>
        )}
        <button type="button" className="ia-btn ia-cancel" onClick={onClose}>Close</button>
        <span className="ia-status" aria-live="polite">{status}</span>
        <span className="ia-key">{keyHint(false, view.mode === 'ask' ? 'send' : 'save')}</span>
      </div>
    </form>
  );
}

// `under`: how high the bars pinned at the top are (lost connection, revising, updated), which it is never under.
export function Panel({ under = 0 }) {
  const peek = useContext(ShownPreviewContext); // the preview on show, for a bubble in it
  const shared = useReviewShared();
  const { index } = shared;
  const words = index.words;
  const off = useContext(OffContext);
  const jump = useContext(JumpContext);
  const spots = useContext(SpotsContext);
  const drafts = useContext(DraftsContext);
  const act = useActOnProposal();
  const { reload } = useLive();
  // what it shows: which target, which box, where it opened, and what the next draw does (focus, submitted)
  const [{ panel: open }, setOverlays] = useContext(OverlaysContext);
  const [about, setView] = useState(CLOSED);
  const view = useMemo(() => ({ ...about, open }), [about, open]);
  const [mine, setNext] = useState(NEXT); // what the next draw of the thread does: focus the box or button, show what was submitted
  const [moved, setMoved] = useState(null); // { x, y } in the window, once moved by its title bar
  const [drag, setDrag] = useState(null); // { id, dx, dy } while the title bar is dragged
  const [cue, setCue] = useState(false);
  const [propStatus, setPropStatus] = useState({}); // question id -> { text, retry } after a failed or refused click
  const [asked, setAsked] = useState(null); // the question sent from here, until its reply is shown
  const [drawn, setDrawn] = useState(null); // { target, replies, sig }: the thread as last drawn
  const [atEndBefore, setAtEndBefore] = useState(true); // the reader was at the end of the thread
  const [root, setRoot] = useState(null); // the panel's element
  const head = useRef(null);
  const th = useRef(null);
  const box = useRef(null);
  const closeBtn = useRef(null);
  const askBtn = useRef(null);
  const entries = useRef([]); // the thread's entries, in order: { id, el }
  const entryRef = useCallback((id) => (el) => {
    const entry = { id, el };
    entries.current.push(entry);
    return () => { entries.current = entries.current.filter((e) => e !== entry); };
  }, []);
  const entriesNow = () => [...entries.current].sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

  const saved = (view.open && index.answer(view.target)?.comment) || ''; // the comment
  // a verdict Edit first brought with a proposal: saved with the comment unless the reviewer unticks it
  const [carry, setCarry] = useState(null); // { target, verdict, on }
  // a question or a comment is sent: back to the thread, with the entry sent in view, if
  // the panel is still as it was when it was sent. `since`: more was typed meanwhile, and stays.
  const onSent = useCallback((msg, q, turn, since) => {
    setNext({ focus: !since, submitted: q.mode === 'comment' ? 'comment' : 'ask', for: q.id, turn });
    if (!since) setView((v) => (v.target === q.id && (v.mode === 'view' || v.turn === turn) ? { ...v, mode: 'view', hint: '', done: msg, turn: v.turn + 1 } : v));
  }, []);

  function setMode(mode, focus, hint = '') {
    flushSync(() => {
      if (focus) setNext((n) => ({ ...n, focus: true, for: null, turn: null }));
      setView((v) => ({ ...v, mode, hint, done: mode !== 'view' ? '' : v.done, turn: v.turn + 1 }));
    });
  }

  // ---- Where it sits ----
  // By the bubble it opened from, or beside the item; moved by the reader, where they put it.
  const padding = { top: 8 + under, right: 8, bottom: 8, left: 8 };
  const { refs, floatingStyles, update, context } = useFloating({
    open: view.open,
    onOpenChange: (_on, _e, why) => close(why === 'escape-key'),
    placement: view.wide ? 'bottom-start' : 'bottom-end',
    strategy: view.pinned ? 'fixed' : 'absolute',
    transform: false,
    middleware: [offset(6), flip({ padding }), besideItem(view.beside, view.seq), shift({ padding, crossAxis: true })],
    // it goes with the page as it scrolls, and back into the window when it is drawn again
    whileElementsMounted: (reference, floating, updateNow) => autoUpdate(reference, floating, updateNow, { ancestorScroll: false, layoutShift: false }),
  });
  useLayoutEffect(() => refs.setPositionReference(view.anchor), [refs, view.anchor]);
  // A click elsewhere closes it, but never while there's a box to type in, nor one that opens another.
  const { getFloatingProps } = useInteractions([useDismiss(context, { capture: PRESS, escapeKey: useContext(TopmostContext) === 'panel', outsidePress: view.mode === 'view' })]);
  const spot = useSpot(['panel']);
  const setPanel = useMemo(() => (el) => {
    refs.setFloating(el);
    setRoot(el);
    return spot(el);
  }, [refs, spot]);
  // what moves the item it is about moves it too: folds, filters, a comparison, the review
  useContext(FoldsContext);
  useContext(FiltersContext);
  useContext(ViewContext);
  useContext(TargetContext);
  useContext(ComparisonContext);
  useLayoutEffect(() => { if (view.open && !moved) update(); });

  // A moved panel is fixed in the window; its handle always stays in view and,
  // across, the whole panel when it fits.
  function clampMoved(m) {
    const vp = viewport();
    const w = root.offsetWidth;
    // how far down the panel the handle ends (its border and margins included)
    const h = Math.ceil(head.current.getBoundingClientRect().bottom - root.getBoundingClientRect().top) || 44;
    const minX = vp.left + 8;
    const maxX = Math.max(minX, vp.left + vp.w - Math.min(w, vp.w - 16) - 8);
    return { x: Math.max(minX, Math.min(m.x, maxX)), y: Math.max(vp.top, Math.min(m.y, vp.top + vp.h - h)) };
  }
  const keepInWindow = () => setMoved((m) => {
    if (!m) return m;
    const next = clampMoved(m);
    return next.x === m.x && next.y === m.y ? m : next;
  });

  // ---- Moving it ----
  // The title bar is a drag handle (pointer events, so mouse, pen and touch)
  // and takes the arrow keys. A moved panel is fixed to the viewport where it
  // was put, whatever is redrawn, saved or scrolled, and stays there when it
  // is opened on another item; closing it puts it back by its anchor next
  // time.
  const fixedAt = () => {
    if (moved) return moved;
    const r = root.getBoundingClientRect();
    return { x: r.left, y: r.top };
  };
  const moveTo = (x, y) => setMoved(clampMoved({ x, y }));
  function moveBy(dx, dy) {
    const at = fixedAt();
    moveTo(at.x + dx, at.y + dy);
  }
  const onHeadDown = (e) => {
    if (closeBtn.current.contains(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); // no text selection while dragging
    head.current.focus({ preventScroll: true });
    const m = clampMoved(fixedAt());
    setMoved(m);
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
    if (!view.open || view.mode === 'view') return;
    const form = box.current.form;
    const vv = window.visualViewport;
    const r = form.getBoundingClientRect();
    if (!r.height) return; // sent or closed since the box got focus
    const top = vv ? vv.offsetTop : 0;
    const bottom = top + (vv ? vv.height : window.innerHeight);
    // a moved panel doesn't scroll with the page: it moves up itself, as far as its handle allows
    if (moved) { if (r.bottom > bottom - 8) moveBy(0, -(r.bottom - bottom + 8)); return; }
    if (r.bottom > bottom - 8) window.scrollBy(0, r.bottom - bottom + 8);
    else if (r.top < top + 8) window.scrollBy(0, r.top - top - 8);
  }

  // ---- Opening and closing ----
  function openAt({ target, mode, opener, preview = null, readOnly = false, hint = '' }) {
    const from = preview && peek ? spots.find('preview').el.getBoundingClientRect() : null;
    const anchor = from ? anchorOf(peek.trigger, from) : anchorOf(opener);
    flushSync(() => {
      setNext({ ...NEXT, focus: true });
      setOverlays({ progress: false, panel: true }); // it may be opened by a bubble the progress panel hears no press on
      setView((v) => ({
        target, mode, hint, done: '', readOnly, preview, anchor, opener,
        wide: anchor.getBoundingClientRect().width > 448,
        beside: from || !isItem(target) ? null : spots.around(`card:${target}`, opener)?.el,
        pinned: readOnly, // by the pill, which stays where it is in the window
        trigger: from ? peek.trigger : null, // the bubble goes with the preview
        seq: v.seq + 1,
        turn: v.turn + 1,
      }));
    });
  }
  function close(refocus) {
    if (!view.open) return;
    const back = view.trigger ?? view.opener;
    flushSync(() => {
      setMoved(null);
      setDrag(null);
      setDrawn(null);
      setCue(false);
      setOverlays((o) => ({ ...o, panel: false }));
    });
    if (refocus) back?.focus({ preventScroll: true });
  }

  // Opening an item's thread, for the progress widget, the note controls and
  // Edit first: scrolls to the first place the item's actions sit (opening
  // any fold around it) and opens its thread; false when the item has no
  // actions on the page. A target no longer in the work has no place on the
  // page: with `from` (the widget's row), its thread opens there, to read only.
  function openThread(target, mode, from, hint) {
    const found = spots.find(`bubble:${target}`);
    if (!found && from && !index.hasName(target) && index.questions(target).length) {
      openAt({ target, mode: 'view', opener: from, readOnly: true });
      closeBtn.current.focus({ preventScroll: true });
      return true;
    }
    if (!found) return false;
    jump(found);
    openAt({ target, mode: mode || 'view', opener: found.el, hint });
    return true;
  }
  // what the bubbles and the other controls call it by (ActionsContext)
  useImperativeHandle(shared.panel, () => ({
    openFrom: (target, opener, preview) => openAt({ target, mode: 'view', opener, preview }),
    openThread,
  }));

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
      const answer = spots.find(`answer:note:${t.note}`);
      if (!answer) { sayProp(qid, { text: "That note's answer box isn't on this page." }); return; }
      close(false);
      flushSync(() => drafts.change(`note:${t.note}|answer`, typed(f.answer, index.answer(target)?.answer || '', `Your answer to ${index.label(target)}`)));
      jump(answer); // opens any fold around it; Back returns from here
      return;
    }
    // a verdict, a comment, or both: the comment box in this panel, on the target
    const here = view.open && view.target === target;
    if (f.comment) drafts.change(`ia:${target}|comment`, typed(f.comment, index.answer(target)?.comment || '', `Your comment on ${index.label(target)}`));
    // a proposed verdict comes along, ticked, and is saved with the comment
    setCarry(f.verdict ? { target, verdict: f.verdict, on: true } : null);
    const hint = f.verdict
      ? `Proposed verdict: ${f.verdict === 'accept' ? 'Accept' : 'Overrule'}. Nothing is recorded yet: Save comment records it with the comment.`
      : 'The proposed comment, not saved yet.';
    if (here) setMode('comment', true, hint);
    else if (!openThread(target, 'comment', null, hint)) sayProp(qid, { text: "What it is on isn't on this page." });
  }
  function proposal(qid, action, fp) {
    if (off) { sayProp(qid, { text: off }); return; }
    sayProp(qid, { text: action === 'use' ? 'Saving…' : 'Sending…' });
    act(qid, action, fp).then((r) => {
      setPropStatus(({ [qid]: _, ...rest }) => rest);
      // the server recorded an entry the reviewer chose but did not type: the note's answer box shows it now, over any text kept there
      if (action === 'use' && r && r.answer) drafts.change(`${r.answer.target}|answer`, dropped);
    }, (err) => {
      // a refusal (out of date, changed since shown) is said as it is; a failed save can be retried
      const refused = err && err.errors && err.errors.some((x) => x.extensions && x.extensions.code === 'CONFLICT');
      sayProp(qid, refused ? { text: needsReload(err) ? <>{`${failText('Not recorded', err)} `}<button type="button" className="th-prop-btn" onClick={() => reload()}>Reload</button></> : failText('Not recorded', err) } : { text: failText('Not saved', err, 'Nothing was recorded; the proposal is kept.'), retry: action });
    });
  }
  const onProp = (qid, action, fp) => (action === 'edit' ? editFirst(qid) : proposal(qid, action, fp));

  // ---- The page around it ----
  // a moved panel stays within the part of the window that is in view, and its thread leaves room for the form over the on-screen keyboard
  const seen = useViewport(partInView, '');
  const inView = useViewport(heightInView);
  const onViewport = useEffectEvent(() => { if (view.open) keepInWindow(); });
  useLayoutEffect(() => onViewport(), [seen]);
  // once what shrank for the keyboard has been drawn
  const keepFormInView = useEffectEvent(() => keepInView());
  useEffect(() => {
    const t = setTimeout(() => keepFormInView(), 50);
    return () => clearTimeout(t);
  }, [inView]);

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
      replies[x.id] = x.replyTree ? x.replied || 'yes' : '';
      if (again && replies[x.id] && drawn.replies[x.id] !== replies[x.id]) newReply = x.id;
    }
    // the reader's place in the thread: kept, unless the plan says to show an entry
    const plan = again ? scrollPlan({ submitted: next.submitted, atBottom: atEndBefore, newReply: Boolean(newReply), replyToAsked: Boolean(newReply) && asked === newReply }) : 'keep';
    const shown = entriesNow();
    if (!again) box2.scrollTop = 0;
    if (plan === 'start') reveal(box2, shown[0]?.el, true);
    else if (plan === 'end') reveal(box2, (shown.find((x) => newReply && asked === newReply && x.id === newReply) ?? shown.at(-1))?.el, true);
    if (!again) setCue(false);
    else if (plan === 'cue') setCue(true);
    else if (plan !== 'keep' || atEnd(box2)) setCue(false);
    if (newReply && asked === newReply) setAsked(null);
    const sig = JSON.stringify(replies);
    if (!again || drawn.sig !== sig) setDrawn({ target: id, replies, sig });
    if (next.focus && (next.turn == null || view.turn <= next.turn + 1)) {
      if (view.mode === 'view') {
        if (!view.readOnly) askBtn.current?.focus({ preventScroll: true });
      } else {
        box.current.focus({ preventScroll: true });
        box.current.setSelectionRange(box.current.value.length, box.current.value.length);
      }
    }
    if (mine.focus || mine.submitted) setNext(NEXT);
  }, [view, index, mine]); // eslint-disable-line react-hooks/exhaustive-deps -- for a change of these alone, with the rest as it is then
  // what the panel shows is read: with the server, and at once on every control.
  // Each mark goes once while the panel is open on the target: one the server
  // refuses goes back to unread in the cache, which must not send it again
  // (and again, as fast as the server answers); opening the thread again tries once more.
  const [sentHere, setSentHere] = useState({ seq: -1, marks: {} });
  useLayoutEffect(() => {
    if (!view.open) return;
    const done = sentHere.seq === view.seq ? sentHere.marks : {};
    const marks = Object.fromEntries(Object.entries(newMarks(index, qs, view.target)).filter(([k, v]) => done[k] !== v));
    if (!Object.keys(marks).length) return;
    setSentHere({ seq: view.seq, marks: { ...done, ...marks } });
    shared.markSeen(marks);
  }, [view.open, view.target, view.seq, index]); // eslint-disable-line react-hooks/exhaustive-deps -- for a change of these alone, with the rest as it is then

  const label = view.target ? index.label(view.target) : '';
  const ariaLabel = view.open ? `${view.mode === 'ask' ? 'Ask about ' : view.mode === 'comment' ? 'Comment on ' : 'What you said on '}${label}` : undefined;

  return (
    // Tab stays in it while it is open, and the page beside it stays in use
    <FloatingFocusManager context={context} disabled={!view.open} initialFocus={-1} returnFocus={false} getInsideElements={wholeWindow}>
      <div
        className={`ia-panel${drag ? ' ia-dragging' : ''}`}
        role="dialog"
        hidden={!view.open}
        aria-label={ariaLabel}
        ref={setPanel}
        style={{ ...(moved ? { position: 'fixed', left: moved.x, top: moved.y } : floatingStyles), ...(inView ? { '--ia-vvh': `${inView}px` } : null) }}
        {...getFloatingProps()}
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
        <div className="ia-context" hidden={!view.preview}>
          {/* what the preview showed, so the reader keeps its context: to read, so without what the review says of it */}
          {view.preview && <ReviewContext.Provider value={null}><Preview dom={view.preview} /></ReviewContext.Provider>}
        </div>
        <div
          className="ia-thread"
          ref={th}
          onScroll={() => {
            const end = atEnd(th.current);
            if (end !== atEndBefore) setAtEndBefore(end);
            if (cue && end) setCue(false);
          }}
        >
          <Thread key={view.target} index={index} target={view.target} open={view.open} mode={view.mode} propStatus={propStatus} off={off} readAll={shared.readAll} onProp={onProp} entryRef={entryRef} />
        </div>
        <button
          type="button"
          className="ia-cue"
          hidden={!cue}
          onClick={() => {
            reveal(th.current, entriesNow().at(-1)?.el, true);
            setCue(false);
          }}
        >
          New reply below ↓
        </button>
        <Form
          view={view}
          label={label}
          saved={saved}
          carry={carry}
          setCarry={setCarry}
          onAsked={setAsked}
          onSent={onSent}
          onClose={() => close(true)}
          onFocus={() => setTimeout(() => keepInView(), 350)}
          boxRef={box}
        />
        <div className="ia-p-acts" hidden={view.mode !== 'view' || view.readOnly}>
          <button type="button" className="ia-btn" data-mode="ask" ref={askBtn} onClick={() => setMode('ask', true)}>Ask a question</button>
          <button type="button" className="ia-btn" data-mode="comment" onClick={() => setMode('comment', true)}>{saved ? 'Edit comment' : 'Add a comment'}</button>
          <span className="ia-status ia-done" aria-live="polite">{view.done}</span>
        </div>
      </div>
    </FloatingFocusManager>
  );
}

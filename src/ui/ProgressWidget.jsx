// The review server's progress widget: a pill pinned bottom right that says
// how many are left to decide. On every page the server serves, never in a
// static copy or on the error page.
//
// The pill's count opens the panel: two lists, what is still to decide and
// every question asked. The arrow at its left opens the next item to decide in
// the pill itself (NextUp.jsx), which stays while the reader works through
// them: choosing it goes there, and once it is decided the next one takes its
// place. After the last, it offers to tell the thread that asked for the
// review, and closes once that thread has acknowledged it.
//
// The panel's foot has the open-only filter, stale entries, problems, and text typed
// for what has gone from the page (DraftsLeft.jsx). What is left
// to decide, and in what order, is the review's selection (select-review.mjs).
//
// Questions: a reply is "new" until its thread is opened, by the same rule
// and the same record as the item actions (review-index.mjs, over the
// review in the Apollo cache): kept by the server for the reviewer, so every
// device agrees. The item actions also open an item's thread when a question row is
// chosen. "Mark all as read" sits under the panel's "more" menu, since
// nothing has to be cleared per device. Above the questions, each outcome not
// read yet, which goes to its item the same way.

import { useDismiss, useFloating, useInteractions } from '@floating-ui/react';
import { useEffectEvent as useHandler } from '@floating-ui/react/utils'; // the same function throughout, with the state as it is when called
import { memo, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { flushSync } from 'react-dom';
import { useLocation } from 'react-router';
import useSessionStorageState from 'use-session-storage-state';
import { FiltersContext, JumpContext, OpenThreadContext, OverlaysContext, SpotsContext, TopmostContext } from '../doc/context.mjs';
import { foldId } from '../doc/folds.mjs';
import { useViewport } from '../doc/hooks.mjs';
import { useLive } from '../live/live-context.mjs';
import { DraftsLeft, useDraftsLeft } from './DraftsLeft.jsx';
import { leftText } from './ItemState.jsx';
import { NextUp, TellThread, useTell } from './NextUp.jsx';
import { Refs } from './Refs.jsx';
import { allMarks } from './review-index.mjs';
import { useReviewShared } from './ReviewShared.jsx';
import { useLeaves } from '../doc/hidden.mjs';

const KIND = { choice: 'Choice', inferred: 'Inferred', provisional: 'Provisional', unresolved: 'Unresolved', 'left-out': 'Left out' };
const STATE = { new: 'New reply', waiting: 'Waiting', answered: 'Answered' };
const tid = (e) => (e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
// a reference as a reader knows the thing, without the path to it (shortRef in util.mjs)
function shortOn(on) {
  if (on === 'solution-spec') return 'the whole plan';
  return String(on || '').replace(/(?:solution-spec\.(?:components|connections|constraints|no-gos)\.|requirements\.|solution-spec\.)/g, '');
}

// a waiting question: who is answering it, as the server's state says
function answeringText(q, words) {
  if (q.answering === 'watcher') return `the ${words.agent} is answering`;
  if (q.answering === 'waking') return `waking the ${words.agent}`;
  if (q.wakeFailed) return "couldn't be answered automatically; queued for the next session";
  return '';
}

function labelsOf(state) {
  const labels = {}; // target id -> what it is, for a question row
  for (const n of state.notes || []) labels[`note:${n.note}`] = `${KIND[n.kind] || n.kind}: ${n.name || n.note}`;
  for (const it of state.items || []) labels[`on:${it.on}`] = shortOn(it.on);
  for (const f of state.findings || []) labels[`finding:${f.finding}`] = `finding: ${f.name || f.finding}`;
  for (const w of state.walkthrough || []) labels[`at:${w.at}`] = w.block ? w.name : w.at === 'summary' ? 'the summary' : `section: ${w.name}`;
  return labels;
}

// Everything the widget shows, from the review, its selection and what has been read (review-index.mjs).
function viewOf(index, selection, words, nDrafts) {
  const state = index.review;
  const labels = labelsOf(state);
  const { rows, left, first, total } = selection;

  // questions: waiting or with an unread reply first, then the rest, each in the order asked
  const { isNew } = index;
  const gone = {};
  for (const s of (state.stale || {}).questions || []) gone[s.id] = true;
  const qs = (state.questions || []).filter((q) => q && typeof q === 'object' && q.id).map((q, i) => {
    const st = isNew(q) ? 'new' : q.status !== 'answered' ? 'waiting' : 'answered';
    return { q, i, st, group: st === 'new' ? 0 : st === 'waiting' ? 1 : 2 };
  });
  qs.sort((a, b) => a.group - b.group || a.i - b.i);
  const nNew = qs.filter((x) => x.st === 'new').length;
  // what the page marks new: replies, and outcomes on comments and notes (listed above the questions)
  const nOut = index.newOutcomes();
  const nFresh = nNew + nOut;
  // each of those outcomes, to go to: the item stays on the page while it is new (hidden.mjs)
  const outs = Object.keys(index.answers).filter((id) => index.hasName(id) && index.outcomeNew(id)).map((id) => ({ target: id, on: labels[id] || index.label(id) }));
  const nWait = qs.filter((x) => x.st === 'waiting').length;
  for (const x of qs) {
    x.target = x.q.target || tid(x.q);
    x.on = labels[x.target] || (gone[x.q.id] ? `something no longer in the ${words.work}` : shortOn(x.target.replace(/^\w+:/, '')));
    const text = String(x.q.text || '').replace(/\s+/g, ' ').trim();
    x.text = text.length > 140 ? `${text.slice(0, 137)}…` : text;
  }

  const st = state.stale || {};
  const stale = (st.answers || []).length + (st.questions || []).length;
  const problems = state.problems || [];
  const pillText = leftText(selection);
  // the next to decide: not one whose question is still waiting for an answer, unless they all are
  const asked = new Set(qs.filter((x) => x.st === 'waiting').map((x) => x.target));
  const next = rows.find((r) => !asked.has(r.id)) ?? rows[0] ?? null;
  return {
    rows,
    next,
    nextWaits: Boolean(next && asked.has(next.id)),
    nWait,
    completion: state.completion,
    pillText,
    left,
    fill: `${total ? Math.round(((total - left) / total) * 100) : 100}%`,
    title: left ? `${left} still to decide${first ? `, ${first} to review` : ''}` : 'Nothing left to decide',
    qs,
    outs,
    nNew,
    nFresh,
    qTitle: qs.length ? [nWait ? `${nWait} waiting` : '', nNew ? plural(nNew, 'new reply', 'new replies') : '', `${qs.length - nWait - nNew} answered`].filter(Boolean).join(' · ') : 'Questions',
    stale: stale ? { n: stale, answers: st.answers || [], questions: st.questions || [] } : null,
    problems,
    // the pill's flag is for problems, and text of the reader's that isn't saved and has lost its box: entries left behind by a plan revision are normal, and the fold lists them
    notices: problems.length + nDrafts,
    canClear: Boolean(nFresh),
    pillLabel: pillText
      + (nNew ? `, ${plural(nNew, 'new reply', 'new replies')}` : '')
      + (nOut ? `, ${plural(nOut, 'new outcome')}` : '')
      + (nWait ? `, ${plural(nWait, 'question')} waiting` : '')
      + (problems.length + nDrafts ? `, ${plural(problems.length + nDrafts, 'notice')}` : ''),
  };
}

// One thing left to decide, in words: { id, kind, high, on, name, title, short }.
// name as drawn, title as plain text, short for the pill where the name is too long for it.
function leftOf(row) {
  if (row.kind === 'list') {
    const name = row.list.broken ? 'The findings can’t all be read' : `Dismiss what isn’t a problem, then approve the list (${plural(row.findings, 'finding')})`;
    return { id: `approve:${row.list.at}`, kind: 'Findings', name, title: name, short: row.list.broken ? name : `Approve ${plural(row.findings, 'finding')}` };
  }
  if (row.kind === 'finding') {
    const title = row.finding.name || row.finding.finding;
    return { id: row.id, kind: 'Finding', name: <Refs text={title} control />, title };
  }
  if (row.kind === 'cases') {
    const key = row.item.dom.replace(/^requirement-/, '');
    const name = `Read the ${plural(row.item.casesCount, 'test case')} of ${key}${row.again ? ' again: changed since checked' : ''}`;
    return { id: `cases:${key}`, high: true, name, title: name };
  }
  const n = row.note;
  const title = n.name || n.note;
  return { id: n.note, kind: KIND[n.kind] || n.kind, high: row.level === 'high', on: n.on && `on ${shortOn(n.on)}`, name: <Refs text={title} control />, title };
}

// The selection's row, as a button that goes to it. `itemProps`: what it has as a row of its list.
function LeftItem({ row, onPick, itemProps }) {
  const { id, kind, high, on, name } = leftOf(row);
  return (
    <button type="button" className="pw-item" data-id={id} {...itemProps} onClick={() => onPick(row)}>
      <span className="pw-meta">
        {kind ? <span className="pw-kind">{kind}</span> : null}
        {high ? <span className="pw-high">Look</span> : null}
        {on ? <span className="pw-on">{on}</span> : null}
      </span>
      <span className="pw-name">{name}</span>
    </button>
  );
}

// what each row's button has: `rows` is the widget's ref to them
const itemProps = (rows, setFocused, which, i) => ({
  ref: (el) => { rows.current[which][i] = el; },
  onFocus: () => setFocused(which),
  onBlur: () => setFocused(null),
});

// A long list, drawn again only when what is left changes: not as anything opens or closes.
const LeftRows = memo(function LeftRows({ left, onPick, rows, setFocused }) {
  return left.map((r, i) => <li key={r.id}><LeftItem row={r} onPick={onPick} itemProps={itemProps(rows, setFocused, 'notes', i)} /></li>);
});

const PRESS = { outsidePress: false }; // heard where a dialog can keep it to itself (ReviewerSettings.jsx)
const windowWidth = () => window.innerWidth;
const heightInView = () => Math.round((window.visualViewport?.height ?? 0) * (window.visualViewport?.scale ?? 1));
const watchFocus = (changed) => {
  window.addEventListener('focusin', changed);
  window.addEventListener('focusout', changed);
  return () => {
    window.removeEventListener('focusin', changed);
    window.removeEventListener('focusout', changed);
  };
};
const isTextBox = (el) => el?.tagName === 'TEXTAREA' || (el?.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(el.type));

export function ProgressWidget() {
  const shared = useReviewShared();
  const { index } = shared;
  const words = index ? index.words : null;
  const conn = useLive().connection;
  const { open: { progress: open }, setOpen: setOverlays } = useContext(OverlaysContext);
  const { openThread } = useContext(OpenThreadContext);
  const setOpen = (on) => setOverlays((o) => ({ ...o, progress: on }));
  // whether the next item shows: kept through a reload, which a changed plan asks for halfway through
  const { pathname } = useLocation();
  const [following, setFollowing] = useSessionStorageState(`review-next:${pathname}`, { defaultValue: false });
  const onTop = useContext(TopmostContext) === 'progress';
  const [tab, setTab] = useState('notes');
  const [menu, setMenu] = useState(false);
  const [staleOpen, setStaleOpen] = useState(false);
  const { openOnly, setOpenOnly } = useContext(FiltersContext);
  const leaves = useLeaves();
  const jump = useContext(JumpContext);
  const spots = useContext(SpotsContext);
  const [focused, setFocused] = useState(null); // the list a row had focus in, to keep it there across a redraw
  const closeBtn = useRef(null);
  const turn = useRef(null); // the arrow that opens and closes the next item
  const next = useRef(null);
  const allRead = useRef(null);
  const tabNotes = useRef(null);
  const tabQs = useRef(null);
  const rows = useRef({ notes: [], qs: [] }); // each list's buttons, in order
  const rowsOf = (which) => rows.current[which].filter(Boolean);
  // the panel, by its pill, and the menu in it, by its button: where they go is the style sheet's
  const { refs, context, elements: { domReference: pill } } = useFloating({ open, onOpenChange: (_on, _e, why) => closePanel(why === 'escape-key') });
  const more = useFloating({ open: menu, onOpenChange: (_on, _e, why) => showMenu(false, why === 'escape-key') });
  const panelProps = useInteractions([useDismiss(context, { capture: PRESS, escapeKey: onTop && !menu })]);
  const menuProps = useInteractions([useDismiss(more.context, { escapeKey: onTop })]);

  const draftsLeft = useDraftsLeft();
  const { selection } = shared;
  const tell = useTell(selection?.left);
  const view = useMemo(() => (index?.review ? viewOf(index, selection, index.words, draftsLeft.length) : null), [index, selection, draftsLeft.length]);

  function showMenu(on, refocus) {
    flushSync(() => setMenu(on));
    if (on) allRead.current.focus({ preventScroll: true });
    else if (refocus) more.refs.domReference.current.focus({ preventScroll: true });
  }
  function selectTab(which, focus) {
    flushSync(() => setTab(which));
    if (focus) (which === 'qs' ? tabQs : tabNotes).current.focus({ preventScroll: true });
  }
  // `which`: the list to open; without one, the questions when a reply there is new, which is what the reader most likely came for
  function openPanel(which = tab === 'qs' || view?.nFresh ? 'qs' : 'notes') {
    const q = which === 'qs';
    flushSync(() => {
      setTab(which);
      setMenu(false); // left open when a bubble closed the panel
      setOpen(true);
    });
    (rowsOf(q ? 'qs' : 'notes')[0] ?? (q ? tabQs : tabNotes).current).focus({ preventScroll: true });
  }
  function closePanel(refocus) {
    if (!open) return;
    flushSync(() => { setMenu(false); setOpen(false); });
    if (refocus) pill.focus({ preventScroll: true });
  }

  // the thread has it: nothing is left to say, so the line goes, and focus that was on it goes to the arrow
  const received = Boolean(view?.completion.received);
  const isReceived = useEffectEvent(() => {
    if (following && document.activeElement === next.current) turn.current.focus({ preventScroll: true });
    setFollowing(false);
  });
  const wasReceived = useRef(null); // acknowledged before the page loaded, it goes too, and says so when the reader opens it
  useEffect(() => {
    if (!view) return;
    if (received && !wasReceived.current) isReceived();
    wasReceived.current = received;
  }, [received, view]);

  // nothing to clear: the menu goes
  if (view && !view.canClear && menu) setMenu(false);

  // a row that had focus keeps it across a redraw, or it goes to its list's first row (or close)
  useLayoutEffect(() => {
    if (!focused) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    setFocused(null);
    (rowsOf(focused)[0] ?? closeBtn.current).focus({ preventScroll: true });
  }, [focused, view]);

  // ---- Out of the way of the on-screen keyboard ----
  // While someone types in a box in the page with the on-screen keyboard up, the
  // widget steps aside: the browser tends to scroll that box to the bottom edge,
  // under the pill. A box in a movable panel needs no room (the panels draw above
  // the widget), and with no on-screen keyboard (a desktop) nothing is covered.
  // There is no media query for the keyboard, and the VirtualKeyboard API only
  // reports it when the page opts into overlaying content, so the keyboard is
  // read from the visual viewport: shorter by more than 120px than the tallest it
  // has been at this width. Both conditions are needed. The viewport alone also
  // shrank when a phone's address bar slid in on scroll, and the pill flickered.
  const width = useViewport(windowWidth);
  const height = useViewport(heightInView);
  const [tallest, setTallest] = useState({ width, height });
  if (width !== tallest.width || height > tallest.height) setTallest({ width, height }); // turned or resized: measured again
  const typing = useSyncExternalStore(watchFocus, () => {
    const a = document.activeElement;
    return isTextBox(a) && !refs.floating.current?.contains(a) && !spots.find('panel')?.el.contains(a);
  }, () => false);
  const away = typing && width === tallest.width && tallest.height - height > 120;
  const steppedAside = useEffectEvent(() => closePanel(false));
  useEffect(() => { if (away) steppedAside(); }, [away]);

  // ---- Jumping ----
  // the hiding switches leave out an item that is done (a section never is)
  const filteredOut = (target) => leaves(target) && !target.startsWith('at:') && shared.selection.get(target).done;
  const pick = useHandler((row) => {
    const { dom } = row.list || row.item || row.finding || {};
    const spot = row.kind === 'note' ? spots.find(`card:note:${row.note.note}`) : dom ? spots.find(`dom:${dom}`) : null;
    closePanel(false);
    if (!spot) pill.focus({ preventScroll: true });
    // a requirement at the top, with its cases open; a list by its start
    else if (row.kind === 'cases' || row.kind === 'list') jump(spot, { block: 'start', fold: spots.find(`fold:${foldId(dom, 'cases')}`) ?? undefined });
    else jump(spot);
  });
  const pickQuestion = (target) => {
    closePanel(false);
    // a question on something since gone from the plan opens by the pill, to read
    if (openThread(target, { from: pill })) return;
    const spot = spots.find(`card:${target}`);
    if (spot && !filteredOut(target)) jump(spot); else pill.focus({ preventScroll: true });
  };

  // arrows move between rows
  const onPanelKey = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step && e.key !== 'Home' && e.key !== 'End') return;
    const items = rowsOf(tab);
    const i = items.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : Math.max(0, Math.min(items.length - 1, i + step));
    items[next].focus();
  };
  const onTabsKey = (e) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(e.key) < 0) return;
    e.preventDefault();
    const toQs = e.key === 'End' || (e.key !== 'Home' && tab === 'notes');
    selectTab(toQs ? 'qs' : 'notes', true);
  };

  // a small indicator while the server can't be reached
  const off = conn.status !== 'connected';
  const q = tab === 'qs';
  const v = view || { rows: [], qs: [], outs: [], stale: null, problems: [], notices: 0, nNew: 0, nFresh: 0, canClear: false, pillText: '', left: 0, pillLabel: '', fill: '0%', title: '', qTitle: '' };
  const left = following && v.next ? leftOf(v.next) : null;
  const nextItem = left && { ...left, name: left.short ?? left.name };
  const cls = ['pw', open ? 'pw-is-open' : '', following ? 'pw-following' : '', off ? 'pw-offline-on' : '', away ? 'pw-away' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls} hidden={!view}>
      <div
        className="pw-panel"
        id="pw-panel"
        role="dialog"
        aria-label="Review progress"
        hidden={!open}
        ref={refs.setFloating}
        {...panelProps.getFloatingProps({ onKeyDown: onPanelKey })}
      >
        <div className="pw-head">
          {/* eslint-disable-next-line jsx-a11y-x/interactive-supports-focus -- focus is on the tabs (a roving tabindex); the list only hears their arrow keys */}
          <div className="pw-tabs" role="tablist" aria-label="Lists" onKeyDown={onTabsKey}>
            <button type="button" className="pw-tab" role="tab" id="pw-tab-notes" aria-controls="pw-pane-notes" aria-selected={q ? 'false' : 'true'} tabIndex={q ? -1 : 0} ref={tabNotes} onClick={() => selectTab('notes', true)}>
              {`To decide (${v.rows.length})`}
            </button>
            <button type="button" className="pw-tab" role="tab" id="pw-tab-qs" aria-controls="pw-pane-qs" aria-selected={q ? 'true' : 'false'} tabIndex={q ? 0 : -1} ref={tabQs} onClick={() => selectTab('qs', true)}>
              {`Questions (${v.qs.length})`}
              {v.nFresh ? <span className="pw-dot" role="img" aria-label={[v.nNew ? plural(v.nNew, 'new reply', 'new replies') : '', v.outs.length ? plural(v.outs.length, 'new outcome') : ''].filter(Boolean).join(', ')} /> : null}
            </button>
          </div>
          <button type="button" className="pw-more" aria-haspopup="menu" aria-expanded={menu ? 'true' : 'false'} aria-label="More" hidden={!v.canClear} ref={more.refs.setReference} onClick={() => showMenu(!menu)}>⋯</button>
          <button type="button" className="pw-close" aria-label="Close" ref={closeBtn} onClick={() => closePanel(true)}>×</button>
          <div className="pw-menu" role="menu" aria-label="More" hidden={!menu} ref={more.refs.setFloating} {...menuProps.getFloatingProps()}>
            {/* read marks are the server's, per reviewer, so one clear shows on every device */}
            <button
              type="button"
              className="pw-menuitem pw-allread"
              role="menuitem"
              ref={allRead}
              onClick={() => {
                // every reply and outcome read, and an open thread panel lets go of the "new" it holds
                shared.markAllRead(allMarks(index));
                showMenu(false, true);
              }}
            >
              {`Mark all as read (${v.nFresh})`}
            </button>
          </div>
        </div>
        {/* what's left to decide */}
        <div className="pw-pane" role="tabpanel" id="pw-pane-notes" aria-labelledby="pw-tab-notes" hidden={q}>
          <p className="pw-title" id="pw-title">{v.title}</p>
          <ul className="pw-list" aria-labelledby="pw-title" hidden={!v.rows.length}>
            <LeftRows left={v.rows} onPick={pick} rows={rows} setFocused={setFocused} />
          </ul>
          <p className="pw-empty" hidden={!!v.rows.length}>Nothing waits for you. Notes rated Maybe or Skip go ahead without a verdict, and the cases of every requirement rated Look are checked.</p>
          {view && open && !v.rows.length ? <div className="pw-done"><TellThread view={v} words={words} tell={tell} onSent={() => closeBtn.current.focus({ preventScroll: true })} /></div> : null}
        </div>
        {/* the questions */}
        <div className="pw-pane" role="tabpanel" id="pw-pane-qs" aria-labelledby="pw-tab-qs" hidden={!q}>
          {/* outcomes not read yet: each goes to its item and opens what was said there */}
          {v.outs.length ? (
            <>
              <p className="pw-title" id="pw-otitle">{plural(v.outs.length, 'new outcome')}</p>
              <ul className="pw-list pw-outs" aria-labelledby="pw-otitle">
                {v.outs.map((x, i) => (
                  <li key={x.target}>
                    <button type="button" className="pw-item pw-q pw-q-new pw-out" data-target={x.target} {...itemProps(rows, setFocused, 'qs', i)} onClick={() => pickQuestion(x.target)}>
                      <span className="pw-meta"><span className="pw-qstate pw-st-new">New outcome</span></span>
                      <span className="pw-name"><Refs text={`on ${x.on}`} control /></span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <p className="pw-title" id="pw-qtitle" hidden={!v.qs.length && Boolean(v.outs.length)}>{v.qTitle}</p>
          <ul className="pw-list" aria-labelledby="pw-qtitle" hidden={!v.qs.length}>
            {v.qs.map((x, i) => (
              <li key={x.q.id}>
                <button type="button" className={`pw-item pw-q pw-q-${x.st}`} data-id={x.q.id} data-target={x.target} {...itemProps(rows, setFocused, 'qs', v.outs.length + i)} onClick={() => pickQuestion(x.target)}>
                  <span className="pw-meta">
                    <span className={`pw-qstate pw-st-${x.st}`}>{STATE[x.st]}</span>
                    <span className="pw-on">{`on ${x.on}`}</span>
                    {x.st === 'waiting' && answeringText(x.q, words) ? <span className="pw-answering">{answeringText(x.q, words)}</span> : null}
                  </span>
                  <span className="pw-name"><Refs text={x.text} control /></span>
                </button>
              </li>
            ))}
          </ul>
          <p className="pw-empty" hidden={!!v.qs.length || !!v.outs.length}>No questions asked yet. Use Ask on any item.</p>
        </div>
        <div className="pw-foot">
          <button type="button" className="pw-filter" aria-pressed={openOnly ? 'true' : 'false'} onClick={() => setOpenOnly(!openOnly)}>Hide finished items</button>
          <div className="pw-extra">
            <DraftsLeft keys={draftsLeft} />
            {v.stale ? (
              <details className="pw-stale" open={staleOpen} onToggle={(e) => setStaleOpen(e.currentTarget.open)}>
                <summary>{`${v.stale.n} saved ${v.stale.n === 1 ? 'entry points' : 'entries point'} at things no longer in the ${words.work}`}</summary>
                <ul>
                  {v.stale.answers.map((s, i) => <li key={`a${i}`}><Refs text={`Answer: ${s.reason}`} /></li>)}
                  {v.stale.questions.map((s, i) => <li key={`q${i}`}><Refs text={`Question ${s.id}: ${s.reason}`} /></li>)}
                </ul>
              </details>
            ) : null}
            {v.problems.map((p, i) => <p className="pw-problem" key={i}><Refs text={p} /></p>)}
          </div>
        </div>
      </div>
      {/* eslint-disable-next-line jsx-a11y-x/no-static-element-interactions -- Escape closes the next item from anything in the pill */}
      <div className="pw-box" onKeyDown={(e) => { if (e.key === 'Escape' && following && !open) { e.stopPropagation(); setFollowing(false); turn.current.focus({ preventScroll: true }); } }}>
        {view && following ? <NextUp ref={next} view={v} words={words} tell={tell} item={nextItem} onItem={() => pick(v.next)} onAll={() => openPanel('notes')} /> : null}
        <button type="button" className="pw-turn" aria-expanded={following ? 'true' : 'false'} aria-label="Next to decide" title={following ? 'Hide the next to decide' : 'Show the next to decide'} ref={turn} onClick={() => setFollowing(!following)}>
          {following ? <ChevronRight size={18} aria-hidden="true" /> : <ChevronLeft size={18} aria-hidden="true" />}
        </button>
        <button type="button" className="pw-pill" aria-expanded={open ? 'true' : 'false'} aria-controls="pw-panel" aria-label={following && !v.left ? `0: ${v.pillLabel}` : v.pillLabel || undefined} ref={refs.setReference} onClick={() => { if (open) closePanel(true); else openPanel(); }}>
          <span className="pw-pill-row">
            <span className="pw-pill-text">{following ? v.left : v.pillText}</span>
            <span className="pw-new" hidden={!v.nFresh}>{v.nFresh ? `${v.nFresh} new` : ''}</span>
            <span className="pw-flag" hidden={!v.notices}>{v.notices ? '!' : ''}</span>
            <span className="pw-offline" hidden={!off}>{conn.status === 'expired' ? 'Link expired' : 'Offline'}</span>
          </span>
          <span className="pw-bar" aria-hidden="true"><span className="pw-fill" style={{ width: v.fill }} /></span>
        </button>
      </div>
    </div>
  );
}

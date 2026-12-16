// The review server's progress widget: a pill pinned bottom right that says
// how many are left to decide, and opens into two lists: what is still to
// decide, and every question asked. On every page the server serves, never
// in a static copy or on the error page.
//
// Its foot has the open-only filter, stale entries, problems, and text typed
// for what has gone from the page (DraftsLeft.jsx). What is left
// to decide, and in what order, is the review's selection (select-review.mjs).
//
// Questions: a reply is "new" until its thread is opened, by the same rule
// and the same record as the item actions (review-index.mjs, over the
// review in the Apollo cache): kept by the server for the reviewer, so every
// device agrees. The item actions also open an item's thread when a question row is
// chosen. "Mark all as read" sits under the panel's "more" menu, since
// nothing has to be cleared per device.

import { useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { FiltersContext, JumpContext, SpotsContext } from '../doc/context.mjs';
import { foldId } from '../doc/folds.mjs';
import { useLive } from '../live/live-context.mjs';
import { DraftsLeft, useDraftsLeft } from './DraftsLeft.jsx';
import { leftText } from './ItemState.jsx';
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
  // what the page marks new: replies, and outcomes on comments and notes (in no list here)
  const nOut = index.newOutcomes();
  const nFresh = nNew + nOut;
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
  return {
    rows,
    pillText,
    fill: `${total ? Math.round(((total - left) / total) * 100) : 100}%`,
    title: left ? `${left} still to decide${first ? `, ${first} to review` : ''}` : 'Nothing left to decide',
    qs,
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

// One thing left to decide: the selection's row.
function LeftRow({ row, onPick }) {
  const button = (id, children) => (
    <li>
      <button type="button" className="pw-item" data-id={id} onClick={() => onPick(row)}>{children}</button>
    </li>
  );
  if (row.kind === 'list') {
    return button(`approve:${row.list.at}`, (
      <>
        <span className="pw-meta"><span className="pw-kind">Findings</span></span>
        <span className="pw-name">{row.list.broken ? 'The findings can’t all be read' : `Dismiss what isn’t a problem, then approve the list (${plural(row.findings, 'finding')})`}</span>
      </>
    ));
  }
  if (row.kind === 'finding') {
    return button(row.id, (
      <>
        <span className="pw-meta"><span className="pw-kind">Finding</span></span>
        <span className="pw-name"><Refs text={row.finding.name || row.finding.finding} control /></span>
      </>
    ));
  }
  if (row.kind === 'cases') {
    const key = row.item.dom.replace(/^requirement-/, '');
    return button(`cases:${key}`, (
      <>
        <span className="pw-meta"><span className="pw-high">Look</span></span>
        <span className="pw-name">{`Read the ${plural(row.item.casesCount, 'test case')} of ${key}${row.again ? ' again: changed since checked' : ''}`}</span>
      </>
    ));
  }
  const n = row.note;
  return button(n.note, (
    <>
      <span className="pw-meta">
        <span className="pw-kind">{KIND[n.kind] || n.kind}</span>
        {row.level === 'high' ? <span className="pw-high">Look</span> : null}
        {n.on ? <span className="pw-on">{`on ${shortOn(n.on)}`}</span> : null}
      </span>
      <span className="pw-name"><Refs text={n.name || n.note} control /></span>
    </>
  ));
}

export function ProgressWidget() {
  const shared = useReviewShared();
  const { index } = shared;
  const words = index ? index.words : null;
  const conn = useLive().connection;
  const state = index ? index.review : null;
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('notes');
  const [menu, setMenu] = useState(false);
  const [away, setAway] = useState(false);
  const [staleOpen, setStaleOpen] = useState(false);
  const { openOnly, setOpenOnly } = useContext(FiltersContext);
  const leaves = useLeaves();
  const jump = useContext(JumpContext);
  const spots = useContext(SpotsContext);
  const [focused, setFocused] = useState(null); // the list a row had focus in, to keep it there across a redraw
  const root = useRef(null);
  const pill = useRef(null);
  const closeBtn = useRef(null);
  const more = useRef(null);
  const allRead = useRef(null);
  const tabNotes = useRef(null);
  const tabQs = useRef(null);
  const list = useRef(null);
  const qList = useRef(null);

  const draftsLeft = useDraftsLeft();
  const view = state ? viewOf(index, shared.selection, words, draftsLeft.length) : null;

  function showMenu(on, refocus) {
    flushSync(() => setMenu(on));
    if (on) allRead.current.focus({ preventScroll: true });
    else if (refocus) more.current.focus({ preventScroll: true });
  }
  function selectTab(which, focus) {
    flushSync(() => setTab(which));
    if (focus) (which === 'qs' ? tabQs : tabNotes).current.focus({ preventScroll: true });
  }
  function openPanel() {
    // an unread reply is what the reader most likely came for
    const q = tab === 'qs' || Boolean(view && view.nNew);
    flushSync(() => {
      if (q) setTab('qs');
      setOpen(true);
    });
    const pane = root.current.querySelector(q ? '#pw-pane-qs' : '#pw-pane-notes');
    const first = pane.querySelector('.pw-item') || (q ? tabQs : tabNotes).current;
    first.focus({ preventScroll: true });
  }
  function closePanel(refocus) {
    if (!open) return;
    flushSync(() => { setMenu(false); setOpen(false); });
    if (refocus) pill.current.focus({ preventScroll: true });
  }

  // nothing to clear: the menu goes
  if (view && !view.canClear && menu) setMenu(false);

  // a row that had focus keeps it across a redraw, or it goes to its list's first row (or close)
  useLayoutEffect(() => {
    if (!focused) return;
    const ul = (focused === 'qs' ? qList : list).current;
    const a = document.activeElement;
    if (!ul || (a && a !== document.body && a.isConnected)) return;
    setFocused(null);
    (ul.querySelector('.pw-item') || closeBtn.current).focus({ preventScroll: true });
  });

  // a dialog over the panel (Reviewer settings) is the topmost: Escape and a click in it belong to it
  const inDialog = (e) => Boolean(e.target.closest?.('dialog'));
  const onKey = useEffectEvent((e) => {
    if (e.key === 'Escape' && open && !e.defaultPrevented && !inDialog(e)) { e.preventDefault(); closePanel(true); }
  });
  // a click or tap anywhere else closes it
  const onDown = useEffectEvent((e) => { if (open && root.current && !root.current.contains(e.target) && !inDialog(e)) closePanel(false); });
  const onAway = useEffectEvent((isAway) => {
    setAway(isAway);
    if (isAway && open) closePanel(false);
  });
  useEffect(() => {
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);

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
    function typing() {
      const a = document.activeElement;
      if (!a || (a.closest && a.closest('.ia-panel, .pw'))) return false;
      if (a.tagName === 'TEXTAREA' || a.isContentEditable) return true;
      return a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(a.type);
    }
    let tallest = { width: 0, height: 0 };
    function keyboardUp() {
      const vv = window.visualViewport;
      if (!vv) return false;
      const w = window.innerWidth;
      const h = vv.height * vv.scale;
      if (w !== tallest.width) tallest = { width: w, height: 0 }; // turned or resized: measure again
      if (h > tallest.height) tallest.height = h;
      return tallest.height - h > 120;
    }
    function placeAway() {
      const up = keyboardUp(); // always, so the tallest height stays current
      onAway(up && typing());
    }
    let soon = 0;
    const onOut = () => { clearTimeout(soon); soon = setTimeout(placeAway, 0); };
    document.addEventListener('focusin', placeAway);
    document.addEventListener('focusout', onOut);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', placeAway);
    placeAway();
    return () => {
      clearTimeout(soon);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('focusin', placeAway);
      document.removeEventListener('focusout', onOut);
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', placeAway);
    };
  }, []);

  // ---- Jumping ----
  // the hiding switches leave out an item that is done (a section never is)
  const filteredOut = (target) => leaves(target) && !target.startsWith('at:') && shared.selection.get(target).done;
  const pick = (row) => {
    const { dom } = row.list || row.item || row.finding || {};
    const spot = row.kind === 'note' ? spots.find(`card:note:${row.note.note}`) : dom ? spots.find(`dom:${dom}`) : null;
    closePanel(false);
    if (!spot) pill.current.focus({ preventScroll: true });
    // a requirement at the top, with its cases open; a list by its start
    else if (row.kind === 'cases' || row.kind === 'list') jump(spot, { block: 'start', fold: spots.find(`fold:${foldId(dom, 'cases')}`) ?? undefined });
    else jump(spot);
  };
  const pickQuestion = (target) => {
    closePanel(false);
    // a question on something since gone from the plan opens by the pill, to read
    if (shared.openThread(target, null, pill.current)) return;
    const spot = spots.find(`card:${target}`);
    if (spot && !filteredOut(target)) jump(spot); else pill.current.focus({ preventScroll: true });
  };

  // arrows move between rows
  const onPanelKey = (e) => {
    const ul = e.target.closest && e.target.closest('.pw-list');
    if (!ul) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step && e.key !== 'Home' && e.key !== 'End') return;
    const items = [...ul.querySelectorAll('.pw-item')];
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
  const track = (which) => ({
    onFocus: (e) => { if (e.target.classList.contains('pw-item')) setFocused(which); },
    onBlur: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null); },
  });

  // a small indicator while the server can't be reached
  const off = conn.status !== 'connected';
  const q = tab === 'qs';
  const v = view || { rows: [], qs: [], stale: null, problems: [], notices: 0, nNew: 0, nFresh: 0, canClear: false, pillText: '', pillLabel: '', fill: '0%', title: '', qTitle: '' };
  const cls = ['pw', open ? 'pw-is-open' : '', off ? 'pw-offline-on' : '', away ? 'pw-away' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls} hidden={!view} ref={root}>
      <div
        className="pw-panel"
        id="pw-panel"
        role="dialog"
        aria-label="Review progress"
        hidden={!open}
        onKeyDown={onPanelKey}
        // a tap elsewhere in the panel puts the menu away
        onPointerDownCapture={(e) => { if (menu && !e.target.closest('.pw-menu, .pw-more')) showMenu(false); }}
      >
        <div className="pw-head">
          <div className="pw-tabs" role="tablist" aria-label="Lists" onKeyDown={onTabsKey}>
            <button type="button" className="pw-tab" role="tab" id="pw-tab-notes" aria-controls="pw-pane-notes" aria-selected={q ? 'false' : 'true'} tabIndex={q ? -1 : 0} ref={tabNotes} onClick={() => selectTab('notes', true)}>
              {`To decide (${v.rows.length})`}
            </button>
            <button type="button" className="pw-tab" role="tab" id="pw-tab-qs" aria-controls="pw-pane-qs" aria-selected={q ? 'true' : 'false'} tabIndex={q ? 0 : -1} ref={tabQs} onClick={() => selectTab('qs', true)}>
              {`Questions (${v.qs.length})`}
              {v.nNew ? <span className="pw-dot" aria-label={plural(v.nNew, 'new reply', 'new replies')} /> : null}
            </button>
          </div>
          <button type="button" className="pw-more" aria-haspopup="menu" aria-expanded={menu ? 'true' : 'false'} aria-label="More" hidden={!v.canClear} ref={more} onClick={() => showMenu(!menu)}>⋯</button>
          <button type="button" className="pw-close" aria-label="Close" ref={closeBtn} onClick={() => closePanel(true)}>×</button>
          <div className="pw-menu" role="menu" aria-label="More" hidden={!menu} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); showMenu(false, true); } }}>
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
          <ul className="pw-list" aria-labelledby="pw-title" hidden={!v.rows.length} ref={list} {...track('notes')}>
            {v.rows.map((r) => <LeftRow key={r.id} row={r} onPick={pick} />)}
          </ul>
          <p className="pw-empty" hidden={!!v.rows.length}>Every note has a verdict or an answer, and the cases of every requirement rated Look are checked.</p>
        </div>
        {/* the questions */}
        <div className="pw-pane" role="tabpanel" id="pw-pane-qs" aria-labelledby="pw-tab-qs" hidden={!q}>
          <p className="pw-title" id="pw-qtitle">{v.qTitle}</p>
          <ul className="pw-list" aria-labelledby="pw-qtitle" hidden={!v.qs.length} ref={qList} {...track('qs')}>
            {v.qs.map((x) => (
              <li key={x.q.id}>
                <button type="button" className={`pw-item pw-q pw-q-${x.st}`} data-id={x.q.id} data-target={x.target} onClick={() => pickQuestion(x.target)}>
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
          <p className="pw-empty" hidden={!!v.qs.length}>No questions asked yet. Use Ask on any item.</p>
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
      <button type="button" className="pw-pill" aria-expanded={open ? 'true' : 'false'} aria-controls="pw-panel" aria-label={v.pillLabel || undefined} ref={pill} onClick={() => { if (open) closePanel(true); else openPanel(); }}>
        <span className="pw-pill-row">
          <span className="pw-pill-text">{v.pillText}</span>
          <span className="pw-new" hidden={!v.nFresh}>{v.nFresh ? `${v.nFresh} new` : ''}</span>
          <span className="pw-flag" hidden={!v.notices}>{v.notices ? '!' : ''}</span>
          <span className="pw-offline" hidden={!off}>{conn.status === 'expired' ? 'Link expired' : 'Offline'}</span>
        </span>
        <span className="pw-bar" aria-hidden="true"><span className="pw-fill" style={{ width: v.fill }} /></span>
      </button>
    </div>
  );
}

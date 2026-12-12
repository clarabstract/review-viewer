// The review server's progress widget: a pill pinned bottom right that says
// how many are left to decide, and opens into two lists: what is still to
// decide, and every question asked. On every page the server serves, never
// in a static copy or on the error page.
//
// It takes over the progress line review-client.js puts under the page's
// header (hidden while the widget is there, so the count shows once) and
// keeps what that line carried: the open-only filter, waiting questions,
// stale entries and problems. "To decide" counts the notes with no verdict
// (an unresolved one with no answer) and no planner `outcome`, and the high
// requirements whose cases aren't marked reviewed. Other requirements' cases
// are never waited on.
//
// Questions: a reply is "new" until its thread is opened, by the same rule
// and the same record as item-actions.js (window.itemActions, a plain script
// for now, read through `actions()` below): kept by the server for the
// reviewer, so every device agrees. item-actions.js also opens an item's
// thread when a question row is chosen. "Mark all as read" sits under the
// panel's "more" menu, since nothing has to be cleared per device.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useConnection } from '../live/hooks.jsx';
import { Refs } from './GitRefs.jsx';
import { wordsOf } from './words.mjs';

const KIND = { choice: 'Choice', inferred: 'Inferred', provisional: 'Provisional', unresolved: 'Unresolved', 'left-out': 'Left out' };
const RANK = { high: 0, normal: 1, low: 2 };
const STATE = { new: 'New reply', waiting: 'Waiting', answered: 'Answered' };
const tid = (e) => (e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
const settled = (a) => Boolean(a && (a.verdict || a.answer || a.outcome));
const rank = (n) => (Object.prototype.hasOwnProperty.call(RANK, n.level) ? RANK[n.level] : 1);
// a reference as a reader knows the thing, without the path to it (shortRef in util.mjs)
function shortOn(on) {
  if (on === 'solution-spec') return 'the whole plan';
  return String(on || '').replace(/(?:solution-spec\.(?:components|connections|constraints|no-gos)\.|requirements\.|solution-spec\.)/g, '');
}

// What item-actions.js offers the widget, while it is a plain script:
// isNew(q), newOutcomes(), markAllSeen(), open(target, opener, returnTo).
function actions() {
  const ia = window.itemActions;
  return {
    isNew: ia && ia.isNew,
    newOutcomes: ia && ia.newOutcomes,
    markAllSeen: ia && ia.markAllSeen,
    open: ia && ia.open,
  };
}

// a waiting question: who is answering it, as the server's state says
function answeringText(q, words) {
  if (q.answering === 'watcher') return `the ${words.agent} is answering`;
  if (q.answering === 'waking') return `waking the ${words.agent}`;
  if (q.wakeFailed) return "couldn't be answered automatically; queued for the next session";
  return '';
}

// The high items that have cases, in page order. The page says which they
// are (data-attention) and how many cases each has (data-cases).
function caseItems(state) {
  return (state.items || []).map((it) => {
    const node = document.getElementById(it.dom);
    if (!node || node.getAttribute('data-attention') !== 'high' || !node.hasAttribute('data-cases')) return null;
    const n = parseInt(node.getAttribute('data-cases'), 10) || 0;
    return n > 0 ? { on: it.on, dom: it.dom, key: it.dom.replace(/^requirement-/, ''), n } : null;
  }).filter(Boolean);
}

function labelsOf(state) {
  const labels = {}; // target id -> what it is, for a question row
  for (const n of state.notes || []) labels[`note:${n.note}`] = `${KIND[n.kind] || n.kind}: ${n.name || n.note}`;
  for (const it of state.items || []) labels[`on:${it.on}`] = shortOn(it.on);
  for (const f of state.findings || []) labels[`finding:${f.finding}`] = `finding: ${f.name || f.finding}`;
  for (const w of state.walkthrough || []) labels[`at:${w.at}`] = w.block ? w.name : w.at === 'summary' ? 'the summary' : `section: ${w.name}`;
  return labels;
}

// Everything the widget shows, from the state and what item-actions knows.
function viewOf(state, ia, words) {
  const labels = labelsOf(state);
  const answers = {};
  for (const e of state.answers || []) if (e && typeof e === 'object') answers[tid(e)] = e;

  // notes to decide
  const notes = state.notes || [];
  const open = notes
    .map((n, i) => ({ n, i }))
    .filter((x) => !settled(answers[`note:${x.n.note}`]))
    .sort((a, b) => rank(a.n) - rank(b.n) || a.i - b.i)
    .map((x) => x.n);
  const cases = caseItems(state);
  // a tick made before the cases changed doesn't count (the server says so with casesChanged)
  const unread = cases.filter((c) => { const a = answers[`on:${c.on}`] || {}; c.again = Boolean(a.casesChanged); return a.cases !== 'reviewed' || c.again; });
  // high notes, then the cases (all high), then the other notes
  const first = open.filter((n) => n.level === 'high');
  // lists of findings (sections that take a verdict) not yet approved come first
  const lists = (state.findings || []).length ? (state.walkthrough || []).filter((w) => (w.accepts || []).indexOf('verdict') >= 0 && w.dom) : [];
  const unapproved = lists.filter((w) => !settled(answers[`at:${w.at}`])).map((w) => ({ approve: w }));
  const rows = unapproved.concat(first, unread, open.slice(first.length));
  const total = notes.length + cases.length + lists.length;
  const highOpen = first.length + unread.length;

  // questions: waiting or with an unread reply first, then the rest, each in the order asked
  // (the same rule and record as item-actions.js: the server's, in state.seen, used when it isn't there)
  const seen = state.seen || {};
  const isNew = ia.isNew || ((q) => Boolean(q && q.status === 'answered' && q.replyHtml) && seen[q.id] !== (q.replied || 'yes'));
  const gone = {};
  for (const s of (state.stale || {}).questions || []) gone[s.id] = true;
  const qs = (state.questions || []).filter((q) => q && typeof q === 'object' && q.id).map((q, i) => {
    const st = isNew(q) ? 'new' : q.status !== 'answered' ? 'waiting' : 'answered';
    return { q, i, st, group: st === 'new' ? 0 : st === 'waiting' ? 1 : 2 };
  });
  qs.sort((a, b) => a.group - b.group || a.i - b.i);
  const nNew = qs.filter((x) => x.st === 'new').length;
  // what the page marks new: replies, and outcomes on comments and notes (in no list here)
  const nOut = ia.newOutcomes ? ia.newOutcomes() : 0;
  const nFresh = nNew + nOut;
  const nWait = qs.filter((x) => x.st === 'waiting').length;
  for (const x of qs) {
    x.target = tid(x.q);
    x.on = labels[x.target] || (gone[x.q.id] ? `something no longer in the ${words.work}` : shortOn(x.target.replace(/^\w+:/, '')));
    const text = String(x.q.text || '').replace(/\s+/g, ' ').trim();
    x.text = text.length > 140 ? `${text.slice(0, 137)}…` : text;
  }

  const st = state.stale || {};
  const stale = (st.answers || []).length + (st.questions || []).length;
  const problems = state.problems || [];
  const pillText = rows.length ? `${rows.length} left to decide` : 'All decided';
  return {
    rows,
    findings: (state.findings || []).length,
    pillText,
    fill: `${total ? Math.round(((total - rows.length) / total) * 100) : 100}%`,
    title: rows.length ? `${rows.length} still to decide${highOpen ? `, ${highOpen} to review` : ''}` : 'Nothing left to decide',
    qs,
    nNew,
    nFresh,
    qTitle: qs.length ? [nWait ? `${nWait} waiting` : '', nNew ? plural(nNew, 'new reply', 'new replies') : '', `${qs.length - nWait - nNew} answered`].filter(Boolean).join(' · ') : 'Questions',
    stale: stale ? { n: stale, answers: st.answers || [], questions: st.questions || [] } : null,
    problems,
    // the pill's flag is for problems only: entries left behind by a plan revision are normal, and the fold lists them
    notices: problems.length,
    canClear: Boolean(nFresh && ia.markAllSeen),
    pillLabel: pillText
      + (nNew ? `, ${plural(nNew, 'new reply', 'new replies')}` : '')
      + (nOut ? `, ${plural(nOut, 'new outcome')}` : '')
      + (nWait ? `, ${plural(nWait, 'question')} waiting` : '')
      + (problems.length ? `, ${plural(problems.length, 'notice')}` : ''),
  };
}

function NoteRow({ n, findings, onPick }) {
  if (n.approve) {
    return (
      <li>
        <button type="button" className="pw-item" data-id={`approve:${n.approve.at}`} data-cases={n.approve.dom} onClick={onPick}>
          <span className="pw-meta"><span className="pw-kind">Findings</span></span>
          <span className="pw-name">{`Dismiss what isn’t a problem, then approve the list (${plural(findings, 'finding')})`}</span>
        </button>
      </li>
    );
  }
  if (n.dom && n.key) {
    return (
      <li>
        <button type="button" className="pw-item" data-id={`cases:${n.key}`} data-cases={n.dom} onClick={onPick}>
          <span className="pw-meta"><span className="pw-high">Review</span></span>
          <span className="pw-name">{`Read the ${plural(n.n, 'case')} of ${n.key}${n.again ? ' again: changed since reviewed' : ''}`}</span>
        </button>
      </li>
    );
  }
  return (
    <li>
      <button type="button" className="pw-item" data-id={n.note} data-key={n.note} onClick={onPick}>
        <span className="pw-meta">
          <span className="pw-kind">{KIND[n.kind] || n.kind}</span>
          {n.level === 'high' ? <span className="pw-high">Review</span> : null}
          {n.on ? <span className="pw-on">{`on ${shortOn(n.on)}`}</span> : null}
        </span>
        <span className="pw-name"><Refs text={n.name || n.note} control /></span>
      </button>
    </li>
  );
}

const rowKey = (n) => (n.approve ? `approve:${n.approve.at}` : n.dom && n.key ? `cases:${n.key}` : n.note);

// `footRef` is given the element at the end of the panel's foot, for a button of the page's own there.
export function ProgressWidget({ live, footRef }) {
  const words = wordsOf(window.REVIEW_SERVER);
  const conn = useConnection(live);
  const [state, setState] = useState(null);
  const [, setSeenTick] = useState(0);
  const [open, setOpenState] = useState(false);
  const [tab, setTab] = useState('notes');
  const [menu, setMenuState] = useState(false);
  const [away, setAway] = useState(false);
  const [openOnly, setOpenOnly] = useState(() => document.documentElement.classList.contains('rv-open-only'));
  const root = useRef(null);
  const pill = useRef(null);
  const closeBtn = useRef(null);
  const more = useRef(null);
  const allRead = useRef(null);
  const tabNotes = useRef(null);
  const tabQs = useRef(null);
  const list = useRef(null);
  const qList = useRef(null);
  const openRef = useRef(false);
  const menuRef = useRef(false);
  const counts = useRef({ fresh: 0 });
  const focused = useRef(null); // the list a row had focus in, to keep it there across a redraw
  const latest = useRef(null);

  const ia = actions();
  const view = state ? viewOf(state, ia, words) : null;
  latest.current = { state, view };
  if (view) counts.current = { fresh: view.nNew };

  function setMenu(on, refocus) {
    menuRef.current = on;
    flushSync(() => setMenuState(on));
    if (on) allRead.current.focus({ preventScroll: true });
    else if (refocus) more.current.focus({ preventScroll: true });
  }
  function selectTab(which, focus) {
    flushSync(() => setTab(which));
    if (focus) (which === 'qs' ? tabQs : tabNotes).current.focus({ preventScroll: true });
  }
  function openPanel() {
    // an unread reply is what the reader most likely came for
    openRef.current = true;
    let q = false;
    flushSync(() => {
      if (counts.current.fresh) setTab('qs');
      setOpenState(true);
    });
    q = tabQs.current.getAttribute('aria-selected') === 'true';
    const pane = root.current.querySelector(q ? '#pw-pane-qs' : '#pw-pane-notes');
    const first = pane.querySelector('.pw-item') || (q ? tabQs : tabNotes).current;
    first.focus({ preventScroll: true });
  }
  function closePanel(refocus) {
    if (!openRef.current) return;
    openRef.current = false;
    menuRef.current = false;
    flushSync(() => { setMenuState(false); setOpenState(false); });
    if (refocus) pill.current.focus({ preventScroll: true });
  }
  const closeRef = useRef(closePanel);
  closeRef.current = closePanel;

  // the state, a tick after it comes, so item-actions.js (told of it too) has taken it and what has been seen
  useEffect(() => {
    let last = live.state();
    const timers = [];
    const take = (s) => timers.push(setTimeout(() => setState(s), 0));
    if (last) take(last);
    const off = live.subscribe(() => {
      const s = live.state();
      if (s && s !== last) { last = s; take(s); }
    });
    const seen = () => setSeenTick((n) => n + 1);
    document.addEventListener('itemactions:seen', seen);
    const html = document.documentElement;
    html.classList.add('pw-on');
    const watch = new MutationObserver(() => setOpenOnly(html.classList.contains('rv-open-only')));
    watch.observe(html, { attributes: true, attributeFilter: ['class'] });
    return () => {
      off();
      timers.forEach(clearTimeout);
      document.removeEventListener('itemactions:seen', seen);
      html.classList.remove('pw-on');
      watch.disconnect();
    };
  }, [live]);

  // nothing to clear: the menu goes
  useLayoutEffect(() => {
    if (view && !view.canClear && menuRef.current) { menuRef.current = false; setMenuState(false); }
  });

  // a row that had focus keeps it across a redraw, or it goes to its list's first row (or close)
  useLayoutEffect(() => {
    const f = focused.current;
    if (!f) return;
    const ul = (f === 'qs' ? qList : list).current;
    const a = document.activeElement;
    if (!ul || (a && a !== document.body && a.isConnected)) return;
    focused.current = null;
    (ul.querySelector('.pw-item') || closeBtn.current).focus({ preventScroll: true });
  });

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && openRef.current) { e.preventDefault(); closeRef.current(true); }
    };
    // a click or tap anywhere else closes it
    const onDown = (e) => { if (openRef.current && root.current && !root.current.contains(e.target)) closeRef.current(false); };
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
      const isAway = up && typing();
      setAway(isAway);
      if (isAway) closeRef.current(false);
    }
    const onOut = () => setTimeout(placeAway, 0);
    document.addEventListener('focusin', placeAway);
    document.addEventListener('focusout', onOut);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', placeAway);
    placeAway();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('focusin', placeAway);
      document.removeEventListener('focusout', onOut);
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', placeAway);
    };
  }, []);

  // ---- Jumping ----
  function show(node, block, fold) {
    if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
    window.reviewPage.jumpTo(node, block, fold); // opens any fold around it; Back returns from here
    node.focus({ preventScroll: true });
    node.classList.remove('pw-flash');
    void node.offsetWidth;
    node.classList.add('pw-flash');
  }
  function cardFor(key) {
    const all = document.querySelectorAll(`[data-accepts][data-target="${CSS.escape(`note:${key}`)}"]`);
    const filtering = document.documentElement.classList.contains('rv-open-only');
    for (const a of all) {
      if (a.closest('template, [data-preview], [data-copy], [hidden]')) continue;
      if (filtering && a.closest('[data-rv-done]')) continue; // the filter hides it
      return a;
    }
    return null;
  }
  // where a target is on the page, when item-actions can't open its thread
  function placeOf(target) {
    const s = latest.current.state;
    const i = target.indexOf(':');
    const kind = target.slice(0, i);
    const v = target.slice(i + 1);
    if (kind === 'note') return cardFor(v);
    const hit = kind === 'on' ? (s.items || []).find((x) => x.on === v) : (s.walkthrough || []).find((w) => w.at === v);
    if (!hit) return null;
    return hit.dom ? document.getElementById(hit.dom) : hit.sel ? document.querySelector(hit.sel) : null;
  }
  const pickNote = (e) => {
    const b = e.currentTarget;
    const dom = b.getAttribute('data-cases');
    if (dom) {
      const req = document.getElementById(dom);
      closePanel(false);
      // the requirement at the top, with its cases open
      if (req) show(req, 'start', req.querySelector(':scope > [data-cases-fold]'));
      else pill.current.focus({ preventScroll: true });
      return;
    }
    const card = cardFor(b.getAttribute('data-key'));
    closePanel(false);
    if (card) show(card); else pill.current.focus({ preventScroll: true });
  };
  const pickQuestion = (target) => {
    closePanel(false);
    // a question on something since gone from the plan opens by the pill, to read
    const { open: openThread } = actions();
    if (openThread && openThread(target, null, pill.current)) return;
    const node = placeOf(target);
    if (node) show(node); else pill.current.focus({ preventScroll: true });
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
    const toQs = e.key === 'End' || (e.key !== 'Home' && document.activeElement === tabNotes.current);
    selectTab(toQs ? 'qs' : 'notes', true);
  };
  const track = (which) => ({
    onFocus: (e) => { if (e.target.classList.contains('pw-item')) focused.current = which; },
    onBlur: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) focused.current = null; },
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
        onPointerDownCapture={(e) => { if (menuRef.current && !e.target.closest('.pw-menu, .pw-more')) setMenu(false); }}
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
          <button type="button" className="pw-more" aria-haspopup="menu" aria-expanded={menu ? 'true' : 'false'} aria-label="More" hidden={!v.canClear} ref={more} onClick={() => setMenu(!menuRef.current)}>⋯</button>
          <button type="button" className="pw-close" aria-label="Close" ref={closeBtn} onClick={() => closePanel(true)}>×</button>
          <div className="pw-menu" role="menu" aria-label="More" hidden={!menu} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMenu(false, true); } }}>
            {/* read marks are the server's, per reviewer, so one clear shows on every device */}
            <button
              type="button"
              className="pw-menuitem pw-allread"
              role="menuitem"
              ref={allRead}
              onClick={() => {
                const { markAllSeen } = actions();
                if (markAllSeen) markAllSeen();
                setMenu(false, true);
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
            {v.rows.map((n) => <NoteRow key={rowKey(n)} n={n} findings={v.findings} onPick={pickNote} />)}
          </ul>
          <p className="pw-empty" hidden={!!v.rows.length}>Every note has a verdict or an answer, and the cases of every requirement rated Review are reviewed.</p>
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
          <button type="button" className="pw-filter" aria-pressed={openOnly ? 'true' : 'false'} onClick={() => document.documentElement.classList.toggle('rv-open-only')}>Show only what’s open</button>
          {/* what else the progress line carried */}
          <div className="pw-extra">
            {v.stale ? (
              <details className="pw-stale">
                <summary>{`${v.stale.n} saved ${v.stale.n === 1 ? 'entry points' : 'entries point'} at things no longer in the ${words.work}`}</summary>
                <ul>
                  {v.stale.answers.map((s, i) => <li key={`a${i}`}><Refs text={`Answer: ${s.reason}`} /></li>)}
                  {v.stale.questions.map((s, i) => <li key={`q${i}`}><Refs text={`Question ${s.id}: ${s.reason}`} /></li>)}
                </ul>
              </details>
            ) : null}
            {v.problems.map((p, i) => <p className="pw-problem" key={i}><Refs text={p} /></p>)}
          </div>
          {footRef ? <span data-rv-mount="" ref={footRef} /> : null}
        </div>
      </div>
      <button type="button" className="pw-pill" aria-expanded={open ? 'true' : 'false'} aria-controls="pw-panel" aria-label={v.pillLabel || undefined} ref={pill} onClick={() => { if (openRef.current) closePanel(true); else openPanel(); }}>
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

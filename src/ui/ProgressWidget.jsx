// The review server's progress widget: a pill pinned bottom right that says
// how many are left to decide, and opens into two lists: what is still to
// decide, and every question asked. On every page the server serves, never
// in a static copy or on the error page.
//
// It takes over the progress line the note controls put under the page's
// header (hidden while the widget is there, so the count shows once) and
// keeps what that line carried: the open-only filter, waiting questions,
// stale entries and problems. "To decide" counts the notes with no verdict
// (an unresolved one with no answer) and no planner `outcome`, and the high
// requirements whose cases aren't marked reviewed. Other requirements' cases
// are never waited on.
//
// Questions: a reply is "new" until its thread is opened, by the same rule
// and the same record as the item actions (review-index.mjs, over the
// review in the Apollo cache): kept by the server for the reviewer, so every
// device agrees. The item actions also open an item's thread when a question row is
// chosen. "Mark all as read" sits under the panel's "more" menu, since
// nothing has to be cleared per device.

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Icon } from '../doc/icons.jsx';
import { useLive } from '../live/live-context.mjs';
import { Refs } from './GitRefs.jsx';
import { allMarks } from './review-index.mjs';
import { useReviewShared } from './ReviewShared.jsx';
import { STATE_LABEL, isSkip, stateOf } from './item-state.mjs';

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

// Everything the widget shows, from the review and what has been read (review-index.mjs).
function viewOf(state, index, words) {
  const labels = labelsOf(state);
  const answers = {};
  for (const e of state.answers || []) if (e && typeof e === 'object') answers[e.target || tid(e)] = e;

  // notes to decide
  const notes = state.notes || [];
  const open = notes
    .map((n, i) => ({ n, i }))
    // a note rated Skip goes ahead without her: not waiting, not counted (she can still open and decide it)
    .filter((x) => !isSkip(x.n) && !settled(answers[`note:${x.n.note}`]))
    .sort((a, b) => rank(a.n) - rank(b.n) || a.i - b.i)
    .map((x) => x.n);
  const cases = caseItems(state);
  // a tick made before the cases changed doesn't count (the server says so with casesChanged)
  const unread = cases.filter((c) => { const a = answers[`on:${c.on}`] || {}; c.again = Boolean(a.casesChanged); return a.cases !== 'reviewed' || c.again; });
  // high notes, then the cases (all high), then the other notes
  const first = open.filter((n) => n.level === 'high');
  // lists of findings (sections that take a verdict) not yet approved come first
  // fixed and moot findings wait for nothing; a list with none open needs no approval
  const openFindings = (state.findings || []).filter((f) => stateOf(`finding:${f.finding}`, answers) === 'open').length;
  const lists = openFindings ? (state.walkthrough || []).filter((w) => (w.accepts || []).indexOf('verdict') >= 0 && w.dom) : [];
  const unapproved = lists.filter((w) => !settled(answers[`at:${w.at}`])).map((w) => ({ approve: w }));
  const rows = unapproved.concat(first, unread, open.slice(first.length));
  const total = notes.filter((n) => !isSkip(n)).length + cases.length + lists.length;
  const highOpen = first.length + unread.length;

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
  const pillText = rows.length ? `${rows.length} left to decide` : 'All decided';
  return {
    rows,
    findings: openFindings,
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
    canClear: Boolean(nFresh),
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
export function ProgressWidget({ footRef }) {
  const shared = useReviewShared();
  const { index } = shared;
  const words = index ? index.words : null;
  const conn = useLive().connection;
  const state = index ? index.review : null;
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('notes');
  const [menu, setMenu] = useState(false);
  const [away, setAway] = useState(false);
  const [openOnly, setOpenOnly] = useState(() => document.documentElement.classList.contains('rv-open-only'));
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

  const view = state ? viewOf(state, index, words) : null;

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
    flushSync(() => {
      if (view && view.nNew) setTab('qs');
      setOpen(true);
    });
    const q = tabQs.current.getAttribute('aria-selected') === 'true';
    const pane = root.current.querySelector(q ? '#pw-pane-qs' : '#pw-pane-notes');
    const first = pane.querySelector('.pw-item') || (q ? tabQs : tabNotes).current;
    first.focus({ preventScroll: true });
  }
  function closePanel(refocus) {
    if (root.current.querySelector('.pw-panel').hidden) return;
    flushSync(() => { setMenu(false); setOpen(false); });
    if (refocus) pill.current.focus({ preventScroll: true });
  }

  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('pw-on');
    const watch = new MutationObserver(() => setOpenOnly(html.classList.contains('rv-open-only')));
    watch.observe(html, { attributes: true, attributeFilter: ['class'] });
    return () => {
      html.classList.remove('pw-on');
      watch.disconnect();
    };
  }, []);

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
  const dialogOpen = () => Boolean(document.querySelector('dialog[open]'));
  const onKey = useEffectEvent((e) => {
    if (e.key === 'Escape' && open && !dialogOpen()) { e.preventDefault(); closePanel(true); }
  });
  // a click or tap anywhere else closes it
  const onDown = useEffectEvent((e) => { if (open && root.current && !root.current.contains(e.target) && !dialogOpen()) closePanel(false); });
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
  // where a target is on the page, when the item actions can't open its thread
  function placeOf(target) {
    const s = state;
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
    if (shared.openThread(target, null, pill.current)) return;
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

// ---- Where each item stands, on the page itself ----
// The same reckoning as the widget's (item-state.mjs): the count in the
// page's header (data-left-count), the state of each row of a list that
// names items (data-state-of) and that list's count of those still open
// (data-open-count), and a state icon on each card that has something to
// decide (a note, a finding, a requirement whose cases are to be reviewed).

const SKIP_COPIES = 'template, [data-preview], [data-copy]';
const listOfFinding = (node) => {
  const s = node && node.closest('[data-accepts][data-accepts~="verdict"][data-target^="at:"]');
  return s ? s.getAttribute('data-target') : null;
};

function StateIcon({ state }) {
  return (
    <>
      <Icon name={state} size={15} />
      <span className="doc-sr-only">{STATE_LABEL[state]}</span>
    </>
  );
}

export function ItemStates() {
  const { index } = useReviewShared();
  const state = index ? index.review : null;
  const [marks, setMarks] = useState({ rows: [], counts: [], cards: [], left: null });
  const [hosts] = useState(() => new WeakMap()); // a card's head -> the host of its state icon
  const view = state ? viewOf(state, index, index.words) : null;

  useLayoutEffect(() => {
    if (!state) return;
    const answers = index.answers;
    const cases = new Set(caseItems(state).map((c) => `on:${c.on}`));
    const approved = (at) => Boolean(at) && ((answers[at] || {}).verdict === 'accept');
    const anyApproved = (state.walkthrough || []).some((w) => (w.accepts || []).indexOf('verdict') >= 0 && approved(`at:${w.at}`));
    const skipped = new Set((state.notes || []).filter(isSkip).map((n) => `note:${n.note}`));
    const stateFor = (id, node) => stateOf(id, answers, { needsCases: cases.has(id), listApproved: node ? approved(listOfFinding(node)) : anyApproved, skip: skipped.has(id) });
    const rows = [];
    for (const el of document.querySelectorAll('[data-state-of]')) {
      if (el.closest(SKIP_COPIES)) continue;
      const st = stateFor(el.getAttribute('data-state-of'), null);
      el.setAttribute('data-state', st);
      const row = el.closest('[data-state-row]');
      if (row) row.setAttribute('data-state', st);
      rows.push({ el, st });
    }
    const counts = [];
    for (const el of document.querySelectorAll('[data-open-count]')) {
      if (el.closest(SKIP_COPIES)) continue;
      // the server drew the whole count; from here it says how many are open
      if (!el.hasAttribute('data-open-drawn')) { el.textContent = ''; el.setAttribute('data-open-drawn', ''); }
      const list = el.closest('.doc-callout, .doc-list');
      // rows rated Skip wait for nothing, so they are neither open nor in the total
      const all = list ? [...list.querySelectorAll('[data-state-row]')].filter((r) => r.getAttribute('data-state') !== 'skip') : [];
      counts.push({ el, open: all.filter((r) => r.getAttribute('data-state') === 'open').length, total: all.length });
    }
    const cards = [];
    for (const node of document.querySelectorAll('[data-accepts][data-target]')) {
      if (node.closest(SKIP_COPIES)) continue;
      const id = node.getAttribute('data-target');
      if (!/^(note|finding):/.test(id) && !cases.has(id)) continue;
      const head = node.querySelector(':scope > [data-target-head]') || (node.hasAttribute('data-target-head') ? node : null);
      if (!head) continue;
      let host = hosts.get(head);
      if (!host || host.parentNode !== head) {
        for (const old of head.querySelectorAll(':scope > [data-state-host]')) old.remove();
        host = document.createElement('span');
        host.setAttribute('data-rv-mount', '');
        host.setAttribute('data-state-host', '');
        head.insertBefore(host, head.firstChild);
        hosts.set(head, host);
      }
      cards.push({ host, st: stateFor(id, node) });
    }
    // a line about notes still to decide (doc.summaryLive): counts those not rated Skip and not decided
    for (const el of document.querySelectorAll('[data-live-left]')) {
      const lvl = new Map((state.notes || []).map((n) => [`note:${n.note}`, n]));
      const n = (el.getAttribute('data-targets') || '').split(' ').filter((t) => lvl.has(t) && !isSkip(lvl.get(t)) && !settled(answers[t])).length;
      el.hidden = !n;
      el.textContent = n ? (el.getAttribute(n === 1 ? 'data-one' : 'data-many') || '').replace('{n}', String(n)) : '';
    }
    const left = document.querySelector('[data-left-count]');
    setMarks({ rows, counts, cards, left });
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!view) return null;
  const done = !view.rows.length;
  if (marks.left) { if (done) marks.left.setAttribute('data-done', ''); else marks.left.removeAttribute('data-done'); }
  return (
    <>
      {marks.left ? createPortal(<>{done ? <Icon name="decided" /> : null}{view.pillText}</>, marks.left) : null}
      {marks.rows.map((r, i) => createPortal(<StateIcon state={r.st} />, r.el, `row${i}`))}
      {marks.cards.map((c, i) => createPortal(<span className="doc-state doc-card-state" data-state={c.st} title={STATE_LABEL[c.st]}><StateIcon state={c.st} /></span>, c.host, `card${i}`))}
      {marks.counts.map((c, i) => createPortal(c.open ? `${c.open} of ${c.total} left` : <><Icon name="decided" />{' all decided'}</>, c.el, `count${i}`))}
    </>
  );
}

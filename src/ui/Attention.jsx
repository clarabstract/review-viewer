// The level pill and factor popup (attention ratings; see attention.mjs).
// It finds rated targets by the page's markers alone (data-target,
// data-target-head) and keeps their data-attention in step with the rating
// the server sends in its state (`attention`, read from the Apollo cache with
// useReview). A correctable factor changed in the popup is sent with
// setFactor, which saves it and re-rates the item: its answer carries the new
// rating, which the cache takes in place. "Already decided" set to yes asks
// where it was said (findDecision), takes the reviewer's pick (actOnProposal)
// or their own words (sayDecision).
//
// A page may draw a level of its own on a target (data-level-mark), one
// nobody rated: a planner note nobody has rated yet. On a rated target the
// pill replaces it. Elsewhere it becomes a button for the same popup: the
// rating of the item the target is about (data-about="on:...") when that is
// rated, else a line saying there is none.
//
// Each pill is drawn into a host of its own put first in the target's head.
// The page copies cards into place and into previews: a copy in place gets a
// pill of its own at the next state; one in a preview keeps the copied pill,
// which still opens the popup (one listener on the document serves them all).

import { useMutation } from '@apollo/client/react';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { doc } from '../client/apollo.mjs';
import { ACT_ON_PROPOSAL, FIND_DECISION, SAY_DECISION, SET_FACTOR } from '../client/documents.mjs';
import { errorText } from './error-text.mjs';
import { useSendKeys } from './review-saves.mjs';
import { Html, Refs } from './GitRefs.jsx';
import { useReview } from './LiveRoot.jsx';
import { Icon } from '../doc/icons.jsx';

const LABEL = { review: 'Look', maybe: 'Maybe', skip: 'Skip' };
const FACTORS = [
  { key: 'decided', name: 'Already decided', values: ['yes', 'partly', 'no'] },
  { key: 'uncertainty', name: 'Agent uncertainty', values: ['high', 'medium', 'low'] },
  { key: 'impact', name: 'Impact', values: ['high', 'medium', 'low'] },
  { key: 'leverage', name: 'Reviewer leverage', values: ['high', 'medium', 'low'] },
];
const TARGET = '[data-accepts][data-target]';

const skip = (node) => node.closest('[data-preview], template, [data-copy]');
const targetsFor = (id) => [...document.querySelectorAll(TARGET)].filter((n) => n.getAttribute('data-target') === id && !skip(n));
function headOf(node) {
  if (node.hasAttribute('data-target-head')) return node;
  return node.querySelector(':scope > [data-target-head]') || node;
}
function routeText(route) {
  if (!route || route === 'reviewer') return 'Reviewer';
  return route.indexOf('specialist:') === 0 ? `Specialist: ${route.slice(11)}` : route;
}
const levelText = (level) => LABEL[level] || level;

// Where the item stands with its specialist (specialistState in attention.mjs).
function specialistText(ss) {
  const name = `The ${ss.specialist ? `${ss.specialist} ` : ''}specialist`;
  const on = ss.date ? ` (${ss.date})` : '';
  return {
    waiting: `${name} hasn’t reviewed this yet, or their review isn’t recorded.`,
    'needs-approval': `${name} has reviewed this${on}. Their decision is waiting for your approval.`,
    'cant-decide': `${name} reviewed this${on} but couldn’t decide, so it’s yours to decide.`,
    decided: `${name} reviewed and decided this${on}. Nothing to approve.`,
    agreed: `${name} reviewed this${on} and agrees with your decision.`,
  }[ss.state] || '';
}

const qTarget = (q) => (q.note != null ? `note:${q.note}` : q.finding != null ? `finding:${q.finding}` : q.at != null ? `at:${q.at}` : `on:${q.on}`);
// the latest find-decision question on the item (on any of its targets)
function findQuestion(items, questions, id) {
  const v = items[id];
  const ids = [id];
  if (v) for (const k of Object.keys(items)) if (items[k].ref === v.ref && ids.indexOf(k) < 0) ids.push(k);
  let found = null;
  for (const q of questions) if (q && q.kind === 'find-decision' && ids.indexOf(qTarget(q)) >= 0) found = q;
  return found;
}

function makeHost(tag = 'span') {
  const n = document.createElement(tag);
  n.setAttribute('data-rv-mount', '');
  return n;
}

// A level mark: hidden where the pill says the rating, else a button.
function dressMark(m, items) {
  const t = m.closest(TARGET);
  if (!t || skip(m)) return;
  m.style.display = items[t.getAttribute('data-target')] ? 'none' : '';
  if (m.tagName === 'BUTTON') return;
  const b = document.createElement('button');
  b.setAttribute('type', 'button');
  b.setAttribute('aria-haspopup', 'dialog');
  b.setAttribute('aria-expanded', 'false');
  b.setAttribute('title', `Attention: ${m.textContent}. Click for why.`);
  for (const a of m.attributes) b.setAttribute(a.name, a.value);
  b.classList.add('rv-att-mark');
  b.textContent = m.textContent;
  m.parentNode.replaceChild(b, m);
}

// The rating as a chip: an eye (eye-off for Skip), its word, and an info
// mark that says there is a why behind it (a phone has no tooltip).
function Pill({ level }) {
  return (
    <button type="button" className="rv-att-pill" aria-haspopup="dialog" data-level={level || ''} title={`Attention: ${levelText(level)}. Click for why.`}>
      <Icon name={level === 'skip' ? 'skip' : 'review'} size={13} />
      <span>{levelText(level) || '?'}</span>
      <Icon name="info" size={12} className="rv-icon rv-att-info" />
    </button>
  );
}

function Factor({ f, id, v, editable, finding, act }) {
  const [status, setStatus] = useState('');
  const [picked, setPicked] = useState(null); // the choice while it saves; the saved value takes over after
  const corr = v.corrections || {};
  const rated = v.factors[f.key] || {};
  let now = corr[f.key] || rated.value;
  if (f.key === 'decided' && finding && !v.decision) now = 'yes'; // looking for where they said it
  const value = editable ? (
    <select
      aria-label={f.name}
      value={picked == null ? now : picked}
      onChange={(e) => {
        const x = e.target.value;
        setPicked(x);
        // "already decided" to yes: find where the reviewer said it first;
        // it's recorded only once they confirm a quote or type the decision
        if (f.key === 'decided' && x === 'yes' && rated.value !== 'yes' && !v.decision) { act.startFinding(id, setStatus); setPicked(null); }
        else act.correct(id, f.key, x, setStatus).then(() => setPicked(null));
      }}
    >
      {f.values.map((x) => <option key={x} value={x}>{x + (x === rated.value && corr[f.key] ? ' (rater)' : '')}</option>)}
    </select>
  ) : <span className="rv-att-value">{now || '?'}</span>;
  const d = v.decision;
  return (
    <>
      <dt>{f.name}</dt>
      <dd>
        {value}
        {corr[f.key] && now === corr[f.key] ? <span className="rv-att-was">{` corrected from ${rated.value}`}</span> : null}
        <span className="rv-att-status" aria-live="polite">{status}</span>
        {rated.why ? <div className="rv-att-why"><Refs text={rated.why} /></div> : null}
        {f.key === 'decided' && d ? (
          <>
            <div className="rv-att-why">{`You decided it${d.how === 'typed' ? ', in your words here' : ''}${d.date ? `, ${d.date}` : ''}:`}</div>
            <blockquote className="rv-att-quote"><Refs text={d.quote} /></blockquote>
          </>
        ) : f.key === 'decided' && rated.origin ? (
          <>
            <div className="rv-att-why"><Refs text={`Origin: ${rated.origin}${rated.on ? `, on ${rated.on}` : ''}${rated.date ? `, ${rated.date}` : ''}`} /></div>
            {rated.quote ? <blockquote className="rv-att-quote"><Refs text={rated.quote} /></blockquote> : null}
          </>
        ) : null}
      </dd>
    </>
  );
}

// ---- "Already decided" set to yes: find where the reviewer said it ----
function FindPanel({ id, q, act }) {
  const [status, setStatus] = useState('');
  const [hint, setHint] = useState('');
  const [typed, setTyped] = useState('');
  const p = q && q.proposalView;
  const reply = (html) => <Html className="rv-att-reply" html={html} />; // rendered and escaped by the server, as in the thread view
  const statusEl = <span className="rv-att-status" aria-live="polite">{status}</span>;
  let found = null;
  if (!q) {
    found = <p>Asking where you said it…</p>;
  } else if (q.status !== 'answered') {
    found = <p>{q.wakeFailed ? 'Nobody could look for it: the answerer failed. Type the decision below instead.' : q.answering ? 'Looking for where you said it…' : 'Asked where you said it; waiting for an answer.'}</p>;
  } else if (p && p.status === 'open') {
    return (
      <section className="rv-att-find" aria-label="Where you decided it">
        <p className="rv-att-find-head">You say you already decided this.</p>
        {q.replyHtml ? reply(q.replyHtml) : null}
        <p>{`Found what may be your words${p.fields.date ? `, from ${p.fields.date}` : ''}:`}</p>
        <blockquote className="rv-att-quote"><Refs text={p.fields.quote} /></blockquote>
        <p>
          <button type="button" className="rv-att-btn rv-att-main" onClick={() => act.useQuote(id, q, 'use', setStatus)}>That’s it</button>
          {' '}
          <button type="button" className="rv-att-btn" onClick={() => act.useQuote(id, q, 'dismiss', setStatus)}>Not this</button>
          {statusEl}
        </p>
      </section>
    );
  } else {
    found = (
      <>
        {reply(q.replyHtml)}
        <p>
          <input value={hint} onChange={(e) => setHint(e.target.value)} type="text" className="rv-att-input" aria-label="Where you think you said it" placeholder="Where you think you said it" />
          {' '}
          <button type="button" className="rv-att-btn" onClick={() => { const h = hint.trim(); if (h) act.find(id, h, setStatus); }}>Look there</button>
        </p>
      </>
    );
  }
  return (
    <section className="rv-att-find" aria-label="Where you decided it">
      <p className="rv-att-find-head">You say you already decided this.</p>
      {found}
      <textarea value={typed} onChange={(e) => setTyped(e.target.value)} className="rv-att-input" rows={2} aria-label="The decision, in your words" placeholder="Or type the decision, in your words" />
      <p>
        <button type="button" className="rv-att-btn" onClick={() => { const t = typed.trim(); if (t) act.say(id, t, setStatus); }}>Save as decided</button>
        {' '}
        <button type="button" className="rv-att-btn" onClick={() => act.neverMind(id, q)}>Never mind: it wasn’t decided</button>
        {statusEl}
      </p>
    </section>
  );
}

// What the popup shows, kept while it is open; a different item starts clean (its key is the item).
function PopBody({ id, mark, att, items, questions, finding, putAside, act }) {
  const v = items[id];
  const why = mark ? `Marked ${mark} by whoever wrote it; the rater hasn’t rated it.` : '';
  const markLine = mark ? (
    <p className="rv-att-sr">
      {v ? `${why} It is about ${id.slice(id.lastIndexOf('.') + 1).replace(/^on:/, '')}, rated below. Correcting a factor re-rates that.` : `${why} Nothing it is about has been rated, so there are no factors to show.`}
    </p>
  ) : null;
  if (!v) return markLine;
  const ss = v.specialistState;
  const editable = att.canCorrect ? att.correctable || [] : [];
  const fq = findQuestion(items, questions, id);
  return (
    <>
      {markLine}
      <p className="rv-att-head">
        <strong>{levelText(v.level)}</strong>
        {' '}
        <span className="rv-att-route">{ss && ss.state === 'needs-approval' ? 'Needs your approval' : routeText(v.route)}</span>
        {v.rated && v.rated.level !== v.level ? <span className="rv-att-was">{` rated ${levelText(v.rated.level)} before your corrections`}</span> : null}
      </p>
      {ss ? (
        <>
          <p className="rv-att-sr" data-specialist-state={ss.state}>{specialistText(ss)}</p>
          {ss.decision ? <p className="rv-att-sr"><Refs text={`Their decision: ${ss.decision}`} /></p> : null}
          {ss.why ? <p className="rv-att-sr rv-att-why"><Refs text={ss.why} /></p> : null}
        </>
      ) : null}
      <dl className="rv-att-factors">
        {FACTORS.map((f) => <Fragment key={f.key}><Factor f={f} id={id} v={v} editable={editable.indexOf(f.key) >= 0} finding={finding[id]} act={act} /></Fragment>)}
      </dl>
      {!v.decision && (finding[id] || (fq && !putAside[fq.id])) ? <FindPanel id={id} q={fq} act={act} /> : null}
      {!att.canCorrect ? <p className="rv-att-note">Read-only: correcting a factor needs the attention-rater skill, which this server could not load.</p> : null}
    </>
  );
}

export function Attention() {
  const review = useReview();
  const att = (review && review.attention) || null;
  const questions = (review && review.questions) || [];
  const items = useMemo(() => Object.fromEntries(((att && att.items) || []).map((r) => [r.target, r])), [att]);
  const [pills, setPills] = useState([]); // [{ host, level, key }]
  const [open, setOpen] = useState(null); // { id, pill, mark }: mark is the label of a level mark that isn't a rating
  const [draws, setDraws] = useState(0);
  const popRef = useRef(null);
  // "already decided" set to yes: the find panel for these targets is open,
  // and these find-decision questions were put aside with Never mind
  const [finding, setFinding] = useState({}); // target -> true
  const [putAside, setPutAside] = useState({}); // question id -> true
  const hosts = useRef(new Map()); // a target's head -> the host of its pill
  const keys = useRef(new WeakMap());
  const counter = useRef(0);
  const [popHost] = useState(() => makeHost('div'));
  const [setFactor] = useMutation(doc(SET_FACTOR));
  const [findDecision] = useMutation(doc(FIND_DECISION));
  const sendKeys = useSendKeys(); // a find asked again after "Not asked" goes with its first key
  const [sayDecision] = useMutation(doc(SAY_DECISION));
  const [actOnProposal] = useMutation(doc(ACT_ON_PROPOSAL));

  const redraw = () => setDraws((n) => n + 1);
  // the popup is on the page as soon as this returns: a click's next reader sees it
  const show = (o) => flushSync(() => { setOpen(o); redraw(); });
  function close(sync = true) {
    if (!open) return;
    open.pill.setAttribute('aria-expanded', 'false');
    if (sync) show(null);
    else { setOpen(null); redraw(); }
  }
  function toggle(id, pill, mark) {
    if (open && open.pill === pill) return close();
    close();
    pill.setAttribute('aria-expanded', 'true');
    return show({ id, pill, mark });
  }

  // the pills, the targets' data-attention and the marks, in step with the ratings
  useLayoutEffect(() => {
    const mine = new Set(hosts.current.values());
    // pills for targets no longer rated go, copied ones too
    for (const p of document.querySelectorAll('.rv-att-pill')) {
      const host = p.closest('[data-att-host]');
      if (host && mine.has(host)) continue;
      const t = p.closest(TARGET);
      if (!t || !items[t.getAttribute('data-target')]) (host || p).remove();
    }
    const used = new Set();
    const next = [];
    for (const id of Object.keys(items)) {
      for (const node of targetsFor(id)) {
        const page = items[id].page;
        if (page) node.setAttribute('data-attention', page); else node.removeAttribute('data-attention');
        const head = headOf(node);
        let host = hosts.current.get(head);
        if (!host || host.parentNode !== head) {
          // a copy of a target brings a copy of its pill, which nothing draws
          for (const old of head.querySelectorAll(':scope > [data-att-host], :scope > .rv-att-pill')) old.remove();
          host = makeHost();
          host.setAttribute('data-att-host', '');
          head.insertBefore(host, head.firstChild);
          hosts.current.set(head, host);
        }
        if (used.has(host)) continue;
        used.add(host);
        if (!keys.current.has(host)) keys.current.set(host, `pill${(counter.current += 1)}`);
        next.push({ host, level: items[id].level, key: keys.current.get(host) });
      }
    }
    for (const [head, host] of hosts.current) {
      if (!used.has(host)) { host.remove(); hosts.current.delete(head); }
    }
    for (const m of document.querySelectorAll('[data-level-mark]')) dressMark(m, items);
    setPills(next);
  }, [review]); // eslint-disable-line react-hooks/exhaustive-deps

  // a new state redraws the popup, or closes it when what it showed is gone
  useLayoutEffect(() => {
    if (!open) return;
    if (items[open.id] || open.mark) redraw(); else close(false);
  }, [review]); // eslint-disable-line react-hooks/exhaustive-deps

  // placed under its pill, or above it when it doesn't fit below; taller
  // than both, it goes on the roomier side and scrolls inside. Placed again
  // whenever it is drawn, since what it shows can change its height.
  useLayoutEffect(() => {
    if (!open || !popRef.current) return;
    const pop = popRef.current;
    const r = open.pill.getBoundingClientRect();
    const gap = 6;
    const margin = 8;
    const vh = window.innerHeight || document.documentElement.clientHeight;
    pop.style.maxHeight = '';
    pop.style.overflowY = '';
    const h = pop.offsetHeight;
    const below = vh - r.bottom - gap - margin;
    const above = r.top - gap - margin;
    let top;
    if (h <= below || below >= above) {
      top = r.bottom + gap;
      if (h > below) { pop.style.maxHeight = `${Math.max(120, below)}px`; pop.style.overflowY = 'auto'; }
    } else if (h <= above) {
      top = r.top - gap - h;
    } else {
      pop.style.maxHeight = `${Math.max(120, above)}px`;
      pop.style.overflowY = 'auto';
      top = r.top - gap - pop.offsetHeight;
    }
    pop.style.top = `${window.scrollY + top}px`;
    pop.style.left = `${Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - pop.offsetWidth - 8))}px`;
  }, [open, draws]);

  useEffect(() => {
    document.body.appendChild(popHost);
    return () => popHost.remove();
  }, [popHost]);

  // One listener for every pill and mark, not one on each: the page copies
  // cards into place and into previews, and a copied node keeps no listeners.
  // In the capture phase, so a click on one means nothing else to the page.
  // Drawn again whenever the popup opens or closes, so they see what is open.
  useLayoutEffect(() => {
    const onPill = (e) => {
      const b = e.target.closest && e.target.closest('.rv-att-pill, .rv-att-mark');
      const t = b && b.closest(TARGET);
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      if (b.classList.contains('rv-att-mark')) toggle(t.getAttribute('data-about') || t.getAttribute('data-target'), b, b.textContent);
      else toggle(t.getAttribute('data-target'), b);
    };
    const onClick = (e) => { if (open && !(popRef.current && popRef.current.contains(e.target))) close(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('click', onPill, true);
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onPill, true);
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k));
  const act = {
    // the answer carries the item's new rating, which the cache takes in place: the pill and the popup follow
    correct(id, factor, value, setStatus) {
      setStatus(' Saving…');
      const before = items[id] ? items[id].page : null;
      return setFactor({ variables: { target: id, factor, value } }).then((r) => {
        const rating = r && r.data && r.data.setFactor && r.data.setFactor.rating;
        // a new level regroups the page (folds, filters, counts): the server draws it so, and the page reloads in place
        if (rating && rating.page !== before) {
          setStatus(' Saved. Regrouping the page…');
          if (window.reviewPage && window.reviewPage.savePlace) window.reviewPage.savePlace();
          setTimeout(() => window.location.reload(), 400);
          return;
        }
        if (open && open.id === id) redraw();
      }, (err) => setStatus(` Not saved: ${errorText(err)}`));
    },
    find(id, hint, setStatus) {
      if (setStatus) setStatus(' Asking…');
      const what = `${id}|${hint || ''}`;
      return findDecision({ variables: { target: id, hint: hint || '', key: sendKeys.keyFor(what) } }).then(() => {
        sendKeys.done(what);
        if (setStatus) setStatus('');
      }, (err) => {
        if (setStatus) setStatus(` Not asked: ${errorText(err)}`);
      });
    },
    startFinding(id, setStatus) {
      setFinding((f) => ({ ...f, [id]: true }));
      if (!findQuestion(items, questions, id)) act.find(id, '', setStatus);
      redraw();
    },
    say(id, text, setStatus) {
      setStatus(' Saving…');
      sayDecision({ variables: { target: id, text } }).then(() => {
        setFinding((f) => without(f, id));
        setStatus('');
      }, (err) => setStatus(` Not saved: ${errorText(err)}`));
    },
    useQuote(id, q, action, setStatus) {
      setStatus(action === 'use' ? ' Saving…' : '');
      actOnProposal({ variables: { question: q.id, action, fp: q.proposalView.fp } }).then(() => {
        if (action === 'use') setFinding((f) => without(f, id));
        setStatus('');
      }, (err) => setStatus(` Not saved: ${errorText(err)}`));
    },
    neverMind(id, q) {
      setFinding((f) => without(f, id));
      if (q) setPutAside((o) => ({ ...o, [q.id]: true }));
      redraw();
    },
  };

  return (
    <>
      {pills.map((p) => createPortal(<Pill level={p.level} />, p.host, p.key))}
      {open ? createPortal(
        <div className="rv-att-pop" role="dialog" aria-label="Why this level" ref={popRef}>
          <PopBody key={open.id} id={open.id} mark={open.mark} att={att} items={items} questions={questions} finding={finding} putAside={putAside} act={act} />
        </div>,
        popHost,
      ) : null}
    </>
  );
}

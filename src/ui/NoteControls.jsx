// The review controls in the page itself, on every page the server serves
// (never a static copy or the error page): a note's verdict (Accept /
// Overrule) or, on an open question, its answer box; a finding's Dismiss and
// the Approve list of the section that lists findings; a requirement's
// "Cases reviewed" box and its missing cases; and the progress line near the
// top. Where they go comes from the server's state and the page's markers
// (README.md, "The page"); previews and copies of the page get none.
//
// Each set is drawn into a host of its own at the end of its target (after
// the heading, for a section). A requirement shown outside its own entry
// (a row in a component's card) gets the same controls as the entry, inside
// the fold that holds its cases. Both are drawn from the one saved answer.
// The page copies content into place and into previews: a copy of a host is
// dead markup, which is removed, and a copied note gets controls of its own.
//
// Buttons that send something are off while the server can't be reached; the
// text boxes stay editable, so nothing typed is lost. A box typed in but not
// saved keeps its text when the state comes back, and in the tab's drafts.

import { useEffect, useEffectEvent, useLayoutEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { isSendKey, keyHint } from '../live/keys.mjs';
import { useLive } from '../live/live-context.mjs';
import { errorText } from './error-text.mjs';
import { useSaveAnswer } from './review-saves.mjs';
import { useReviewShared } from './ReviewShared.jsx';
import { drafts, useSessionDraft } from './session-draft.mjs';
import { whyNot } from './words.mjs';
import { finishedFinding, isSkip, reviewedNow } from './item-state.mjs';

const SKIP = '[data-preview], template, [data-copy]';
const OURS = '[data-rv-mount], [data-rv-root], .ia-panel';
const HOSTS = '[data-rv-host]';
// on the DOM nodes: a host we made (its portal key), and the host a place has
const KEY = Symbol('rv-key');
const HOST = Symbol('rv-host');
const HOST_END = Symbol('rv-host-end');
let made = 0;

// what a target's element says an answer on it can hold (data-accepts)
const accepts = (node, field) => ` ${node.getAttribute('data-accepts') || ''} `.indexOf(` ${field} `) >= 0;
// A tick counts only for the cases as they read when it was made; the server says when they have changed since (casesChanged).
const changedText = (a) => (a.casesChanged === 'unrecorded'
  ? 'Marked reviewed before the page recorded what was read. Read the cases again, then tick the box.'
  : 'Changed since you marked the cases reviewed. Read them again, then tick the box.');
const toggleDone = (node, done) => { if (done) node.setAttribute('data-rv-done', ''); else node.removeAttribute('data-rv-done'); };
// the section whose Approve list covers a finding: the one it sits in
function listOf(node) {
  const s = node && node.closest('[data-accepts][data-accepts~="verdict"][data-target^="at:"]');
  return s ? s.getAttribute('data-target') : null;
}
function findingState(c, id, node) {
  const a = c.answer(id) || {};
  if (a.verdict === 'overrule') return { text: 'Dismissed', done: true };
  if (a.verdict === 'accept') return { text: 'Agreed', done: true };
  // fixed or moot, by its outcome: nothing left to decide, so nothing to dismiss
  const finished = finishedFinding(a);
  if (finished) return { text: finished === 'moot' ? 'Moot: nothing to decide' : 'Fixed: nothing to decide', done: true, finished };
  const list = listOf(node);
  if (list && (c.answer(list) || {}).verdict === 'accept') return { text: 'Agreed with the list', done: true };
  return { text: 'Agreed when you approve the list', done: false };
}
function makeHost() {
  const n = document.createElement('div');
  n.setAttribute('data-rv-mount', '');
  n.setAttribute('data-rv-host', '');
  n[KEY] = `rv${(made += 1)}`;
  return n;
}

// A labelled text box with a button. `onSave(text, status)` returns a
// promise of false when it wasn't saved (the text then stays, and nothing
// overwrites it). `saved`: what is saved there now, shown while nothing
// unsaved is typed. `draft`: the key it is kept under in the tab.
// `adopted`: goes up when the server recorded an entry the reviewer chose,
// which then replaces what was typed.
function TextBox({ off, label, button, onSave, saved = '', single = false, clear = false, draft, adopted = 0, className = '', answer = false }) {
  const [id] = useState(() => `rv-${Math.random().toString(36).slice(2)}`);
  const [kept, setKept, clearKept] = useSessionDraft(draft || null);
  const [value, setValue] = useState(() => kept || (clear ? '' : saved || ''));
  const [status, setStatus] = useState('');
  const [dirty, setDirty] = useState(Boolean(kept)); // typed and not saved
  const [sending, setSending] = useState(null); // the text on its way, so a second press doesn't send it twice
  const [box, setBox] = useState(null);
  // what is saved shows, unless something unsaved is typed or the box is in use
  useEffect(() => {
    if (clear || dirty || document.activeElement === box) return;
    setValue(saved || '');
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  // an entry the reviewer chose replaces what was typed or kept
  const [adoptedSeen, setAdoptedSeen] = useState(adopted);
  if (adopted !== adoptedSeen) {
    setAdoptedSeen(adopted);
    setDirty(false);
    if (!clear) setValue(saved || '');
  }
  function send() {
    if (off) { setStatus(off); return; }
    const text = value;
    if (sending === text) return;
    flushSync(() => setSending(text));
    Promise.resolve(onSave(text, setStatus)).then((keep) => {
      setSending(null);
      if (keep === false) { setDirty(true); return; }
      // typed on since (the tab holds what is in the box now): that is not saved yet
      const now = draft ? drafts.get(draft) : text;
      if (now && now !== text) return;
      setDirty(false);
      if (draft) clearKept();
      if (clear) setValue('');
    });
  }
  const Box = single ? 'input' : 'textarea';
  return (
    <div className={`rv-field${className ? ` ${className}` : ''}`}>
      <label htmlFor={id}>{label}</label>
      <Box
        id={id}
        className="rv-text"
        ref={setBox}
        type={single ? 'text' : undefined}
        rows={single ? undefined : 3}
        value={value}
        data-rv-answer={answer ? '' : undefined}
        onChange={(e) => {
          setValue(e.target.value);
          setDirty(true);
          setStatus(''); // "Saved" is about the text as it was
          if (draft) setKept(e.target.value);
        }}
        onKeyDown={(e) => {
          if (!isSendKey(e, single)) return;
          e.preventDefault();
          send(); // not the button: it is off while disconnected, and this says why
        }}
      />
      <div className="rv-row">
        <button type="button" className="rv-btn" disabled={off ? true : undefined} title={off || undefined} onClick={send}>{button}</button>
        <span className="rv-status" aria-live="polite">{status}</span>
        <span className="rv-hint">{keyHint(single, /^Send/.test(button) ? 'send' : 'save')}</span>
      </div>
    </div>
  );
}

// The controls for one target, and a failed save on it, with Retry.
function Wrap({ c, id, cls, children }) {
  const fail = c.fail(id);
  return (
    <div className={`rv ${cls}`} data-rv={id}>
      {children}
      {fail ? (
        <p className="rv-fail" role="alert">
          <span>{`Not saved: ${fail.message}. What you entered is kept. `}</span>
          <button type="button" className="rv-btn rv-small" onClick={() => fail.retry()}>Retry</button>
        </p>
      ) : null}
    </div>
  );
}
const Sender = ({ off, ...props }) => <button type="button" className="rv-btn" disabled={off ? true : undefined} title={off || undefined} {...props} />;

// A note takes an answer (when it asks a question) or a verdict.
function NoteBox({ c, off, node, id, answerable }) {
  const a = c.answer(id) || {};
  const [asking, setAsking] = useState(false); // Overrule pressed with no comment yet: its comment box shows
  useLayoutEffect(() => toggleDone(node, Boolean(a.verdict || a.answer)));
  if (answerable) {
    return (
      <Wrap c={c} id={id} cls="rv-note">
        <TextBox off={off} label="Your answer" button="Save answer" answer saved={a.answer} adopted={c.adopted(id)} draft={`${id}|answer`} onSave={(v, s) => c.save(id, { answer: v }, s)} />
      </Wrap>
    );
  }
  const verdict = (v) => {
    const now = c.answer(id) || {};
    const same = now.verdict === v;
    // an overrule says what instead: with no comment yet, nothing is saved until one is written in the box that opens
    if (v === 'overrule' && !same && !now.comment) { setAsking(true); return; }
    setAsking(false);
    c.save(id, { verdict: same ? '' : v }); // pressing it again takes the verdict back
  };
  const overrule = (text, status) => {
    const comment = text.trim();
    if (!comment) { status(' Say what to do instead first: an overrule needs it.'); return false; }
    return Promise.resolve(c.save(id, { verdict: 'overrule', comment }, status)).then((ok) => {
      if (ok === false) return false;
      setAsking(false);
      return ok;
    });
  };
  const skipped = isSkip((c.review.notes || []).find((n) => `note:${n.note}` === id)) && !a.verdict;
  return (
    <Wrap c={c} id={id} cls="rv-note">
      {skipped ? <p className="rv-skip" data-rv-skip="">Rated Skip: goes ahead as chosen unless you overrule it</p> : null}
      <div className="rv-row" role="group" aria-label="Verdict">
        <Sender off={off} data-verdict="accept" aria-pressed={String(a.verdict === 'accept')} onClick={(e) => verdict('accept', e.currentTarget)}>Accept</Sender>
        <Sender off={off} data-verdict="overrule" aria-pressed={String(a.verdict === 'overrule')} onClick={(e) => verdict('overrule', e.currentTarget)}>Overrule</Sender>
        <span className="rv-state" data-rv-state="" aria-live="polite">{a.verdict === 'accept' ? 'Accepted' : a.verdict === 'overrule' ? 'Overruled' : 'Not decided'}</span>
      </div>
      {asking && a.verdict !== 'overrule' ? (
        <div className="rv-overrule" data-rv-overrule="">
          <TextBox off={off} label="To overrule, say what to do instead" button="Overrule" clear draft={`${id}|overrule`} onSave={overrule} />
          <button type="button" className="rv-btn rv-small" onClick={() => setAsking(false)}>Cancel</button>
        </div>
      ) : null}
    </Wrap>
  );
}

// A finding is agreed unless the reviewer dismisses it: Dismiss records an
// overrule, and Approve list (on the section that lists the findings) agrees
// with every finding left undismissed. An accept saved on a finding itself
// (by a proposal, say) shows as agreed.
function FindingBox({ c, off, node, id }) {
  const a = c.answer(id) || {};
  const fs = findingState(c, id, node);
  useLayoutEffect(() => {
    toggleDone(node, fs.done);
    // a finished finding folds to its head and outcome (the page's CSS)
    if (fs.finished) node.setAttribute('data-rv-finished', fs.finished); else node.removeAttribute('data-rv-finished');
  });
  return (
    <Wrap c={c} id={id} cls="rv-finding">
      <div className="rv-row" role="group" aria-label="Finding">
        {/* pressing it again takes the dismissal back; a finished finding has nothing to dismiss */}
        <Sender off={off || (fs.finished ? 'Fixed or moot: there is nothing to dismiss' : '')} data-verdict="overrule" aria-pressed={String(a.verdict === 'overrule')} onClick={() => c.save(id, { verdict: (c.answer(id) || {}).verdict === 'overrule' ? '' : 'overrule' })}>Dismiss</Sender>
        <span className="rv-state" data-rv-state="" aria-live="polite">{fs.text}</span>
      </div>
    </Wrap>
  );
}

// Approve list: one verdict on the section of findings.
function ApproveBox({ c, off, id }) {
  const a = c.answer(id) || {};
  return (
    <Wrap c={c} id={id} cls="rv-approve">
      <div className="rv-row" role="group" aria-label="The list">
        <Sender off={off} data-verdict="accept" aria-pressed={String(a.verdict === 'accept')} onClick={() => c.save(id, { verdict: (c.answer(id) || {}).verdict === 'accept' ? '' : 'accept' })}>Approve list</Sender>
        <span className="rv-state" data-rv-state="" aria-live="polite">{a.verdict === 'accept' ? 'Approved: every finding not dismissed is agreed' : 'Not approved yet'}</span>
      </div>
    </Wrap>
  );
}

// Cases are reviewed up front only for a high requirement, so only it gets
// the box to tick and the one for a missing case. What was saved on another
// (it may have been high then) is still shown.
function ReqBox({ c, off, node, id, high, embedded }) {
  const a = c.answer(id) || {};
  // what the open-only filter hides: only its own entry, as an embedded row keeps its cases on show
  useLayoutEffect(() => { if (!embedded) toggleDone(node, reviewedNow(a)); });
  const remove = (i) => {
    const list = ((c.answer(id) || {}).missing || []).slice();
    list.splice(i, 1);
    c.save(id, { missing: list });
  };
  const missing = (a.missing || []).map((m, i) => (
    // eslint-disable-next-line react/no-array-index-key
    <li key={`${i}:${m}`}>
      <span>{m}</span>
      {' '}
      <Sender off={off} className="rv-btn rv-small" aria-label={`Remove missing case: ${m}`} onClick={() => remove(i)}>remove</Sender>
    </li>
  ));
  const changed = <p className="rv-changed" data-rv-changed="" hidden={!a.casesChanged}>{changedText(a)}</p>;
  if (!high) {
    return (
      <Wrap c={c} id={id} cls="rv-req rv-req-routine">
        <p className="rv-reviewed" data-rv-reviewed="" hidden={!reviewedNow(a)}>Cases reviewed</p>
        {changed}
        <ul className="rv-missing" data-rv-missing="" aria-label="Missing cases">{missing}</ul>
      </Wrap>
    );
  }
  return (
    <Wrap c={c} id={id} cls="rv-req">
      {/* the label wraps the box, so the whole label is the touch target */}
      <div className="rv-row">
        <label className="rv-check">
          <input
            type="checkbox"
            data-rv-cases=""
            checked={reviewedNow(a)}
            disabled={off ? true : undefined}
            title={off || undefined}
            // a tick records the cases as the page shows them, so it says which version that is
            onChange={(e) => c.save(id, { cases: e.target.checked ? 'reviewed' : '', casesChanged: '' }, null, e.target.checked ? { seenVersion: c.pageVersion } : {})}
          />
          Cases reviewed
        </label>
      </div>
      {changed}
      <ul className="rv-missing" data-rv-missing="">{missing}</ul>
      {/* behind a disclosure, so thirty requirements don't show thirty empty boxes */}
      <details className="rv-more">
        <summary>add a missing case</summary>
        <TextBox
          off={off}
          label="Add a missing case"
          button="Add"
          single
          clear
          className="rv-add-case"
          draft={`${id}|missing`}
          onSave={(v, s) => (v.trim() ? c.save(id, { missing: ((c.answer(id) || {}).missing || []).concat([v.trim()]) }, s) : false)}
        />
      </details>
    </Wrap>
  );
}

// One line near the top: decisions so far, high ones first, and the filter.
// The progress widget takes its place where it is on the page.
function ProgressLine({ c }) {
  const [, redraw] = useState(0);
  const state = c.review;
  const words = c.words;
  // notes rated Skip go ahead without her: not in the counts
  const notes = (state.notes || []).filter((n) => !isSkip(n));
  const decided = (n) => { const a = c.answer(`note:${n.note}`) || {}; return Boolean(a.verdict || a.answer); };
  const high = notes.filter((n) => n.level === 'high');
  const waiting = (state.questions || []).filter((q) => q.status !== 'answered').length;
  const st = state.stale || {};
  const stale = (st.answers || []).length + (st.questions || []).length;
  let text = notes.length ? `${high.length ? `${high.filter(decided).length} of ${high.length} rated Review decided, ` : ''}${notes.filter(decided).length} of ${notes.length} notes in all` : '';
  const findings = state.findings || [];
  if (findings.length) {
    const dismissed = findings.filter((f) => (c.answer(`finding:${f.finding}`) || {}).verdict === 'overrule').length;
    const lists = (state.walkthrough || []).filter((w) => (w.accepts || []).indexOf('verdict') >= 0);
    const approved = lists.length && lists.every((w) => (c.answer(`at:${w.at}`) || {}).verdict === 'accept');
    text += `${text ? ' · ' : ''}${findings.length} finding${findings.length === 1 ? '' : 's'}${dismissed ? `, ${dismissed} dismissed` : ''}${approved ? ', list approved' : ', list not approved'}`;
  }
  if (waiting) text += `${text ? ' · ' : ''}${waiting} question${waiting === 1 ? '' : 's'} waiting`;
  const on = document.documentElement.classList.contains('rv-open-only');
  return (
    <div className="rv rv-progress">
      <span className="rv-progress-text">{text}</span>
      <button type="button" className="rv-btn" aria-pressed={String(on)} onClick={() => { document.documentElement.classList.toggle('rv-open-only'); redraw((n) => n + 1); }}>Show only what’s open</button>
      {stale ? (
        <details className="rv-stale">
          <summary>{`${stale} saved ${stale === 1 ? 'entry points' : 'entries point'} at things no longer in the ${words.work}`}</summary>
          <ul>
            {(st.answers || []).map((s, i) => <li key={`a${i}`}>{`Answer: ${s.reason}`}</li>)}
            {(st.questions || []).map((s, i) => <li key={`q${i}`}>{`Question ${s.id}: ${s.reason}`}</li>)}
          </ul>
        </details>
      ) : null}
      {(state.problems || []).map((pr, i) => <p className="rv-problem" key={i}>{pr}</p>)}
    </div>
  );
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x.host === b[i].host && x.kind === b[i].kind && x.high === b[i].high && x.answerable === b[i].answerable);

export function NoteControls() {
  const { index, adopted } = useReviewShared();
  const { connection, pageVersion } = useLive();
  const off = whyNot(connection);
  const saveAnswer = useSaveAnswer(index ? index.answers : {});
  const [fails, setFails] = useState({}); // target id -> { message, retry() } after a save that failed
  const [boxes, setBoxes] = useState([]); // [{ host, node, kind, id, key, ... }]
  const [line] = useState(() => {
    const n = makeHost();
    n.setAttribute('data-rv-progress', '');
    return n;
  });

  // Sends the whole entry for a target, with `change` applied: shown at
  // once, and back to what is really saved if it fails. `status(text)` says
  // how it went on the control it came from. Resolves to whether it was
  // saved; a failure is kept (fail(id)) with a way to retry it.
  function save(id, change, status, opts) {
    if (status) status('Saving…');
    return saveAnswer(id, change, opts).then(() => {
      setFails(({ [id]: _, ...rest }) => rest);
      if (status) status('Saved');
      return true;
    }, (err) => {
      const message = errorText(err);
      if (status) status(`Not saved: ${message}`);
      setFails((f) => ({ ...f, [id]: { message, retry: () => { setFails(({ [id]: _, ...rest }) => rest); return save(id, change, status, opts); } } }));
      return false;
    });
  }
  const c = index && {
    review: index.review,
    words: index.words,
    answer: index.answer,
    save,
    fail: (id) => fails[id] || null,
    adopted,
    // the version the page was drawn from, which a "cases reviewed" tick records
    pageVersion,
  };

  function scan() {
    if (!index) return;
    const state = index.review;
    // copies of a host, made with a card body or a preview, are dead markup
    for (const h of document.querySelectorAll(HOSTS)) if (!h[KEY]) h.remove();
    const next = [];
    const used = new Set();
    // `where`: the element the host goes in; `after`: put it after this child instead of at the end
    const want = (node, where, props, after = null, slot = HOST) => {
      let host = where[slot];
      if (host && used.has(host)) return;
      if (!host) {
        host = makeHost();
        where[slot] = host;
      }
      used.add(host);
      // at the end, but before the outcome under a note, which goes after its controls
      const out = after ? null : where.querySelector(':scope > [data-ia-outcome]');
      if (after ? host.previousSibling !== after : host.parentNode !== where || (out && host.nextSibling !== out)) {
        if (after) after.insertAdjacentElement('afterend', host); else where.insertBefore(host, out);
      }
      next.push({ host, node, key: host[KEY], ...props });
    };
    const notes = new Set((state.notes || []).map((n) => n.note));
    for (const aside of document.querySelectorAll('[data-accepts][data-target^="note:"]')) {
      if (aside.closest(SKIP)) continue;
      const key = aside.getAttribute('data-target').slice(5);
      if (notes.has(key)) want(aside, aside, { kind: 'note', id: `note:${key}`, answerable: accepts(aside, 'answer') });
    }
    const items = new Map((state.items || []).map((it) => [it.on, it]));
    for (const node of document.querySelectorAll('[data-accepts][data-accepts~="cases"][data-attention="high"][data-target^="on:"]')) {
      if (node.closest(SKIP)) continue;
      const on = node.getAttribute('data-target').slice(3);
      const it = items.get(on);
      const fold = node.querySelector(':scope > [data-cases-fold]');
      if (!it || node.id === it.dom || !fold) continue;
      want(node, fold, { kind: 'req', id: `on:${on}`, high: true, embedded: true });
    }
    for (const it of state.items || []) {
      const node = document.getElementById(it.dom);
      if (!node || node.closest(SKIP) || !accepts(node, 'cases')) continue;
      want(node, node, { kind: 'req', id: `on:${it.on}`, high: node.getAttribute('data-attention') === 'high', embedded: false });
    }
    for (const f of state.findings || []) {
      const node = document.getElementById(f.dom);
      if (node && !node.closest(SKIP)) want(node, node, { kind: 'finding', id: `finding:${f.finding}` });
    }
    // the sections that list findings: Approve list, right under the heading when they have one of their own
    const walk = new Set((state.walkthrough || []).map((w) => w.at));
    for (const node of document.querySelectorAll('[data-accepts][data-target^="at:"]')) {
      const at = node.getAttribute('data-target').slice(3);
      if (!walk.has(at) || node.closest(SKIP) || !accepts(node, 'verdict')) continue;
      const h = node.hasAttribute('data-target-head') ? null : node.querySelector(':scope > [data-target-head]');
      want(node, node, { kind: 'approve', id: `at:${at}` }, h);
      // and again at the end of the list, so the reviewer needn't scroll back up; the same box, from the same answer
      if (h) want(node, node, { kind: 'approve', id: `at:${at}` }, null, HOST_END);
    }
    // hosts no longer wanted go (the progress line's stays)
    const kept = used;
    for (const h of document.querySelectorAll(HOSTS)) if (h !== line && !kept.has(h)) h.remove();
    setBoxes((old) => (sameList(old, next) ? old : next));
    // "unreviewed" goes from a cases marker, wherever it is, once they are marked reviewed
    for (const mark of document.querySelectorAll('[data-case-state]')) {
      const host = mark.closest('[data-accepts][data-target^="on:"]');
      const target = host ? host.getAttribute('data-target') : '';
      const a = items.has(target.slice(3)) ? index.answer(target) || {} : {};
      mark.hidden = reviewedNow(a);
      mark.textContent = a.casesChanged ? ' · changed since reviewed' : ' · unreviewed';
    }
  }
  const rescan = useEffectEvent(scan);
  useLayoutEffect(() => scan(), [index]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // where the page says the progress line goes (data-progress-after), else at the top
    const anchor = document.querySelector('[data-progress-after]');
    if (anchor) anchor.insertAdjacentElement('afterend', line);
    else document.body.insertBefore(line, document.body.firstChild);
    // Lazily copied card bodies and previews copy the controls' markup without
    // their behaviour: copied notes get their own.
    let soon = false;
    const watch = new MutationObserver((records) => {
      if (soon) return;
      const added = records.some((r) => [...r.addedNodes].some((n) => n.nodeType === 1 && !n.closest(OURS)));
      if (!added) return;
      soon = true;
      requestAnimationFrame(() => { soon = false; rescan(); });
    });
    watch.observe(document.body, { childList: true, subtree: true });
    // On a phone the on-screen keyboard covers the bottom of the screen: once
    // it's up, scroll so the box being typed in and its button are above it.
    function keepInView() {
      const a = document.activeElement;
      const field = a && a.closest && a.closest('.rv .rv-field');
      if (!field) return;
      const vv = window.visualViewport;
      const r = field.getBoundingClientRect();
      const top = vv ? vv.offsetTop : 0;
      const bottom = top + (vv ? vv.height : window.innerHeight);
      if (r.bottom > bottom - 8) window.scrollBy(0, r.bottom - bottom + 8);
      else if (r.top < top + 8) window.scrollBy(0, r.top - top - 8);
    }
    const onFocus = (e) => { if (e.target.classList && e.target.classList.contains('rv-text')) setTimeout(keepInView, 350); };
    const onResize = () => setTimeout(keepInView, 50);
    document.addEventListener('focusin', onFocus);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
    return () => {
      watch.disconnect();
      line.remove();
      document.removeEventListener('focusin', onFocus);
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', onResize);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const draw = (b) => {
    const props = { c, off, node: b.node, id: b.id };
    if (b.kind === 'note') return <NoteBox {...props} answerable={b.answerable} />;
    if (b.kind === 'finding') return <FindingBox {...props} />;
    if (b.kind === 'approve') return <ApproveBox {...props} />;
    return <ReqBox {...props} high={b.high} embedded={b.embedded} />;
  };
  if (!c) return null;
  return (
    <>
      {boxes.map((b) => createPortal(draw(b), b.host, b.key))}
      {createPortal(<ProgressLine c={c} />, line)}
    </>
  );
}

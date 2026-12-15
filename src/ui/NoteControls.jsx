// The review controls on the items themselves, on a page the server serves
// (never a static copy or a preview): a note's verdict (Accept / Overrule)
// or, on an open question, its answer box; a finding's Dismiss and the
// Approve list of the section that lists findings; a requirement's "Cases
// checked" box and its missing cases. The page's components draw them where
// they go (src/doc/Page.jsx), each from its target's view (item-view.mjs). A
// requirement shown outside its own entry (a row in a component's card) gets
// the same controls as the entry, inside the fold that holds its cases, from
// the one saved answer.
//
// Buttons that send something are off while the server can't be reached; the
// text boxes stay editable, so nothing typed is lost. A box typed in but not
// saved keeps its text when the state comes back, and in the tab's drafts.

import { useContext, useEffect, useId, useState } from 'react';
import { flushSync } from 'react-dom';
import { ActionsContext, OffContext } from '../doc/context.mjs';
import { isSendKey, keyHint } from '../live/keys.mjs';
import { reviewedNow } from '../select-review.mjs';
import { drafts, useSessionDraft } from './session-draft.mjs';

// A tick counts only for the cases as they read when it was made; the server says when they have changed since (casesChanged).
const changedText = (a) => (a.casesChanged === 'unrecorded'
  ? 'Marked checked before the page recorded what was read. Read the cases again, then tick the box.'
  : 'Changed since you marked the cases checked. Read them again, then tick the box.');
// what the box on a finding says, from where the selection says it stands
const FINISHED = { moot: 'Moot: nothing to decide', fixed: 'Fixed: nothing to decide' };
// a finished finding folds to its head and outcome (the page's CSS)
export const finishedState = (view) => (view?.target?.startsWith('finding:') && FINISHED[view.state] ? view.state : undefined);
function findingText(a, { state, listId }) {
  if (a.verdict === 'overrule') return 'Dismissed';
  if (a.verdict === 'accept') return 'Agreed';
  if (FINISHED[state]) return FINISHED[state];
  if (state === 'decided') return 'Agreed with the list';
  return listId ? 'Agreed when you approve the list' : 'Not decided';
}

const SAVED = 'Saved';
// as the server keeps a text
const asKept = (s) => (s || '').replace(/\r\n?/g, '\n').trim();

// A labelled text box with a button. `onSave(text, status, retry)` returns a
// promise of false when it wasn't saved (the text then stays, and nothing
// overwrites it); `retry` sends what is in the box by then. `onSaved`: called
// once what is in the box is saved, and not when more was typed meanwhile.
// `saved`: what is saved there now, shown while nothing unsaved is typed.
// `draft`: the key it is kept under in the tab.
// `adopted`: goes up when the server recorded an entry the reviewer chose,
// which then replaces what was typed.
function TextBox({ label, button, onSave, onSaved, saved = '', single = false, clear = false, draft, adopted = 0, className = '', answer = false }) {
  const off = useContext(OffContext);
  const id = `rv-${useId()}`;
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
  // What is in the box now, asked after a wait, so not from this drawing's
  // state. A box that has gone (Cancel) left its text in the tab, where one
  // opened since goes on with it.
  const textNow = () => (box.isConnected ? box.value : (draft && drafts.get(draft)) || box.value);
  function send() {
    if (off) { setStatus(off); return; }
    if (sending !== value) saveText(value);
  }
  function saveText(text) {
    flushSync(() => setSending(text));
    Promise.resolve(onSave(text, setStatus, () => saveText(textNow()))).then((keep) => {
      setSending((s) => (s === text ? null : s));
      if (keep === false) { setDirty(true); return; }
      if (textNow() !== text) return; // typed on since: that is not saved yet
      setStatus(SAVED);
      setDirty(false);
      if (draft) clearKept();
      if (clear) setValue('');
      onSaved?.();
    });
  }
  // "Saved" goes when something else is saved there since (from another tab, say) than the box shows
  const said = status === SAVED && !clear && asKept(value) !== asKept(saved) ? '' : status;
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
        <span className="rv-status" aria-live="polite">{said}</span>
        <span className="rv-hint">{keyHint(single, /^Send/.test(button) ? 'send' : 'save')}</span>
      </div>
    </div>
  );
}

// The controls for one target, and a failed save on it, with Retry.
function Wrap({ view, cls, children }) {
  const { target: id, fail } = view;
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
function Sender({ why = '', ...props }) {
  const off = useContext(OffContext) || why;
  return <button type="button" className="rv-btn" disabled={off ? true : undefined} title={off || undefined} {...props} />;
}

// A note takes an answer (when it asks a question) or a verdict.
export function NoteBox({ view, answerable }) {
  const { save } = useContext(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  const [asking, setAsking] = useState(false); // Overrule pressed with no comment yet: its comment box shows
  if (answerable) {
    return (
      <Wrap view={view} cls="rv-note">
        <TextBox label="Your answer" button="Save answer" answer saved={a.answer} adopted={view.adopted} draft={`${id}|answer`} onSave={(v, s, retry) => save(id, { answer: v }, s, { retry })} />
      </Wrap>
    );
  }
  const verdict = (v) => {
    const same = a.verdict === v;
    // an overrule says what instead: with no comment yet, nothing is saved until one is written in the box that opens
    if (v === 'overrule' && !same && !a.comment) { setAsking(true); return; }
    setAsking(false);
    save(id, { verdict: same ? '' : v }); // pressing it again takes the verdict back
  };
  const overrule = (text, status, retry) => {
    const comment = text.trim();
    if (!comment) { status(' Say what to do instead first: an overrule needs it.'); return false; }
    return save(id, { verdict: 'overrule', comment }, status, { retry });
  };
  const skipped = view.state === 'skip';
  return (
    <Wrap view={view} cls="rv-note">
      {skipped ? <p className="rv-skip" data-rv-skip="">Rated Skip: goes ahead as chosen unless you overrule it</p> : null}
      <div className="rv-row" role="group" aria-label="Verdict">
        <Sender data-verdict="accept" aria-pressed={String(a.verdict === 'accept')} onClick={() => verdict('accept')}>Accept</Sender>
        <Sender data-verdict="overrule" aria-pressed={String(a.verdict === 'overrule')} onClick={() => verdict('overrule')}>Overrule</Sender>
        <span className="rv-state" data-rv-state="" aria-live="polite">{a.verdict === 'accept' ? 'Accepted' : a.verdict === 'overrule' ? 'Overruled' : 'Not decided'}</span>
      </div>
      {/* there until it is saved: the verdict shows at once, and goes back if the save fails */}
      {asking ? (
        <div className="rv-overrule" data-rv-overrule="">
          <TextBox label="To overrule, say what to do instead" button="Overrule" clear draft={`${id}|overrule`} onSave={overrule} onSaved={() => setAsking(false)} />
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
export function FindingBox({ view }) {
  const { save } = useContext(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  return (
    <Wrap view={view} cls="rv-finding">
      <div className="rv-row" role="group" aria-label="Finding">
        {/* pressing it again takes the dismissal back; a finished finding has nothing to dismiss */}
        <Sender why={finishedState(view) ? 'Fixed or moot: there is nothing to dismiss' : ''} data-verdict="overrule" aria-pressed={String(a.verdict === 'overrule')} onClick={() => save(id, { verdict: a.verdict === 'overrule' ? '' : 'overrule' })}>Dismiss</Sender>
        <span className="rv-state" data-rv-state="" aria-live="polite">{findingText(a, view)}</span>
      </div>
    </Wrap>
  );
}

// Approve list: one verdict on the section of findings.
export function ApproveBox({ view }) {
  const { save } = useContext(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  return (
    <Wrap view={view} cls="rv-approve">
      <div className="rv-row" role="group" aria-label="The list">
        <Sender data-verdict="accept" aria-pressed={String(a.verdict === 'accept')} onClick={() => save(id, { verdict: a.verdict === 'accept' ? '' : 'accept' })}>Approve list</Sender>
        <span className="rv-state" data-rv-state="" aria-live="polite">{a.verdict === 'accept' ? 'Approved: every finding not dismissed is agreed' : 'Not approved yet'}</span>
      </div>
    </Wrap>
  );
}

// Cases are reviewed up front only for a high requirement, so only it gets
// the box to tick and the one for a missing case. What was saved on another
// (it may have been high then) is still shown.
export function ReqBox({ view }) {
  const { save, tickCases } = useContext(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  const high = view.level === 'high';
  const off = useContext(OffContext);
  // the list as it is when the save goes: a retry may come after others changed it
  const add = (text) => ({ missing }) => ({ missing: missing?.includes(text) ? missing : [...(missing ?? []), text] });
  const remove = (i, text) => save(id, ({ missing }) => {
    const list = (missing ?? []).slice();
    const at = list[i] === text ? i : list.indexOf(text);
    if (at >= 0) list.splice(at, 1);
    return { missing: list };
  });
  const missing = (a.missing || []).map((m, i) => (
    // eslint-disable-next-line react/no-array-index-key
    <li key={`${i}:${m}`}>
      <span>{m}</span>
      {' '}
      <Sender className="rv-btn rv-small" aria-label={`Remove missing case: ${m}`} onClick={() => remove(i, m)}>remove</Sender>
    </li>
  ));
  const changed = <p className="rv-changed" data-rv-changed="" hidden={!a.casesChanged}>{changedText(a)}</p>;
  if (!high) {
    return (
      <Wrap view={view} cls="rv-req rv-req-routine">
        <p className="rv-reviewed" data-rv-reviewed="" hidden={!reviewedNow(a)}>Cases checked</p>
        {changed}
        <ul className="rv-missing" data-rv-missing="" aria-label="Missing cases">{missing}</ul>
      </Wrap>
    );
  }
  return (
    <Wrap view={view} cls="rv-req">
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
            onChange={(e) => tickCases(id, e.target.checked)}
          />
          Cases checked
        </label>
      </div>
      {changed}
      <ul className="rv-missing" data-rv-missing="">{missing}</ul>
      {/* behind a disclosure, so thirty requirements don't show thirty empty boxes */}
      <details className="rv-more">
        <summary>add a missing case</summary>
        <TextBox
          label="Add a missing case"
          button="Add"
          single
          clear
          className="rv-add-case"
          draft={`${id}|missing`}
          onSave={(v, s, retry) => (v.trim() ? save(id, add(v.trim()), s, { retry }) : false)}
        />
      </details>
    </Wrap>
  );
}

// On a phone the on-screen keyboard covers the bottom of the screen: once
// it's up, scroll so the box being typed in and its button are above it.
export function useFieldInView() {
  useEffect(() => {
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
      document.removeEventListener('focusin', onFocus);
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', onResize);
    };
  }, []);
}

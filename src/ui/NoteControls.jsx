// The review controls on the items themselves, on a page the server serves
// (never a static copy or a preview): a note's verdict (Accept / Overrule)
// or, on an open question, its answer box; a finding's Dismiss and the
// list approval box of the section that lists findings; a requirement's "Cases
// checked" box and its missing cases. The page's components draw them where
// they go (src/doc/Page.jsx), each from its target's view (item-view.mjs). A
// requirement shown outside its own entry (a row in a component's card) gets
// the same controls as the entry, inside the fold that holds its cases, from
// the one saved answer.
//
// Buttons that send something are off while the server can't be reached; the
// text boxes stay editable, so nothing typed is lost. A box typed in but not
// saved keeps its text when the state comes back, in every place the target
// is shown and over a reload (drafts.jsx).

import { useActionState, useCallback, useContext, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import { ActionsContext, DraftsContext, OffContext, ReviewContext } from '../doc/context.mjs';
import { Fold } from '../doc/Fold.jsx';
import { useSpot } from '../doc/spots.mjs';
import { isSendKey, keyHint } from '../live/keys.mjs';
import { useLive } from '../live/live-context.mjs';
import { STATE_LABEL, UNRECORDED, goesAhead, reviewedNow } from '../select-review.mjs';
import { Square, SquareCheckBig, SquareMinus } from 'lucide-react';
import { CHOOSE_FIRST, NewerSaved, asKept, dropped, onItsWay, useDraft } from './drafts.jsx';

// A tick counts only for the cases as they read when it was made; the server says when they have changed since (casesChanged).
const changedText = (a) => (a.casesChanged === 'unrecorded'
  ? 'Marked checked before the page recorded what was read. Read the cases again, then tick the box.'
  : 'Changed since you marked the cases checked. Read them again, then tick the box.');
// what the box on a finding says, from where the selection says it stands
const FINISHED = { moot: 'Moot: nothing to decide', fixed: 'Fixed: nothing to decide', logged: 'Left as it is and logged: nothing to decide' };
// a finished finding folds to its head, its outcome and its controls (Page.jsx)
export const finishedState = (view) => (view?.target?.startsWith('finding:') && FINISHED[view.state] ? view.state : undefined);
// why one that waits does, where its pill doesn't say it
const WAITS = {
  broken: 'The findings can’t all be read, so nothing goes ahead. ',
  'handed-back': 'Handed back to you. ',
  before: 'You dismissed this before, in an earlier wording. ',
  unrated: 'Not rated yet. ',
  approval: 'A specialist’s decision needs your approval. ',
  undecided: 'The specialist couldn’t decide. ',
};
function findingText(a, { because, listId, specialist, unanswered, ignored, holds }) {
  const by = `the ${specialist ? `${specialist} ` : ''}specialist`;
  const says = {
    dismissed: 'Dismissed', agreed: 'Agreed', list: 'Agreed with the list', ...FINISHED,
    specialist: `Waits for ${by}, not for you`,
    decided: `Decided by ${by}: goes ahead unless you dismiss it`,
    skip: 'Rated Skip: goes ahead unless you dismiss it',
    maybe: 'Rated Maybe: goes ahead unless you dismiss it',
    comment: 'Your comment has no answer yet. Nothing is done here until it has, and there’s nothing for you to do',
    question: 'Your question has no answer yet. Nothing is done here until it has, and there’s nothing for you to do',
  }[because];
  const unused = ignored && !['approval', 'dismissed', 'fixed', 'moot', 'logged'].includes(because) ? `. A decision on record isn’t used: ${ignored}` : '';
  if (says) return `${says}${FINISHED[because] && unanswered ? '. What you wrote has no answer yet' : ''}${unused}`;
  const lost = (what) => a.outdated?.includes(`unrecorded:${what}`);
  const again = !a.outdated?.includes('outcome') || !FINISHED[a.status] ? '' : lost('outcome') ? `The outcome below was ${UNRECORDED}. ` : 'Found again since the outcome below. ';
  const why = because === 'before' && lost('verdict') ? `You dismissed this, but that was ${UNRECORDED}. ` : because === 'doubt' ? `Waits for you: ${holds}. ` : WAITS[because] ?? '';
  return `${again}${why}${listId ? 'Agreed when you approve the list' : 'Not decided'}${unused}`;
}

// What a box says of its last press. `result`: { text, error } once it is
// answered. "Saved" is about the text as it was: it goes when more is typed,
// or when something else is saved there since.
// `landed`: the text that was saved last, by the box or by Retry.
function said({ box, saved, fresh, sending, result, landed, fail }) {
  if (box.draft != null ? box.sending : sending) return 'Saving…';
  if (result?.error && fail) return box.text === result.text ? `Not saved: ${result.error}.` : '';
  return landed != null && box.draft == null && (fresh || asKept(saved) === asKept(landed)) ? 'Saved' : '';
}

// A labelled text box with a button, for part of what is said on the target
// of `view`. `change(text)`: the fields of its entry the text makes.
// `check(text)`: why it can't be sent, or ''. `onSaved`: called once what is
// in the box is saved, and not when more was typed meanwhile. `savedIn(answer)`:
// what is saved there, out of the entry, for a box that shows it; `fresh`: the
// box starts empty all the same. `about`: what is typed there, in words,
// before what it is on. `draft`: the key it is kept under (drafts.jsx).
// `spot`: what a jump to the box calls it. `opened`: a press just asked for
// the box, so typing starts in it, after what it holds.
function TextBox({ view, label, button, change, check = () => '', onSaved, savedIn = null, about, single = false, fresh = false, draft, className = '', answer = false, spot = null, opened = false }) {
  const off = useContext(OffContext);
  const { save } = useContext(ActionsContext);
  const drafts = useContext(DraftsContext);
  const id = `rv-${useId()}`;
  const saved = savedIn ? savedIn(view.answer ?? {}) ?? '' : null;
  const box = useDraft(draft, saved, { fresh, about: () => `${about} ${view.name}` });
  const spotted = useSpot([spot]);
  const el = useRef(null);
  const ref = useMemo(() => (n) => {
    el.current = n;
    return spotted(n);
  }, [spotted]);
  const start = useEffectEvent(() => {
    if (!opened) return;
    el.current.focus({ preventScroll: true });
    el.current.setSelectionRange(el.current.value.length, el.current.value.length);
  });
  useEffect(() => start(), []);
  // the same box elsewhere on the page follows what is typed in this one at the next pause, so a key lays out one box
  const [inUse, setInUse] = useState(false);
  const [caughtUp, setCaughtUp] = useState(box.text);
  useEffect(() => {
    const t = setTimeout(() => setCaughtUp(box.text), 200);
    return () => clearTimeout(t);
  }, [box.text]);
  const [refused, setRefused] = useState(''); // why the last press sent nothing
  const [landed, setLanded] = useState(null);
  const done = (text) => {
    setLanded(text);
    onSaved?.();
  };
  const [result, send, sending] = useActionState(async (_was, text) => {
    const error = await save(view.target, null, { box: { draft, text, change, check, savedIn, onSaved: done, asFilled: !drafts.now(draft) } });
    return { text, error };
  }, null);
  // what is in the box when it is called; the same function from key to key, since React writes a new one to the page
  const action = useCallback(() => send(drafts.now(draft)?.text ?? (fresh ? '' : saved ?? '')), [send, drafts, draft, fresh, saved]);
  const onSubmit = (e) => {
    const why = off || (box.newer != null ? CHOOSE_FIRST : check(box.text));
    setRefused(why);
    // a second press doesn't send it twice
    if (why || (box.draft != null ? box.sending : sending)) e.preventDefault();
    else onItsWay(drafts, draft, box.text);
  };
  const Box = single ? 'input' : 'textarea';
  return (
    <form className={`rv-field${className ? ` ${className}` : ''}`} onSubmit={onSubmit} action={action}>
      <label htmlFor={id}>{label}</label>
      <Box
        id={id}
        className="rv-text"
        ref={ref}
        type={single ? 'text' : undefined}
        rows={single ? undefined : 3}
        value={inUse || box.draft == null ? box.text : caughtUp}
        onFocus={() => setInUse(true)}
        onBlur={() => { setInUse(false); setCaughtUp(box.text); }}
        data-rv-answer={answer ? '' : undefined}
        onChange={(e) => {
          setInUse(true); // dictated or filled in, perhaps, without focus
          box.type(e.target.value);
          setRefused('');
        }}
        onKeyDown={(e) => {
          if (!isSendKey(e, single)) return;
          e.preventDefault();
          e.currentTarget.form.requestSubmit(); // not the button: it is off while disconnected, and this says why
        }}
      />
      <NewerSaved box={box} />
      <div className="rv-row">
        <button type="submit" className="rv-btn" disabled={off ? true : undefined} title={off || undefined}>{button}</button>
        <span className="rv-status" aria-live="polite">{refused || said({ box, saved, fresh, sending, result, landed, fail: view.fail })}</span>
        <span className="rv-hint">{keyHint(single, /^Send/.test(button) ? 'send' : 'save')}</span>
      </div>
    </form>
  );
}

// The controls for one target, and a failed save on it, with Retry, or
// Reload when the page is out of date and sending it again can't help.
function Wrap({ view, cls, children }) {
  const { target: id, fail } = view;
  const { retry } = useContext(ActionsContext);
  const { reload } = useLive();
  const box = fail?.opts.box;
  const typed = useDraft(box?.draft ?? null, box?.savedIn ? box.savedIn(view.answer ?? {}) ?? '' : null);
  // what is in the box may not be what failed, so it is checked as its own button would
  const refused = typed.newer != null ? CHOOSE_FIRST : (typed.draft != null && box?.check?.(typed.text)) || '';
  return (
    <div className={`rv ${cls}`} data-rv={id}>
      {children}
      {fail ? (
        <p className="rv-fail" role="alert">
          <span>{`Not saved: ${fail.message}. What you entered is kept. `}</span>
          {fail.reload
            ? <button type="button" className="rv-btn rv-small" onClick={() => reload()}>Reload</button>
            : <button type="button" className="rv-btn rv-small" disabled={Boolean(refused)} title={refused || undefined} onClick={() => retry(id, fail)}>Retry</button>}
        </p>
      ) : null}
    </div>
  );
}
function Sender({ why = '', title, ...props }) {
  const off = useContext(OffContext) || why;
  return <button type="button" className="rv-btn" disabled={off ? true : undefined} title={off || title} {...props} />;
}

// A note takes an answer (when it asks a question) or a verdict.
export function NoteBox({ view, answerable }) {
  const { save, judge } = useContext(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  const reworded = view.because === 'reworded'; // accepted, but not as it reads now
  const verdictNow = reworded ? null : a.verdict;
  const [asking, setAsking] = useState(false); // Overrule or Edit pressed: the box for what to do instead shows
  const drafts = useContext(DraftsContext);
  const draft = `${id}|overrule`;
  const typing = Boolean(drafts.useDraftOf(draft)); // and while something typed there isn't saved, after a reload too
  const open = asking || typing;
  const overrule = useRef(null);
  // the box goes; focus, if it was in there, goes to the button that opens it again
  const close = () => {
    if (document.activeElement?.closest('[data-rv-overrule]')) overrule.current?.focus({ preventScroll: true });
    setAsking(false);
  };
  if (answerable) {
    return (
      <Wrap view={view} cls="rv-note">
        <TextBox view={view} label="Your answer" button="Save answer" answer about="Your answer to" spot={`answer:${id}`} savedIn={(x) => x.answer} draft={`${id}|answer`} change={(answer) => ({ answer })} />
      </Wrap>
    );
  }
  const verdict = (v) => {
    const same = verdictNow === v;
    setAsking(false);
    if (v === 'accept' && !same) judge(id, v); // it is of the wording this page shows
    else save(id, { verdict: same ? '' : v }); // Accept pressed again takes it back; an overrule has a button for that
  };
  const ahead = goesAhead(view.state);
  const overruled = verdictNow === 'overrule';
  return (
    <Wrap view={view} cls="rv-note">
      {ahead ? <p className="rv-skip" data-rv-skip="">{STATE_LABEL[view.state]}: {view.specialist === null ? 'goes ahead as chosen unless you overrule it' : `waits for the ${view.specialist ? `${view.specialist} ` : ''}specialist, not for you`}</p> : null}
      <div className="rv-row" role="group" aria-label="Verdict">
        <Sender data-verdict="accept" aria-pressed={String(verdictNow === 'accept')} onClick={() => verdict('accept')}>Accept</Sender>
        <Sender ref={overrule} data-verdict="overrule" aria-pressed={String(overruled)} aria-expanded={String(open)} onClick={() => setAsking(true)}>Overrule</Sender>
        <span className="rv-state" data-rv-state="" aria-live="polite">{reworded ? 'Changed since you accepted it: accept it again, or overrule it' : a.verdict === 'accept' ? 'Accepted' : a.verdict === 'overrule' ? 'Overruled' : 'Not decided'}</span>
      </div>
      {/* an overrule says what to do instead. Pressing Overrule only ever opens the box, with what was said before in it:
          the box is what saves. It is there until that is saved: the verdict shows at once, and goes back if the save fails */}
      {open ? (
        <div className="rv-overrule" data-rv-overrule="">
          <TextBox
            view={view}
            label={overruled ? 'What to do instead' : 'To overrule, say what to do instead'}
            button={overruled ? 'Save' : 'Overrule'}
            about="What to do instead of"
            savedIn={(x) => x.comment}
            draft={draft}
            check={(text) => (text.trim() ? '' : 'Say what to do instead first: an overrule needs it.')}
            change={(text) => ({ verdict: 'overrule', comment: text.trim() })}
            onSaved={close}
            opened={asking}
          />
          <button type="button" className="rv-btn rv-small" onClick={() => { drafts.change(draft, dropped); close(); }}>Cancel</button>
        </div>
      ) : overruled ? (
        <div className="rv-instead" data-rv-instead="">
          {a.comment ? <blockquote>{a.comment}</blockquote> : <p>Nothing said yet about what to do instead.</p>}
          <div className="rv-row">
            <button type="button" className="rv-btn rv-small" onClick={() => setAsking(true)}>{a.comment ? 'Edit' : 'Say what'}</button>
            <Sender className="rv-btn rv-small" onClick={() => verdict('overrule')}>Take back overrule</Sender>
          </div>
        </div>
      ) : null}
    </Wrap>
  );
}

// A finding is agreed unless the reviewer dismisses it: Dismiss records an
// overrule, and the list approval box (on the section that lists the findings) agrees
// with every finding left undismissed. An accept saved on a finding itself
// (by a proposal, say) shows as agreed.
export function FindingBox({ view }) {
  const { judge } = useContext(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  const dismissed = view.because === 'dismissed';
  return (
    <Wrap view={view} cls="rv-finding">
      <div className="rv-row" role="group" aria-label="Finding">
        {/* pressing it again takes the dismissal back; one that no longer applies has nothing to dismiss. One that is fixed
            may have gone ahead without the reviewer, so they can still dismiss it: whoever fixed it takes that back */}
        <Sender why={view.state === 'moot' ? 'Moot: there is nothing to dismiss' : ''} title={view.state === 'fixed' ? 'Not a problem after all: the fix is taken back' : undefined} data-verdict="overrule" aria-pressed={String(dismissed)} onClick={() => judge(id, dismissed ? '' : 'overrule')}>Dismiss</Sender>
        <span className="rv-state" data-rv-state="" aria-live="polite">{findingText(a, view)}</span>
      </div>
    </Wrap>
  );
}

// The list's approval: one verdict on the section of findings, shown as a
// state, not a call to action. A big box, ticked while the approval covers
// every finding listed now; half-ticked while an earlier approval misses
// findings that came or changed since; empty when there is none. Pressing it
// approves the list as it is now, or, when ticked, takes the approval back.
// Half-ticked, a small button beside it takes the approval back without
// approving what came since first.
// The approval covers only the findings listed when it was given, so the
// line under it says when that was, and that later ones need a new approval.
const when = (iso) => {
  const t = iso ? new Date(iso) : null;
  if (!t || Number.isNaN(t.getTime())) return '';
  return ` ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(t)}`;
};
const findings = (n) => `${n} finding${n === 1 ? '' : 's'}`;
// `withSpecialist(id)`: whether the finding with this id waits for a specialist. The
// approval never covers one, and it isn't the reviewer's to approve, so it isn't
// counted among those that came or changed since.
function approval(a, { state, specialists }, withSpecialist) {
  const accepted = a.verdict === 'accept';
  const missed = (a.outdated ?? []).filter((x) => !x.startsWith('unrecorded:') && !withSpecialist(x)).length;
  const others = specialists ? ` ${findings(specialists)} ${specialists === 1 ? 'is' : 'are'} with a specialist, so not yours to approve.` : '';
  if (accepted && state !== 'open') {
    return { box: 'true', said: `Approved${when(a.verdictAt)}, covering the findings listed then. A finding added or changed later needs a new approval.${others}` };
  }
  if (accepted && a.outdated?.includes('unrecorded:verdict')) return { box: 'mixed', said: `Approved, but that was ${UNRECORDED}: tick it to approve the list as it is now, or take the approval back.` };
  if (accepted) return { box: 'mixed', said: `Approved${when(a.verdictAt)}, but ${missed ? `${findings(missed)} came or changed since and ${missed === 1 ? 'isn’t' : 'aren’t'}` : 'what came or changed since isn’t'} covered: tick it to approve the list as it is now, or take the approval back.${others}` };
  if (state !== 'open') return { box: 'false', said: `Not approved. Nothing here waits for you.${others}` };
  return { box: 'false', said: 'Not approved yet. Ticking it agrees with every finding here you haven’t dismissed.' };
}
const BOX = { true: SquareCheckBig, mixed: SquareMinus, false: Square };
export function ApproveBox({ view }) {
  const { judge } = useContext(ActionsContext);
  const off = useContext(OffContext);
  const review = useContext(ReviewContext);
  const { target: id } = view;
  const a = view.answer || {};
  const { box, said } = approval(a, view, (finding) => review?.selection.get(`finding:${finding}`).state === 'specialist');
  const Icon = BOX[box];
  const saidId = useId();
  return (
    <Wrap view={view} cls="rv-approve">
      <div className="rv-approve-row">
        <button
          type="button"
          role="checkbox"
          className="rv-approve-box"
          data-verdict="accept"
          aria-checked={box}
          aria-describedby={saidId}
          disabled={off ? true : undefined}
          title={off || undefined}
          onClick={() => judge(id, box === 'true' ? '' : 'accept')}
        >
          <Icon aria-hidden="true" focusable="false" className="rv-approve-icon" />
          <span className="rv-approve-label">List approved: <span className="rv-approve-what">every finding not dismissed is agreed</span></span>
        </button>
        <span className="rv-state rv-approve-said" id={saidId} data-rv-state="" aria-live="polite">{said}</span>
        {box === 'mixed' ? <Sender className="rv-btn rv-small" data-take-back="" onClick={() => judge(id, '')}>Take back approval</Sender> : null}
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
      <Fold kind="missing" className="rv-more">
        <summary>add a missing case</summary>
        <TextBox
          view={view}
          label="Add a missing case"
          button="Add"
          single
          fresh
          about="A missing case of"
          className="rv-add-case"
          draft={`${id}|missing`}
          check={(text) => (text.trim() ? '' : 'Say what the case is first')}
          change={(text) => add(text.trim())}
        />
      </Fold>
    </Wrap>
  );
}

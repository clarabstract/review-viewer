// The factor popup a level pill opens (LevelPill.jsx; attention ratings, see
// attention.mjs): why the target is rated as it is, from the rating the
// server sends in its state (`attention`). A correctable factor changed in
// the popup is sent with setFactor, which saves it and re-rates the item: its
// answer carries the new rating, which the cache takes in place. "Already
// decided" set to yes asks where it was said (findDecision), takes the
// reviewer's pick (actOnProposal) or their own words (sayDecision).

import { FloatingFocusManager, autoUpdate, flip, offset, shift, useDismiss, useFloating, useInteractions } from '@floating-ui/react';
import { useMutation } from '@apollo/client/react';
import { Fragment, useActionState, useContext, useEffect, useMemo, useOptimistic, useState } from 'react';
import { doc } from '../client/apollo.mjs';
import { ACT_ON_PROPOSAL, FIND_DECISION, SAY_DECISION, SET_FACTOR } from '../client/documents.mjs';
import { here, scrollToPlace, shown } from '../client/place.mjs';
import { ActionsContext, DraftsContext, OpenPillContext, ReviewContext, SpotsContext, TopmostContext } from '../doc/context.mjs';
import { useLive } from '../live/live-context.mjs';
import { decidedPart } from '../select-review.mjs';
import { dropped, nowSaved, onItsWay, notSaved, useDraft } from './drafts.jsx';
import { failText, needsReload } from './error-text.mjs';
import { levelText } from './LevelPill.jsx';
import { useReview } from './LiveRoot.jsx';
import { Markdown } from './Markdown.jsx';
import { Refs } from './Refs.jsx';
import { useSendKeys } from './review-saves.mjs';
import { useRoom } from './room.mjs';

const FACTORS = [
  { key: 'decided', name: 'Already decided', values: ['yes', 'partly', 'no'] },
  { key: 'uncertainty', name: 'Agent uncertainty', values: ['high', 'medium', 'low'] },
  { key: 'impact', name: 'Impact', values: ['high', 'medium', 'low'] },
  { key: 'leverage', name: 'Reviewer leverage', values: ['high', 'medium', 'low'] },
];

function routeText(route) {
  if (!route || route === 'reviewer') return 'Reviewer';
  return route.indexOf('specialist:') === 0 ? `Specialist: ${route.slice(11)}` : route;
}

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

// One the specialist decided its own part of: only the rest is put to the
// reviewer, as the question, and the specialist's part is said to be decided.
function PartDecided({ ss, skipped }) {
  const name = `${ss.specialist ? `${ss.specialist} ` : ''}specialist`;
  const rest = skipped ? 'The rest is rated Skip, so it goes ahead as it is' : 'The rest is yours to decide';
  return (
    <>
      <p className="rv-att-sr" data-specialist-state={ss.state}>{`${rest}${ss.why ? ':' : '.'}`}</p>
      {ss.why ? <p className="rv-att-sr rv-att-ask"><Refs text={ss.why} /></p> : null}
      <p className="rv-att-sr rv-att-why"><Refs text={`Already decided by the ${name}${ss.date ? ` (${ss.date})` : ''}, nothing to approve: ${ss.decision}`} /></p>
    </>
  );
}

// a finding they haven't looked at yet takes no decision (notWithSpecialist in review-server.mjs)
const withSpecialist = (id, v) => id.startsWith('finding:') && v.specialistState?.state === 'waiting';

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

function Factor({ f, id, v, editable, finding, act }) {
  const [status, setStatus] = useState('');
  const [picked, setPicked] = useState(null); // the choice while it saves; the saved value takes over after
  const corr = v.corrections || {};
  const rated = v.factors[f.key] || {};
  let now = corr[f.key] || rated.value;
  if (f.key === 'decided' && finding && !v.decision) now = 'yes'; // looking for where they said it
  const locked = f.key === 'decided' && now !== 'yes' && withSpecialist(id, v); // a yes can still be taken back
  const value = editable && !locked ? (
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
const hintKey = (id) => `att:${id}|hint`;
const decisionKey = (id) => `att:${id}|decision`;
function FindPanel({ id, q, started, decided, act }) {
  const { index } = useContext(ReviewContext);
  // What the last action came to: why it failed, '' when it didn't. One for all three, so that an older failure never hides a newer one.
  // What an action does before it first waits is shown only once it is over, so it waits first.
  const [failed, run, busy] = useActionState(async (_was, send) => { await null; return send(); }, '');
  const [status, setStatus] = useOptimistic(failed); // what is under way, while it is
  const start = (doing, send) => { setStatus(doing); run(send); };
  const find = (where) => start(' Asking…', () => act.find(id, where));
  const say = (text) => start(' Saving…', () => act.say(id, text));
  const use = (action) => start(action === 'use' ? ' Saving…' : '', () => act.useQuote(id, q, action));
  const once = (e) => { if (busy) e.preventDefault(); }; // a second press doesn't send it twice
  const hint = useDraft(hintKey(id), null, { about: () => `Where you decided on ${index.label(id)}` });
  const typed = useDraft(decisionKey(id), null, { about: () => `Your decision on ${index.label(id)}` });
  const p = q && q.proposalView;
  const reply = q?.replyTree ? <Markdown className="rv-att-reply" tree={q.replyTree} /> : null; // as in the thread view
  const statusEl = <span className="rv-att-status" aria-live="polite">{status}</span>;
  let found = null;
  if (decided) {
    found = <p>It is not part of the decision recorded above, and a recorded decision is not replaced from here.</p>;
  } else if (!q) {
    found = started && <p>Asking where you said it…</p>;
  } else if (q.status !== 'answered') {
    found = <p>{q.wakeFailed ? 'Nobody could look for it: the answerer failed. Type the decision below instead.' : q.answering ? 'Looking for where you said it…' : 'Asked where you said it; waiting for an answer.'}</p>;
  } else if (p && p.status === 'open') {
    return (
      <section className="rv-att-find" aria-label="Where you decided it">
        <p className="rv-att-find-head">You say you already decided this.</p>
        {reply}
        <p>{`Found what may be your words${p.fields.date ? `, from ${p.fields.date}` : ''}:`}</p>
        <blockquote className="rv-att-quote"><Refs text={p.fields.quote} /></blockquote>
        <form className="rv-att-quoted" onSubmit={once}>
          <button type="submit" className="rv-att-btn rv-att-main" formAction={() => use('use')}>That’s it</button>
          {' '}
          <button type="submit" className="rv-att-btn" formAction={() => use('dismiss')}>Not this</button>
          {statusEl}
        </form>
      </section>
    );
  } else {
    found = (
      <>
        {reply}
        <form className="rv-att-form" onSubmit={once} action={() => { const h = hint.text.trim(); if (h) find(h); }}>
          <input value={hint.text} onChange={(e) => hint.type(e.target.value)} type="text" className="rv-att-input" aria-label="Where you think you said it" placeholder="Where you think you said it" />
          {' '}
          <button type="submit" className="rv-att-btn">Look there</button>
        </form>
      </>
    );
  }
  return (
    <section className="rv-att-find" aria-label="Where you decided it">
      <p className="rv-att-find-head">{decided ? 'You typed more about your decision.' : 'You say you already decided this.'}</p>
      {found}
      <form onSubmit={once} action={() => { if (!decided && typed.text.trim()) say(typed.text); }}>
      <textarea value={typed.text} onChange={(e) => typed.type(e.target.value)} className="rv-att-input" rows={2} aria-label="The decision, in your words" placeholder="Or type the decision, in your words" />
      <p>
        {!decided && <button type="submit" className="rv-att-btn">Save as decided</button>}
        {' '}
        <button type="button" className="rv-att-btn" onClick={() => act.neverMind(id, q)}>{decided ? 'Discard it' : 'Never mind: it wasn’t decided'}</button>
        {statusEl}
      </p>
      </form>
    </section>
  );
}

// What the popup shows, kept while it is open; a different item starts clean (its key is the item).
function PopBody({ id, mark, att, items, questions, finding, putAside, act }) {
  const v = items[id];
  const fq = findQuestion(items, questions, id);
  const unsaved = useDraft(decisionKey(id)).draft != null; // typed, and not saved as the decision
  const why = mark ? `Marked ${mark} by whoever wrote it; the rater hasn’t rated it.` : '';
  const markLine = mark ? (
    <p className="rv-att-sr">
      {v ? `${why} It is about ${id.slice(id.lastIndexOf('.') + 1).replace(/^on:/, '')}, rated below. Correcting a factor re-rates that.` : `${why} Nothing it is about has been rated, so there are no factors to show.`}
    </p>
  ) : null;
  if (!v) return markLine;
  const ss = v.specialistState;
  const held = withSpecialist(id, v);
  const looking = !v.decision && Boolean(finding[id] || (fq && !putAside[fq.id]));
  const editable = att.canCorrect ? att.correctable || [] : [];
  return (
    <>
      {markLine}
      <p className="rv-att-head">
        <strong>{levelText(v.level)}</strong>
        {' '}
        <span className="rv-att-route">{ss && ss.state === 'needs-approval' ? 'Needs your approval' : routeText(v.route)}</span>
        {v.rated && v.rated.level !== v.level && v.corrections ? <span className="rv-att-was">{` rated ${levelText(v.rated.level)} before your corrections`}</span> : null}
      </p>
      {v.outdated ? <p className="rv-att-sr" data-rating-outdated="">The rating is out of date: this was Skip before its words changed. It doesn’t wait for you: it is rated again before anything is built on it.</p> : null}
      {decidedPart(ss) ? <PartDecided ss={ss} skipped={v.level === 'skip'} /> : ss ? (
        <>
          <p className="rv-att-sr" data-specialist-state={ss.state}>{specialistText(ss)}{held ? ` You can decide it once they have, or dismiss it now.${unsaved ? ' The decision you typed is kept until then.' : ''}` : ''}</p>
          {ss.decision ? <p className="rv-att-sr"><Refs text={`Their decision: ${ss.decision}`} /></p> : null}
          {ss.why ? <p className="rv-att-sr rv-att-why"><Refs text={ss.why} /></p> : null}
        </>
      ) : null}
      <dl className="rv-att-factors">
        {FACTORS.map((f) => <Fragment key={f.key}><Factor f={f} id={id} v={v} editable={editable.indexOf(f.key) >= 0} finding={finding[id]} act={act} /></Fragment>)}
      </dl>
      {!held && (looking || unsaved) ? <FindPanel id={id} q={fq} started={Boolean(finding[id])} decided={Boolean(v.decision)} act={act} /> : null}
      {!att.canCorrect ? <p className="rv-att-note">Read-only: correcting a factor needs the attention-rater skill, which this server could not load.</p> : null}
    </>
  );
}

export function Attention() {
  const review = useReview();
  const att = (review && review.attention) || null;
  const questions = (review && review.questions) || [];
  const items = useMemo(() => Object.fromEntries(((att && att.items) || []).map((r) => [r.target, r])), [att]);
  const open = useContext(OpenPillContext); // { id, el, mark }: mark is the label of a level mark that isn't a rating
  const { togglePill, verdictVersion: seenVersion } = useContext(ActionsContext); // seenVersion: the page a correction or a decision is made on
  const drafts = useContext(DraftsContext);
  const spots = useContext(SpotsContext);
  const { ownChange, reload } = useLive();
  // "already decided" set to yes: the find panel for these targets is open,
  // and these find-decision questions were put aside with Never mind
  const [finding, setFinding] = useState({}); // target -> true
  const [putAside, setPutAside] = useState({}); // question id -> true
  const [setFactor] = useMutation(doc(SET_FACTOR));
  const [findDecision] = useMutation(doc(FIND_DECISION));
  const sendKeys = useSendKeys(); // a find asked again after "Not asked" goes with its first key
  const [sayDecision] = useMutation(doc(SAY_DECISION));
  const [actOnProposal] = useMutation(doc(ACT_ON_PROPOSAL));

  // what it showed is gone: so is it
  const gone = Boolean(open) && !items[open.id] && !open.mark;
  useEffect(() => { if (gone) togglePill(null); }, [gone, togglePill]);

  // Under its pill, or above it when it doesn't fit below; taller than both,
  // it goes on the roomier side and scrolls inside.
  const [room, maxHeight] = useRoom(120);
  const { refs, floatingStyles, context } = useFloating({
    open: Boolean(open) && !gone,
    onOpenChange: (_on, _e, why) => {
      // Escape gives focus back to its pill
      if (why === 'escape-key' && refs.floating.current.contains(document.activeElement)) open.el.focus({ preventScroll: true });
      togglePill(null);
    },
    elements: { reference: open?.el },
    placement: 'bottom-start',
    transform: false,
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(6),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      room,
    ],
  });
  // a click elsewhere closes it; the pill's own click is LevelPill.jsx's
  const dismiss = useDismiss(context, { escapeKey: useContext(TopmostContext) === 'why', outsidePressEvent: 'click' });
  const { getFloatingProps } = useInteractions([dismiss]);

  // A new level moves the item to where its level is on the page, and the
  // page is drawn again in place: the reader stays where they are, with
  // focus on the item's pill, unless it is folded away there.
  const levelOf = (list, id) => list?.find((r) => r.target === id)?.page;
  const regroup = async (id, own) => {
    const before = levelOf(att?.items, id);
    const place = here(spots);
    const now = await own.redraw();
    if (!now || levelOf(now.attention?.items, id) === before) return;
    scrollToPlace(spots, place);
    const pill = spots.find(`pill:${id}`)?.el;
    // still typing in the popup: it stays, by the pill where that is now
    const typing = drafts.now(decisionKey(id)) && refs.floating.current?.contains(document.activeElement);
    togglePill(null);
    if (typing && pill) togglePill({ ...open, el: pill });
    else if (pill && shown(pill)) pill.focus({ preventScroll: true });
  };

  // why it wasn't saved, with Reload where only that can help
  const notSavedText = (err, after) => (
    <>
      {` ${failText('Not saved', err, after)}`}
      {needsReload(err) ? <>{' '}<button type="button" className="rv-att-btn" onClick={() => reload()}>Reload</button></> : null}
    </>
  );
  const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k));
  const act = {
    // the answer carries the item's new rating, which the cache takes in place: the pill and the popup follow
    correct(id, factor, value, setStatus) {
      setStatus(' Saving…');
      const before = items[id] ? items[id].page : null;
      const own = ownChange();
      return setFactor({ variables: { target: id, factor, value, seenVersion } }).then((r) => {
        const rating = r && r.data && r.data.setFactor && r.data.setFactor.rating;
        if (!rating || rating.page === before) {
          setStatus(' Saved.'); // the level stays, so the page isn't regrouped
          return own.none();
        }
        setStatus(' Saved. Regrouping the page…');
        return regroup(id, own);
      }, (err) => {
        own.none();
        setStatus(notSavedText(err));
      });
    },
    // these resolve to why it failed, '' when it didn't
    find(id, hint) {
      const what = `${id}|${hint || ''}`;
      return findDecision({ variables: { target: id, hint: hint || '', key: sendKeys.keyFor(what) } }).then(() => {
        sendKeys.done(what);
        return '';
      }, (err) => ` ${failText('Not asked', err)}`);
    },
    startFinding(id, setStatus) {
      setFinding((f) => ({ ...f, [id]: true }));
      if (findQuestion(items, questions, id)) return;
      setStatus?.(' Asking…');
      act.find(id, '').then((failed) => setStatus?.(failed));
    },
    say(id, text) {
      const own = ownChange();
      onItsWay(drafts, decisionKey(id), text);
      return sayDecision({ variables: { target: id, text: text.trim(), seenVersion } }).then(() => {
        setFinding((f) => without(f, id));
        nowSaved(drafts, decisionKey(id), text);
        drafts.change(hintKey(id), dropped);
        return regroup(id, own).then(() => '');
      }, (err) => {
        own.none();
        notSaved(drafts, decisionKey(id), text);
        return notSavedText(err, needsReload(err) ? 'What you typed is kept.' : '');
      });
    },
    useQuote(id, q, action) {
      const own = action === 'use' ? ownChange() : null;
      return actOnProposal({ variables: { question: q.id, action, fp: q.proposalView.fp, seenVersion } }).then(() => {
        if (action === 'use') setFinding((f) => without(f, id));
        return own ? regroup(id, own).then(() => '') : '';
      }, (err) => {
        own?.none();
        return notSavedText(err);
      });
    },
    neverMind(id, q) {
      setFinding((f) => without(f, id));
      drafts.change(decisionKey(id), dropped);
      drafts.change(hintKey(id), dropped);
      if (q) setPutAside((o) => ({ ...o, [q.id]: true }));
    },
  };

  if (!open || gone) return null;
  return (
    // focus goes into it, or it would be at the far end of the page from its pill for a keyboard; the page stays in use
    <FloatingFocusManager context={context} modal={false} initialFocus={refs.floating} returnFocus={false} closeOnFocusOut={false}>
      <div className="rv-att-pop" role="dialog" aria-label="Why this level" tabIndex={-1} ref={refs.setFloating} style={maxHeight === null ? floatingStyles : { ...floatingStyles, maxHeight, overflowY: 'auto' }} {...getFloatingProps()}>
        <PopBody key={open.key} id={open.id} mark={open.mark} att={att} items={items} questions={questions} finding={finding} putAside={putAside} act={act} />
      </div>
    </FloatingFocusManager>
  );
}

// What is shown under an item: the reviewer's comment, the agent's outcome,
// and each question with its reply or its waiting state. One component, for
// the item actions' panel and for the outcome shown under a note.
//
// <ThreadView comment outcomeTree resolved outcomeFresh questions now readOnly propsOff onProp words />
//   questions: [{ q, fresh, waiting, propStatus, propRetry }] in the order
//   asked (newest last), where q is a question as the server's state has it
//   (text, asked, replied, replyTree, replyHead, replyFoot, proposalView) and
//   waiting is the text for no reply yet. readOnly: proposals without
//   buttons. propsOff: why the buttons that record something are off ('' when
//   they are on). onProp(id, action, fp): a proposal's button was pressed.
//   Draws nothing when there is nothing to show.
// replyTree and outcomeTree are the Markdown's, from the server (Markdown.jsx).

import { createContext, useContext, useMemo } from 'react';
import { Markdown } from './Markdown.jsx';
import { when } from './thread-plan.mjs';
import { wordsOf } from './words.mjs';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const pageWords = () => wordsOf(typeof window !== 'undefined' ? window.REVIEW_SERVER : null);

function Label({ who, iso, now, fresh }) {
  const w = when(iso, now);
  return (
    <p className="th-k">
      <span className="th-who">{who}</span>
      {w ? <span className="th-when">{w}</span> : null}
      {fresh ? <span className="th-new">new</span> : null}
    </p>
  );
}
const Meta = ({ text }) => (text ? <p className="th-meta">{text}</p> : null);

function Outcome({ tree, resolved, fresh, now }) {
  return (
    <section className="th-blk th-them th-outcome">
      <Label who="Outcome" iso={resolved} now={now} fresh={fresh} />
      <Markdown className="th-body" tree={tree} />
    </section>
  );
}

// ---- A proposed answer, under its reply ----
// Its text is shown exactly as it would be recorded: escaped, never
// rendered. item.propStatus is a line to show by the buttons (a failed
// save), item.propRetry the action to retry.
const FIELD = { verdict: 'Verdict', answer: 'Answer', comment: 'Comment', quote: 'Your words', date: 'Said on' };
const VERDICT = { accept: 'Accept', overrule: 'Overrule' };
function Fields({ f }) {
  return (
    <dl className="th-prop-fields">
      {['verdict', 'answer', 'comment', 'quote', 'date'].filter((k) => f && f[k]).map((k) => [
        <dt key={`${k}t`}>{FIELD[k]}</dt>,
        <dd key={`${k}d`} className="th-text">{k === 'verdict' ? VERDICT[f[k]] || f[k] : f[k]}</dd>,
      ])}
    </dl>
  );
}
const PropContext = createContext(null); // what a press does: onProp(question id, action, fp)
function PropBtn({ action, q, p, text, primary, off }) {
  const onProp = useContext(PropContext);
  // Use, Dismiss and Show it again record something, so they wait for the connection; Edit first doesn't
  const records = action !== 'edit' && off;
  return (
    <button type="button" className={`th-prop-btn${primary ? ' th-prop-main' : ''}`} data-prop={action} data-q={q.id} data-fp={p.fp} disabled={records ? true : undefined} title={records ? off : undefined} onClick={onProp ? () => onProp(q.id, action, p.fp) : undefined}>
      {text}
    </button>
  );
}
function Status({ text }) {
  return text ? <span className="th-prop-status" role="alert">{text}</span> : <span className="th-prop-status" aria-live="polite" />;
}

function Proposal({ item, now, readOnly, off }) {
  const { q } = item;
  const p = q.proposalView;
  const status = <Status text={item.propStatus} />;
  if (p.status === 'dismissed') {
    return (
      <section className="th-prop th-prop-off" aria-label="Proposed answer, dismissed">
        <p className="th-prop-row">
          Proposed answer dismissed.
          {readOnly ? null : <>{' '}<PropBtn action="restore" q={q} p={p} text="Show it again" off={off} />{status}</>}
        </p>
      </section>
    );
  }
  if (p.kind === 'decision') return <Decision item={item} q={q} p={p} status={status} now={now} readOnly={readOnly} off={off} />;
  const hasRecorded = p.recorded && Object.keys(p.recorded).length;
  const used = p.used && when(p.used, now);
  return (
    <section className={`th-prop th-prop-${p.status}`} aria-label="Proposed answer">
      <Label who="Proposed answer" />
      <p className="th-prop-on">
        {`${p.status === 'used' || p.status === 'changed' ? 'For ' : 'Would record on '}${p.targetName}`}
        {p.elsewhere ? <>{' '}<strong>(not what you asked about)</strong></> : null}
        :
      </p>
      <Fields f={p.fields} />
      {p.status === 'open' && p.replace ? <><p className="th-prop-on">Recorded there now, which this would replace:</p><Fields f={p.recorded} /></> : null}
      {p.status === 'stale' ? (
        <>
          <p className="th-prop-warn">{`Out of date: ${p.reason}. ${p.gone ? 'It can no longer be used.' : 'Check it with Edit first.'}`}</p>
          {hasRecorded ? <><p className="th-prop-on">Recorded there now:</p><Fields f={p.recorded} /></> : null}
        </>
      ) : null}
      {p.status === 'used' ? <p className="th-prop-done">{`Recorded${used ? ` ${used}` : ''}. Nothing else was changed.`}</p> : null}
      {p.status === 'changed' ? <p className="th-prop-done">Recorded from this proposal, then changed by you.</p> : null}
      {!readOnly && (p.status === 'open' || p.status === 'stale') ? (
        <div className="th-prop-btns">
          {p.status === 'open' ? <PropBtn action="use" q={q} p={p} text={item.propRetry === 'use' ? 'Retry' : p.replace ? 'Replace' : 'Use this'} primary off={off} /> : null}
          {p.gone ? null : <PropBtn action="edit" q={q} p={p} text="Edit first" off={off} />}
          <PropBtn action="dismiss" q={q} p={p} text={item.propRetry === 'dismiss' ? 'Retry dismiss' : 'Dismiss'} off={off} />
          {status}
        </div>
      ) : null}
    </section>
  );
}

// A find-decision reply's quote: where the reviewer decided the item.
// Using it records the item as decided by them (a told decision).
function Decision({ item, q, p, status, now, readOnly, off }) {
  const used = p.used && when(p.used, now);
  return (
    <section className={`th-prop th-prop-${p.status}`} aria-label="Where you decided it">
      <Label who="Where you decided it" />
      <Fields f={p.fields} />
      {p.status === 'stale' ? <p className="th-prop-warn">{`Out of date: ${p.reason}. It can no longer be used.`}</p> : null}
      {p.status === 'used' ? <p className="th-prop-done">{`Recorded as decided by you${used ? ` ${used}` : ''}.`}</p> : null}
      {!readOnly && p.status === 'open' ? (
        <div className="th-prop-btns">
          <PropBtn action="use" q={q} p={p} text={item.propRetry === 'use' ? 'Retry' : 'That’s it'} primary off={off} />
          <PropBtn action="dismiss" q={q} p={p} text={item.propRetry === 'dismiss' ? 'Retry dismiss' : 'Not this'} off={off} />
          {status}
        </div>
      ) : null}
    </section>
  );
}

function Question({ item, now, readOnly, off, words, entryRef }) {
  const { q } = item;
  const ref = useMemo(() => entryRef?.(q.id), [entryRef, q.id]);
  return (
    <div className="th-qa" data-qid={q.id} ref={ref}>
      <section className="th-blk th-you th-question">
        <Label who="You asked" iso={q.asked} now={now} />
        <p className="th-text">{q.text}</p>
      </section>
      {q.replyTree ? (
        <>
          <section className={`th-blk th-them th-reply${item.fresh ? ' th-fresh' : ''}`}>
            <Label who={`${cap(words.agent)} replied`} iso={q.replied} now={now} fresh={item.fresh} />
            <Meta text={q.replyHead} />
            <Markdown className="th-body" tree={q.replyTree} />
            <Meta text={q.replyFoot} />
          </section>
          {q.proposalView ? <Proposal item={item} now={now} readOnly={readOnly} off={off} />
            : q.proposalDropped ? <p className="th-prop-note">{`A proposed answer came with this reply and was left out: ${q.proposalDropped}.`}</p> : null}
        </>
      ) : (
        <p className="th-wait" role="status">{item.waiting || 'Waiting for a reply'}</p>
      )}
    </div>
  );
}

// `entryRef(id)`: a ref for each entry's element, `id` the question's (null for the comment and its outcome).
export function ThreadView({ comment, outcomeTree, resolved, outcomeFresh, questions = [], now, readOnly = false, propsOff = '', onProp = null, words = pageWords(), entryRef }) {
  const ref = useMemo(() => entryRef?.(null), [entryRef]);
  if (!comment && !outcomeTree && !questions.length) return null;
  return (
    <div className="th">
      {comment || outcomeTree ? (
        // the comment and what was done about it are one group
        <div className="th-qa" ref={ref}>
          {comment ? (
            <section className="th-blk th-you th-comment">
              <Label who="You commented" />
              <p className="th-text">{comment}</p>
            </section>
          ) : null}
          {outcomeTree ? <Outcome tree={outcomeTree} resolved={resolved} fresh={outcomeFresh} now={now} /> : null}
        </div>
      ) : null}
      <PropContext.Provider value={onProp}>
        {questions.map((x, i) => <Question key={x.q.id || i} item={x} now={now} readOnly={readOnly} off={propsOff} words={words} entryRef={entryRef} />)}
      </PropContext.Provider>
    </div>
  );
}

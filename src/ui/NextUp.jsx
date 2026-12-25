// What the progress widget's pill opens: the next item to decide, one at a
// time. It stays open while the reader works through them. When nothing is
// left it offers to tell the thread that asked for the review (TellThread,
// in the whole panel too), and says how that went: sent, whether anyone is
// there to hear it, and, once the thread has acknowledged it, the widget
// puts the box away.

import { useContext } from 'react';
import { DraftsContext, OffContext } from '../doc/context.mjs';
import { failText, needsReload } from './error-text.mjs';
import { useLive } from '../live/live-context.mjs';
import { useCompleteReview } from './review-saves.mjs';

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// what is typed and not saved, which the thread wouldn't get
function useUnsaved() {
  const drafts = useContext(DraftsContext);
  return drafts.useHeld().filter((key) => drafts.now(key)?.text.trim()).length;
}

// `tellRef`: a ref to its button. `onSent`: once it is sent, and the button that had focus has gone
export function TellThread({ view, words, tellRef, onSent }) {
  const { at, received, listening } = view.completion;
  const [send, { loading, error }] = useCompleteReview();
  const off = useContext(OffContext);
  const { reload } = useLive();
  const unsaved = useUnsaved();
  if (received) return <p className="pw-said" role="status">{`The ${words.agent} has your review.`}</p>;
  if (at) {
    return (
      <p className="pw-said" role="status">
        <strong>Sent.</strong>
        {listening ? ` Waiting for the ${words.agent} to pick it up…` : ` The ${words.agent} isn’t listening right now. It’s saved, and it gets it when it next looks at this review.`}
      </p>
    );
  }
  return (
    <>
      {view.nWait ? <p className="pw-said">{`${count(view.nWait, 'question is', 'questions are')} still waiting for an answer.`}</p> : null}
      {unsaved ? <p className="pw-said pw-warn">{`${count(unsaved, 'text')} you typed ${unsaved === 1 ? 'isn’t' : 'aren’t'} saved, so the ${words.agent} won’t get ${unsaved === 1 ? 'it' : 'them'}.`}</p> : null}
      {/* aria-disabled, not disabled, which would drop the focus that is on it */}
      <button type="button" className="pw-tell" aria-disabled={loading || off ? 'true' : undefined} ref={tellRef} onClick={() => { if (!loading && !off) send().then((r) => { if (r) onSent(); }); }}>{loading ? 'Sending…' : `Tell the ${words.agent} I’m done`}</button>
      {off ? <p className="pw-said">{`${off}.`}</p> : null}
      {error && !loading ? (
        <p className="pw-said pw-warn" role="alert">
          {failText('Not sent', error)}
          {needsReload(error) ? <>{' '}<button type="button" className="rv-btn rv-small" onClick={() => reload()}>Reload</button></> : null}
        </p>
      ) : null}
    </>
  );
}

// `item`: the next one, as a button that goes to it; null when nothing is left
export function NextUp({ ref, view, words, item, tellRef, onFocusIn, onAll, onQuestions, onClose }) {
  const n = view.rows.length;
  const { nFresh } = view;
  return (
    // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions -- Escape closes it from anything in it
    <section className="pw-next" aria-label="Next to decide" tabIndex={-1} ref={ref} onFocus={() => onFocusIn(true)} onBlur={(e) => { if (e.relatedTarget) onFocusIn(e.currentTarget.contains(e.relatedTarget)); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="pw-next-head">
        <p className="pw-title" role="status">{n ? `Next to decide${view.nextWaits ? ', once your question is answered' : ''}` : 'Everything is decided'}</p>
        <button type="button" className="pw-close" aria-label="Close" onClick={onClose}>×</button>
      </div>
      {item ?? <div className="pw-done"><TellThread view={view} words={words} tellRef={tellRef} onSent={() => ref.current?.focus({ preventScroll: true })} /></div>}
      <div className="pw-next-foot">
        <button type="button" className="pw-link pw-all" onClick={onAll}>{n > 1 ? `See all ${n}` : 'See the list'}</button>
        {view.qs.length || view.outs.length ? <button type="button" className="pw-link pw-to-qs" onClick={onQuestions}>{nFresh ? `${nFresh} new` : `Questions (${view.qs.length})`}</button> : null}
      </div>
    </section>
  );
}

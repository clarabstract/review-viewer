// The next thing to decide, in the progress widget's pill: one line that goes
// to it, cut short where it is too long. When nothing is left the same place
// offers to tell the thread that asked for the review, and says how that
// went. What doesn't fit on the line is said in the whole panel (TellThread),
// which the line then opens.

import { useContext, useEffect } from 'react';
import { DraftsContext, OffContext } from '../doc/context.mjs';
import { failText, needsReload } from './error-text.mjs';
import { useLive } from '../live/live-context.mjs';
import { useCompleteReview } from './review-saves.mjs';

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Telling the thread, once for the pill and the panel: { send, loading, error, off, unsaved }.
// unsaved: how much is typed and not saved, which the thread wouldn't get.
// `left`: how many are left to decide. Any at all, and an earlier refusal is over.
export function useTell(left) {
  const [send, { loading, error, reset }] = useCompleteReview();
  useEffect(() => { if (left && error) reset(); }, [left, error, reset]);
  const off = useContext(OffContext);
  const drafts = useContext(DraftsContext);
  const unsaved = drafts.useHeld().filter((key) => drafts.now(key)?.text.trim()).length;
  return { send, loading, error: loading ? null : error, off, unsaved };
}

// `onSent`: once it is sent, and the button that had focus has gone
export function TellThread({ view, words, tell, onSent }) {
  const { at, received, listening, telling, link } = view.completion;
  const { send, loading, error, off, unsaved } = tell;
  const { reload } = useLive();
  if (received) return <p className="pw-said" role="status">{`The ${words.agent} has your review.`}</p>;
  if (at) {
    return (
      <p className="pw-said" role="status">
        <strong>Saved.</strong>
        {listening ? ` Waiting for the ${words.agent} to pick it up…`
          : telling ? ` The ${words.agent} didn’t pick it up, so its session is being sent a message to wake it…`
            : <>{` The ${words.agent} hasn’t picked it up, and nothing is listening. `}{link ? <><a href={link} target="_blank" rel="noreferrer">{`Open the ${words.agent}’s session`}</a> and say you’re done.</> : `Tell the ${words.agent} yourself that you’re done.`}</>}
      </p>
    );
  }
  return (
    <>
      {view.nWait ? <p className="pw-said">{`${count(view.nWait, 'question is', 'questions are')} still waiting for an answer.`}</p> : null}
      {unsaved ? <p className="pw-said pw-warn">{`${count(unsaved, 'text')} you typed ${unsaved === 1 ? 'isn’t' : 'aren’t'} saved, so the ${words.agent} won’t get ${unsaved === 1 ? 'it' : 'them'}.`}</p> : null}
      {/* aria-disabled, not disabled, which would drop the focus that is on it */}
      <button type="button" className="pw-tell" aria-disabled={loading || off ? 'true' : undefined} onClick={() => { if (!loading && !off) send().then((r) => { if (r) onSent(); }); }}>{loading ? 'Sending…' : `Tell the ${words.agent} I’m done`}</button>
      {off ? <p className="pw-said">{`${off}.`}</p> : null}
      {error ? (
        <p className="pw-said pw-warn" role="alert">
          {failText('Not sent', error)}
          {needsReload(error) ? <>{' '}<button type="button" className="rv-btn rv-small" onClick={() => reload()}>Reload</button></> : null}
        </p>
      ) : null}
    </>
  );
}

// The line. `item`: what is next, { id, name, title } (name as drawn, title in full), or null when nothing is left.
export function NextUp({ ref, view, words, tell, item, onItem, onAll }) {
  const { at, received, listening, telling } = view.completion;
  const line = (text, onClick, more) => (
    <button type="button" className="pw-go" ref={ref} onClick={onClick} {...more}>
      <span className="pw-go-text" aria-live="polite">{text}</span>
    </button>
  );
  if (item) return line(<>{view.nextWaits ? 'Once answered: ' : <span className="doc-sr-only">Next: </span>}{item.name}</>, onItem, { 'data-id': item.id, title: view.nextWaits ? `Your question on it isn’t answered yet: ${item.title}` : item.title });
  if (received) return line(`The ${words.agent} has your review`, onAll);
  // never that it has it, or was sent it, until it says so
  if (at) return line(listening ? `Waiting for the ${words.agent}…` : telling ? `Waking the ${words.agent}…` : 'Not picked up. What to do', onAll);
  if (tell.error) return line('Not sent. See why', onAll);
  // something to know first: the panel says it, above the same button
  const ask = view.nWait || tell.unsaved || tell.off;
  return line(tell.loading ? 'Sending…' : `Tell the ${words.agent} I’m done${ask ? '…' : ''}`, ask ? onAll : () => { if (!tell.loading) tell.send(); }, { 'data-tell': '' });
}

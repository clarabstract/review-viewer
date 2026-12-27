// Text typed and not saved whose box the page no longer has: what it was about has gone, or is not asked about now. Shown
// in the progress widget to copy or discard, and nowhere dropped by itself.

import { useContext, useState } from 'react';
import { DocumentContext, DraftsContext, ReviewContext } from '../doc/context.mjs';

// the box a draft's key is for: { target, box }
function boxOf(key) {
  const [, about, panel] = /^ia:(.+)\|(ask|comment)$/.exec(key) ?? [];
  if (about) return { target: about, box: panel };
  const [, rated] = /^att:(.+)\|(?:decision|hint)$/.exec(key) ?? [];
  if (rated) return { target: rated, box: 'rating' };
  const [, target, box] = /^(.+)\|(answer|missing|overrule)$/.exec(key) ?? [];
  return target ? { target, box } : null; // the reviewer settings' are always there
}

function hasBox({ target, box }, { index, selection, ratings }, items) {
  const accepts = items.find((i) => i.target === target)?.accepts;
  if (box !== 'rating' && !index.known(target, false)) return false; // its controls go before the page is updated
  switch (box) {
    case 'rating': return Boolean(ratings[target]);
    case 'answer': return Boolean(accepts?.includes('answer') || (/^note:/.test(target) && index.answer(target)?.answer));
    case 'missing': return Boolean(accepts?.includes('cases')) && selection.get(target).level === 'high';
    case 'overrule': return Boolean(accepts?.includes('verdict')) && !index.answer(target)?.comment;
    default: return true;
  }
}

// the keys of those drafts
export function useDraftsLeft() {
  const review = useContext(ReviewContext);
  const { document } = useContext(DocumentContext);
  const drafts = useContext(DraftsContext);
  const held = drafts.useHeld();
  if (!review || !held.length) return [];
  const items = Object.values(document.items);
  return held.filter((key) => {
    const at = boxOf(key);
    return at && drafts.now(key)?.text.trim() && !hasBox(at, review, items);
  });
}

function Left({ id }) {
  const { index } = useContext(ReviewContext);
  const drafts = useContext(DraftsContext);
  const d = drafts.useDraftOf(id);
  const [copied, setCopied] = useState('');
  if (!d) return null;
  const copy = () => navigator.clipboard.writeText(d.text).then(() => setCopied('Copied'), () => setCopied('Not copied: select the text instead'));
  return (
    <li>
      <p>{d.about ?? index.label(boxOf(id).target)}</p>
      <blockquote>{d.text}</blockquote>
      <p>
        {navigator.clipboard && <button type="button" className="rv-btn rv-small" onClick={copy}>Copy</button>}
        {' '}
        <button type="button" className="rv-btn rv-small" onClick={() => drafts.change(id, () => null)}>Discard</button>
        {' '}
        <span role="status">{copied}</span>
      </p>
    </li>
  );
}

export function DraftsLeft({ keys }) {
  if (!keys.length) return null;
  return (
    <details className="pw-drafts">
      <summary>{`${keys.length} unsaved ${keys.length === 1 ? 'text' : 'texts'} with no box on the page now`}</summary>
      <ul>{keys.map((key) => <Left key={key} id={key} />)}</ul>
    </details>
  );
}

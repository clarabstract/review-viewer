// One speech bubble in the head of everything that can be asked about or
// commented on, with how much is said there. It opens the panel
// (Panel.jsx), which shows the thread and offers a question or a
// comment. In a preview it opens the panel over it.

import { useContext } from 'react';
import { OpenThreadContext, PreviewedContext } from '../doc/context.mjs';
import { Icon } from '../doc/icons.jsx';
import { useSpot } from '../doc/spots.mjs';

// `how`: 'flex' in an item's head, 'row' on a block, 'head' in a heading
export function Acts({ view, how }) {
  const { openPanel } = useContext(OpenThreadContext);
  const preview = useContext(PreviewedContext);
  const { target, name, comments, outcome, questions, waiting, fresh } = view;
  // where a thread opened from elsewhere (the progress widget, Edit first) opens its panel
  const anchor = useSpot([`bubble:${target}`]);
  if (!view.known || (preview && target.startsWith('at:'))) return null; // a part of the walkthrough is acted on in the page itself
  // an outcome shows under the comment; on its own (an overruled choice) it counts by itself
  const total = comments + (outcome && !comments ? 1 : 0) + questions;
  const parts = [];
  if (comments) parts.push('your comment');
  if (outcome) parts.push('the outcome');
  if (questions) parts.push(`${questions} question${questions === 1 ? '' : 's'}${waiting ? ` (${waiting} waiting)` : ''}`);
  if (fresh) parts.push(`${fresh} new`);
  return (
    // a press here is for the panel it opens, which a press elsewhere closes (Panel.jsx)
    <span className={`ia-acts ia-${how}`} data-target={target} onPointerDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        ref={anchor}
        className={`ia-bubble ia-mark${total ? ' ia-has' : ''}${fresh ? ' ia-new' : ''}`}
        aria-haspopup="dialog"
        aria-label={total ? `Show ${parts.join(', ')} on ${name}` : `Ask or comment on ${name}`}
        title={total ? undefined : 'Ask or comment'}
        onClick={(e) => {
          e.preventDefault();
          openPanel(target, e.currentTarget, preview);
        }}
      >
        <Icon name="comment" size={15} />
        {total ? <span className="ia-count">{String(total)}</span> : null}
        {fresh ? <span className="ia-new-tag">new</span> : null}
      </button>
    </span>
  );
}

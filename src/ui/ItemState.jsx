// Where things stand, on the page itself: an icon on each card that has
// something to decide and on each row of a list that names items, how many
// of a list are still open, how much is left in the header, and the line
// about notes still to decide. All of it from the review's selection
// (select-review.mjs); without a review there is nothing to say.

import { useContext } from 'react';
import { ReviewContext, useDocument } from '../doc/context.mjs';
import { Icon } from '../doc/icons.jsx';
import { STATE_LABEL } from '../select-review.mjs';

const useSelection = () => useContext(ReviewContext)?.selection ?? null;
// a row's state, which its list draws it by; undefined without a review, and for a target the page doesn't have
export const useStateOf = (target) => {
  const selection = useSelection();
  return selection?.targets[target]?.state;
};

export function StateIcon({ state }) {
  return (
    <>
      <Icon name={state} size={15} />
      <span className="doc-sr-only">{STATE_LABEL[state]}</span>
    </>
  );
}

export const CardState = ({ state }) => (
  <span className="doc-state doc-card-state" data-state={state} title={STATE_LABEL[state]}>
    <StateIcon state={state} />
  </span>
);

// How much is left, as the pill and the page's header say it.
export const leftText = ({ left }) => (left ? `${left} left to decide` : 'All decided');

export function LeftToDecide() {
  const selection = useSelection();
  return (
    <span className="doc-left" data-left-count="" data-done={selection && !selection.left ? '' : undefined}>
      {selection && (
        <>
          {selection.left ? null : <Icon name="decided" />}
          {leftText(selection)}
        </>
      )}
    </span>
  );
}

// "N of M left" on a list whose rows name items; without a review, the document's own count
export function OpenCount({ count, targets }) {
  const selection = useSelection();
  const { open, total } = selection && targets.length ? selection.count(targets) : {};
  return (
    <span className="doc-list-count" data-open-count={targets.length ? '' : undefined}>
      {total === undefined ? String(count) : open ? `${open} of ${total} left` : <><Icon name="decided" />{' all decided'}</>}
    </span>
  );
}

// said only while some of its notes are still to decide
export function SummaryLive() {
  const { targets, one, many } = useDocument().summaryLive;
  const selection = useSelection();
  const open = selection ? selection.count(targets).open : 0;
  return (
    <p className="summary-live" data-live-left="" hidden={!open}>
      {open ? (open === 1 ? one : many).replace('{n}', String(open)) : null}
    </p>
  );
}

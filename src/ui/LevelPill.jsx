// A target's attention rating, in its head: an eye (eye-off for Skip), its
// word, and an info mark that says there is a why behind it (a phone has no
// tooltip). It opens the popup that says why (Attention.jsx).
//
// A page may say a level of its own on an item (levelMark): one nobody
// rated, such as a planner note's. On a rated target the pill replaces it.
// Elsewhere it is a button for the same popup: the rating of the item the
// target is about when that is rated, else a line saying there is none.

import { useContext, useId } from 'react';
import { ActionsContext, OpenPillContext } from '../doc/context.mjs';
import { Icon } from '../doc/icons.jsx';
import { useSpot } from '../doc/spots.mjs';

const LABEL = { review: 'Look', maybe: 'Maybe', skip: 'Skip' };
export const levelText = (level) => LABEL[level] || level;

function PillButton({ target, mark, className, title, spot = null, children, ...rest }) {
  const { togglePill } = useContext(ActionsContext);
  const key = useId();
  const open = useContext(OpenPillContext)?.key === key;
  const ref = useSpot([spot]);
  return (
    <button
      type="button"
      ref={ref}
      className={className}
      aria-haspopup="dialog"
      aria-expanded={open}
      title={title}
      onClick={(e) => {
        // a click on it means nothing else to the page
        e.preventDefault();
        e.stopPropagation();
        togglePill({ key, id: target, el: e.currentTarget, mark });
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

// `outdated`: it was rated Skip before its words changed, so the level is only where it is drawn until it is rated again.
export function LevelPill({ target, level, outdated = false }) {
  const says = `${levelText(level)}${outdated ? ', rating out of date' : ''}`;
  return (
    <PillButton target={target} spot={`pill:${target}`} className="rv-att-pill" data-level={level || ''} title={`Attention: ${says}. Click for why.`}>
      <Icon name={level === 'skip' ? 'skip' : 'review'} size={13} />
      <span>{levelText(level) ? says : '?'}</span>
      <Icon name="info" size={12} className="rv-icon rv-att-info" />
    </PillButton>
  );
}

// `view`: the item's (item-view.mjs), null without a review: then it is words alone. `about`: the target it is about.
export function LevelMark({ mark, view, about }) {
  if (!view?.target) return <span className="doc-level-mark" data-level-mark="">{mark}</span>;
  if (view.rated) return null;
  return (
    <PillButton target={about ?? view.target} mark={mark} className="doc-level-mark rv-att-mark" data-level-mark="" title={`Attention: ${mark}. Click for why.`}>
      {mark}
    </PillButton>
  );
}

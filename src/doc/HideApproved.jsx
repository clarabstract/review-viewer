// Hide approved, on a list of findings, and what keeps the reader's place
// when something is hidden.

import { Component, useContext } from 'react';
import { DocumentContext, FiltersContext, ReviewContext, ScopeContext, SpotsContext, ViewContext } from './context.mjs';
import { domOf } from './folds.mjs';
import { focusOn, useSpot } from './spots.mjs';

// `hidden`: how many of the list's findings are left out. `all`: there is
// nothing else to show of the list. `approved`: the list itself is. While Hide
// finished items is on the findings are hidden too, so this shows as pressed,
// and pressing it brings them back by turning off both.
export function HideApproved({ hidden, all, approved }) {
  const { openOnly, setOpenOnly, hideApproved, setHideApproved } = useContext(FiltersContext);
  const on = openOnly || hideApproved;
  const spot = useSpot([`hide:${domOf(useContext(ScopeContext))}`]);
  const press = () => {
    setHideApproved(!on);
    if (on) setOpenOnly(false);
  };
  const count = all ? `${hidden} finding${hidden === 1 ? '' : 's'} hidden` : `${hidden} hidden`;
  return (
    <span className="doc-hide">
      <span className="doc-hide-said" role="status">{hidden ? `${all && approved ? 'Approved · ' : ''}${count}` : ''}</span>
      <button type="button" className="rv-btn" data-hide-approved="" ref={spot} aria-pressed={String(on)} onClick={press}>Hide approved</button>
    </span>
  );
}

const shows = (el) => el.getClientRects().length > 0;

// Around a press that hides what was pressed: the page stays where it is, and
// focus goes to the next item left in the list, else to the list's switch. A
// class, because only getSnapshotBeforeUpdate runs before the page changes.
class Keep extends Component {
  getSnapshotBeforeUpdate(was) {
    if (!this.props.on && !was.on) return null;
    const el = document.activeElement;
    // the items and the section it is in, innermost first
    const parts = this.parts().filter((p) => p.el.contains(el)).reverse().map((p) => ({ ...p, ...edges(p.el) }));
    if (!parts.length || !shows(el)) return null;
    const { top, bottom } = edges(el);
    return bottom > 0 && top < window.innerHeight ? { el, top, parts } : null;
  }

  componentDidUpdate(_props, _state, was) {
    if (!was) return;
    if (was.el.isConnected && shows(was.el)) {
      stay(edges(was.el).top - was.top);
      return;
    }
    // what went was in this: the item, or the list when only its approval box did
    const around = was.parts.filter((p) => p.el.isConnected);
    const part = around.find((p) => shows(p.el));
    if (!part) return;
    // what follows stays where it was, or the top of the list if that was in view
    const gone = around[around.indexOf(part) - 1];
    const { spots } = this.props;
    const items = this.parts().filter((p) => p.item && p.el !== part.el && part.el.contains(p.el) && shows(p.el));
    const next = gone && (items.find((i) => gone.el.compareDocumentPosition(i.el) & Node.DOCUMENT_POSITION_FOLLOWING) ?? items.at(-1));
    // an item's speech bubble is the first control in it
    const to = next ? spots.inside(`bubble:${next.item.target}`, next.el) ?? next : spots.inside(`hide:${part.id}`, part.el);
    if (to) focusOn(to);
    if (part.top < 0 && !items.length) stay(edges(part.el).bottom - part.bottom);
    else if (gone && gone.top < 0 && next && edges(next.el).top < gone.bottom) stay(edges(next.el).top - gone.bottom);
  }

  // the items and sections of the page, in its order: [{ id, el, item }]
  parts() {
    const { spots, places } = this.props;
    return spots.parts().map((p) => ({ ...p, ...places.get(p.id) })).filter((p) => p.item || p.section);
  }

  render() {
    return null;
  }
}
const edges = (el) => {
  const { top, bottom } = el.getBoundingClientRect();
  return { top, bottom };
};
const stay = (moved) => {
  if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: 'instant' });
};

export function KeepPlace() {
  useContext(ReviewContext); // drawn again with every answer
  const { openOnly, hideApproved } = useContext(FiltersContext);
  const view = useContext(ViewContext); // Must look and Normal leave an accepted choice out (hidden.mjs)
  return <Keep on={openOnly || hideApproved || view === 'high' || view === 'default'} spots={useContext(SpotsContext)} places={useContext(DocumentContext).places} />;
}

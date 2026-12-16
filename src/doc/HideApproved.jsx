// Hide approved, on a list of findings, and what keeps the reader's place
// when something is hidden.

import { Component, useContext } from 'react';
import { FiltersContext, ReviewContext } from './context.mjs';

// `hidden`: how many of the list's findings are left out. `all`: there is
// nothing else to show of the list. `approved`: the list itself is. While Hide
// finished items is on the findings are hidden too, so this shows as pressed,
// and pressing it brings them back by turning off both.
export function HideApproved({ hidden, all, approved }) {
  const { openOnly, setOpenOnly, hideApproved, setHideApproved } = useContext(FiltersContext);
  const on = openOnly || hideApproved;
  const press = () => {
    setHideApproved(!on);
    if (on) setOpenOnly(false);
  };
  const count = all ? `${hidden} finding${hidden === 1 ? '' : 's'} hidden` : `${hidden} hidden`;
  return (
    <span className="doc-hide">
      <span className="doc-hide-said" role="status">{hidden ? `${all && approved ? 'Approved · ' : ''}${count}` : ''}</span>
      <button type="button" className="rv-btn" data-hide-approved="" aria-pressed={String(on)} onClick={press}>Hide approved</button>
    </span>
  );
}

const shows = (el) => el.getClientRects().length > 0;
const PARTS = 'main .doc-item, main .doc-section';
const CONTROLS = 'button:not([disabled]), summary, a[href], textarea, input';

// Around a press that hides what was pressed: the page stays where it is, and
// focus goes to the next item left in the list, else to the list's switch. A
// class, because only getSnapshotBeforeUpdate runs before the page changes.
class Keep extends Component {
  getSnapshotBeforeUpdate(was) {
    if (!this.props.on && !was.on) return null;
    const el = document.activeElement;
    if (!el?.closest('main') || !shows(el)) return null;
    const parts = [];
    for (let p = el.closest(PARTS); p; p = p.parentElement.closest(PARTS)) parts.push({ el: p, ...edges(p) });
    const { top, bottom } = edges(el);
    return bottom > 0 && top < window.innerHeight ? { el, top, parts } : null;
  }

  componentDidUpdate(_props, _state, was) {
    if (!was) return;
    if (was.el.isConnected && shows(was.el)) {
      stay(edges(was.el).top - was.top);
      return;
    }
    // what went was in this: the item, or the list when only its Approve list did
    const around = was.parts.filter((p) => p.el.isConnected);
    const part = around.find((p) => shows(p.el));
    if (!part) return;
    // what follows stays where it was, or the top of the list if that was in view
    const gone = around[around.indexOf(part) - 1];
    const items = [...part.el.querySelectorAll('.doc-item')].filter(shows);
    const next = gone && (items.find((i) => gone.el.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING) ?? items.at(-1));
    const to = (next && [...next.querySelectorAll(CONTROLS)].find(shows)) ?? part.el.querySelector('[data-hide-approved]');
    to?.focus({ preventScroll: true });
    if (part.top < 0 && !items.length) stay(edges(part.el).bottom - part.bottom);
    else if (gone && gone.top < 0 && next && edges(next).top < gone.bottom) stay(edges(next).top - gone.bottom);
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
  return <Keep on={openOnly || hideApproved} />;
}

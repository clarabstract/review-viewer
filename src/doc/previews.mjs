// What a link to something on the page (ItemLink.jsx) or a diagram's box
// needs to preview what it names: usePreview gives it the handlers, and the
// popover they open (src/client/Previews.jsx) is one for the whole page.

import { useContext } from 'react';
import { DocumentContext, FollowContext, PreviewsContext, ScopeContext, usePlace } from './context.mjs';

// Whether a link in this scope (folds.mjs) is already inside what it names,
// on its own entry or on a copy: a preview would show what is around it.
function isInside(scope, dom, holders) {
  if (!scope) return false;
  const around = scope.split(' > ').map((s) => s.split(' ')[0]);
  const held = holders.get(around[0]);
  return around.includes(dom) || held?.section === dom || Boolean(held?.items.includes(dom));
}

// The handlers of an element that previews `what`: { dom }, the element id
// of something on the page, or { gone }, a comparison's row for an item that
// no longer is, or { why }, a tag's explanation. None for null, and none in a preview.
//   tap      what a tap does: 'preview' (the first previews, the second follows the link),
//            'follow' (it follows the link) or 'only' (it previews, and a second puts it away)
//   big      beside a target this can be wide, the preview goes by the pointer
//   to       the element id on the page it is a link to, where a click that isn't a preview's goes
//   onClick  what the element does of its own on a click, before it goes there
export function usePreview(what, { tap = 'preview', big = false, to = null, onClick } = {}) {
  const follow = useContext(FollowContext);
  const previews = useContext(PreviewsContext);
  const holders = useContext(DocumentContext)?.holders;
  const scope = useContext(ScopeContext);
  const inPreview = usePlace() === 'preview';
  const go = (e) => {
    onClick?.(e);
    if (to != null) follow(e, to);
  };
  if (!previews || !what || inPreview) return onClick || to != null ? { onClick: go } : {};
  // worked out when something happens, not for every link drawn
  const when = (f) => (e) => { if (what.dom == null || !isInside(scope, what.dom, holders)) f(e); };
  return {
    onPointerEnter: when((e) => previews.enter(e, what, big)),
    ...(big ? { onPointerMove: previews.move } : {}),
    onPointerLeave: previews.leave,
    onPointerDown: previews.press,
    onFocus: when((e) => previews.focus(e, what)),
    onBlur: previews.blur,
    onKeyDown: previews.key,
    onClick: (e) => {
      when(() => previews.click(e, what, { tap, big }))(e);
      go(e);
    },
  };
}

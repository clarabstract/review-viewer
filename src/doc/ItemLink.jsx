// A link to something on the page, wherever there is one: in prose, in a
// list of changes, in a reply, in the contents. It leads with the icon of the
// kind of thing it goes to, which says the kind in words to a screen reader,
// and previews what it names (previews.mjs).

import { useContext } from 'react';
import { DocumentContext } from './context.mjs';
import { KindIcon } from './icons.jsx';
import { kindOf, kindOfGone } from './kinds.mjs';
import { usePreview } from './previews.mjs';

//   to       the element id it goes to; one that is nothing on the page is a plain link
//   icon     false where the kind's icon is right beside it already: it is then said in words alone
//   preview  false where it previews nothing
//   tap      what a tap does (previews.mjs)
// and the anchor's own attributes.
export function ItemLink({ to, icon = true, preview = true, tap, onClick, className = '', children, ...rest }) {
  const what = useContext(DocumentContext)?.places.get(to);
  const handlers = usePreview(preview && what ? { dom: to } : null, { tap, to, onClick });
  const kind = what ? kindOf(what) : null;
  const drawn = Boolean(kind && icon);
  return (
    <a className={`ref${className && ` ${className}`}`} href={`#${to}`} aria-description={kind && !icon ? kind.words : undefined} {...rest} {...handlers}>
      {drawn && <KindIcon kind={kind} />}
      {children}
    </a>
  );
}

// An item that is no longer on the page, where a link to it would be: its
// kind's icon and its name, and a preview of what it was. `row`: the comparison's.
export function GoneItem({ row, children }) {
  const handlers = usePreview({ gone: row }, { tap: 'only' });
  return (
    // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- goes nowhere: focus is what shows its preview
    <span className="ref ref-gone" tabIndex={0} {...handlers}>
      <KindIcon kind={kindOfGone(row)} />
      {children}
    </span>
  );
}

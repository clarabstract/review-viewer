// The restricted prose a ReviewDoc's text is written in: paragraphs split by a
// blank line, `code` in backticks, and {references} to items on the page,
// which link to them. A reference to nothing on the page shows as code, and
// so does code that names nothing there; code that is exactly the name of an
// item (its id, or one of its `refs`) links to it.
// Commits named in it are marked (Refs).

import { Fragment, memo } from 'react';
import { linkOf } from '../document-data.mjs';
import { Refs } from '../ui/Refs.jsx';
import { useDocument } from './context.mjs';
import { ItemLink } from './ItemLink.jsx';

const PARTS = /(`[^`]*`|\{[^{}]+\})/;

// `control`: the text is in a link, a button or a summary, which is what takes focus and taps.
// `links`: false in a link, which can hold no other: what it names is code there.
// `afterIcon`: an icon of the kind stands before the text, so a link it starts with has none.
function Inline({ text, control = false, links = true, afterIcon = false }) {
  const document = useDocument();
  const named = (name, to, label, first) => (to && !links ? <code>{label}</code> : to ? (
    <ItemLink to={to.dom} icon={!(first && afterIcon)}>
      <code><Refs text={label} control /></code>
    </ItemLink>
  ) : (
    <code><Refs text={name} control={control} /></code>
  ));
  return String(text ?? '')
    .replace(/\s*\n\s*/g, ' ')
    .split(PARTS)
    .filter(Boolean)
    .map((part, i) => {
      if (/^`[^`]*`$/.test(part)) {
        const name = part.slice(1, -1);
        return <Fragment key={i}>{named(name, linkOf(document, name), name, i === 0)}</Fragment>;
      }
      const ref = /^\{([^{}]+)\}$/.exec(part);
      const to = ref && linkOf(document, ref[1]);
      // braces around words that name nothing are just braces
      if (to || (ref && !/\s/.test(ref[1]))) return <Fragment key={i}>{named(ref[1], to, to?.label ?? ref[1], i === 0)}</Fragment>;
      return <Refs key={i} text={part} control={control} />;
    });
}

export const paragraphsOf = (text) =>
  String(text ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

export const Prose = memo(function Prose({ text }) {
  return paragraphsOf(text).map((p, i) => (
    <p key={i}>
      <Inline text={p} />
    </p>
  ));
});

// Prose as one run of text, its paragraphs joined by a space (fields, tags).
export const InlineProse = memo(function InlineProse({ text, control, links, afterIcon }) {
  return <Inline text={paragraphsOf(text).join(' ')} control={control} links={links} afterIcon={afterIcon} />;
});

// The restricted prose a ReviewDoc's text is written in: paragraphs split by a
// blank line, `code` in backticks, and {references} to items on the page,
// which link to them. A reference to nothing on the page shows as code, and
// so does code that names nothing there; code that is exactly the name of an
// item (its id, or one of its `refs`) links to it.
// `links` maps a reference to { dom, label }.

const PARTS = /(`[^`]*`|\{[^{}]+\})/;

export function Inline({ text, links }) {
  return String(text ?? '')
    .replace(/\s*\n\s*/g, ' ')
    .split(PARTS)
    .map((part, i) => {
      if (/^`[^`]*`$/.test(part)) {
        const name = part.slice(1, -1);
        const to = links?.get(name);
        return to ? (
          <a key={i} className="ref" href={`#${to.dom}`}>
            <code>{name}</code>
          </a>
        ) : (
          <code key={i}>{name}</code>
        );
      }
      const ref = /^\{([^{}]+)\}$/.exec(part);
      if (ref && (links?.has(ref[1]) || !/\s/.test(ref[1]))) { // braces around words that name nothing are just braces
        const to = links?.get(ref[1]);
        return to ? (
          <a key={i} className="ref" href={`#${to.dom}`}>
            <code>{to.label ?? ref[1]}</code>
          </a>
        ) : (
          <code key={i}>{ref[1]}</code>
        );
      }
      return part;
    });
}

export const paragraphsOf = (text) =>
  String(text ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

export function Prose({ text, links }) {
  return paragraphsOf(text).map((p, i) => (
    <p key={i}>
      <Inline text={p} links={links} />
    </p>
  ));
}

// Prose as one run of text, its paragraphs joined by a space (fields, tags).
export function InlineProse({ text, links }) {
  return <Inline text={paragraphsOf(text).join(' ')} links={links} />;
}

// Text with the commits named in it marked: a hash, a version tag, HEAD~2.
// What looks like one is looked up (git-refs.mjs), and what the folder's
// repository doesn't have stays plain text. GitRefs.jsx shows a marked one's
// message on hover, focus or tap.

import { createContext, Fragment, memo, useContext, useMemo } from 'react';
import { refsIn, segments } from './git-refs.mjs';

// The hook that finds a commit (src/client/commits.mjs), or null with no server
// to ask. Given by the page, so that the server, which draws this too, doesn't
// load the page's GraphQL client.
export const CommitsContext = createContext(null);

// Text with the commits `commitOf` knows as elements.
const marked = (text, { commitOf, compared = false, control = false }) => segments(text, compared, commitOf).map((p, i) => (typeof p === 'string' ? p : (
  <span key={i} className="git-ref" data-git-ref={p.ref} aria-describedby="git-ref-pop" tabIndex={control ? undefined : 0}>{p.ref}</span>
)));

function Marked({ text, refs, compared, control }) {
  const useCommits = useContext(CommitsContext);
  return marked(text, { commitOf: useCommits(refs), compared, control });
}

// `compared`: HEAD alone counts. `control`: the text is in a link or a button,
// which is what takes focus and taps.
export const Refs = memo(function Refs({ text, compared = false, control = false }) {
  const served = useContext(CommitsContext);
  const s = text == null ? '' : String(text);
  if (!served) return s;
  const refs = refsIn(s, compared).join(',');
  return refs ? <Marked text={s} refs={refs} compared={compared} control={control} /> : s;
});

// Highlighted code (src/highlight.mjs has the shape of `lines`): an element a
// token, its text as `draw` gives it.
const drawTokens = (tokens, draw) => tokens.map((token, i) => {
  if (typeof token === 'string') return <Fragment key={i}>{draw(token)}</Fragment>;
  const [className, ...inside] = token;
  return <span key={i} className={className}>{drawTokens(inside, draw)}</span>;
});
const asText = (text) => text;
const CodeLines = ({ lines, draw = asText }) => (
  <code>
    {lines.map(({ tokens, indent }, i) => (
      <span key={i} className="cl" style={indent ? { '--i': indent } : undefined}>{drawTokens(tokens, draw)}</span>
    ))}
  </code>
);

const refsInTokens = (tokens) => tokens.flatMap((t) => (typeof t === 'string' ? refsIn(t) : refsInTokens(t.slice(1))));

function MarkedCode({ lines, refs }) {
  const useCommits = useContext(CommitsContext);
  const commitOf = useCommits(refs);
  return <CodeLines lines={lines} draw={(text) => marked(text, { commitOf })} />;
}
// Code highlighted by the server.
export const Code = memo(function Code({ lines }) {
  const served = useContext(CommitsContext);
  const refs = useMemo(() => (served ? lines.flatMap((l) => refsInTokens(l.tokens)).join(',') : ''), [served, lines]);
  return refs ? <MarkedCode lines={lines} refs={refs} /> : <CodeLines lines={lines} />;
});

// A reply or an outcome: the server drew and escaped it, and marked the commits in it.
export const Html = ({ html, className, tag: Tag = 'div' }) => <Tag className={className} dangerouslySetInnerHTML={{ __html: html || '' }} />;

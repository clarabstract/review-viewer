// Text with the commits named in it marked: a hash, a version tag, HEAD~2.
// What looks like one is looked up (git-refs.mjs), and what the folder's
// repository doesn't have stays plain text. GitRefs.jsx shows a marked one's
// message on hover, focus or tap.

import { createContext, useContext } from 'react';
import { markRefs, refsIn, refsInHtml, segments } from './git-refs.mjs';

// The hook that finds a commit (src/client/commits.mjs), or null with no server
// to ask. Given by the page, so that the server, which draws this too, doesn't
// load the page's GraphQL client.
export const CommitsContext = createContext(null);

function Marked({ text, refs, compared, control }) {
  const useCommits = useContext(CommitsContext);
  return segments(text, compared, useCommits(refs)).map((p, i) => (typeof p === 'string' ? p : (
    <span key={i} className="git-ref" data-git-ref={p.ref} aria-describedby="git-ref-pop" tabIndex={control ? undefined : 0}>{p.ref}</span>
  )));
}

// `compared`: HEAD alone counts. `control`: the text is in a link or a button,
// which is what takes focus and taps.
export function Refs({ text, compared = false, control = false }) {
  const served = useContext(CommitsContext);
  const s = text == null ? '' : String(text);
  if (!served) return s;
  const refs = refsIn(s, compared).join(',');
  return refs ? <Marked text={s} refs={refs} compared={compared} control={control} /> : s;
}

function MarkedCode({ html, refs, className }) {
  const useCommits = useContext(CommitsContext);
  return <code className={className} dangerouslySetInnerHTML={{ __html: markRefs(html, useCommits(refs)) }} />;
}
// Code highlighted by the server.
export function Code({ html }) {
  const served = useContext(CommitsContext);
  const refs = served && refsInHtml(html).join(',');
  return refs ? <MarkedCode html={html} refs={refs} /> : <code dangerouslySetInnerHTML={{ __html: html }} />;
}

// A reply or an outcome: the server drew and escaped it, and marked the commits in it.
export const Html = ({ html, className, tag: Tag = 'div' }) => <Tag className={className} dangerouslySetInnerHTML={{ __html: html || '' }} />;

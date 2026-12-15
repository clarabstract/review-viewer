// Text with the commits named in it marked: a hash, a version tag, HEAD~2.
// What looks like one is looked up (git-refs.mjs), and what the folder's
// repository doesn't have stays plain text. GitRefs.jsx shows a marked one's
// message on hover, focus or tap.

import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import { markRefs, refsIn, refsInHtml, segments } from './git-refs.mjs';

export const CommitsContext = createContext(null); // null without a server to ask

const NEVER = () => () => {};
// the commits known, looking up `refs` (a string: "a,b")
function useCommits(refs) {
  const commits = useContext(CommitsContext);
  useSyncExternalStore(commits ? commits.subscribe : NEVER, commits ? commits.version : () => 0, () => 0);
  useEffect(() => {
    if (commits) commits.lookUp(refs.split(','));
  }, [commits, refs]);
  return commits;
}

function Marked({ text, refs, compared, control }) {
  const commits = useCommits(refs);
  if (!commits) return text;
  return segments(text, compared, commits.commitOf).map((p, i) => (typeof p === 'string' ? p : (
    <span key={i} className="git-ref" data-git-ref={p.ref} tabIndex={control ? undefined : 0}>{p.ref}</span>
  )));
}

// `compared`: HEAD alone counts. `control`: the text is in a link or a button,
// which is what takes focus and taps.
export function Refs({ text, compared = false, control = false }) {
  const s = text == null ? '' : String(text);
  const refs = refsIn(s, compared).join(',');
  return refs ? <Marked text={s} refs={refs} compared={compared} control={control} /> : s;
}

function MarkedCode({ html, refs, className }) {
  const commits = useCommits(refs);
  return <code className={className} dangerouslySetInnerHTML={{ __html: commits ? markRefs(html, commits.commitOf) : html }} />;
}
// Code highlighted by the server.
export function Code({ html }) {
  const refs = refsInHtml(html).join(',');
  return refs ? <MarkedCode html={html} refs={refs} /> : <code dangerouslySetInnerHTML={{ __html: html }} />;
}

// A reply or an outcome: the server drew and escaped it, and marked the commits in it.
export const Html = ({ html, className, tag: Tag = 'div' }) => <Tag className={className} dangerouslySetInnerHTML={{ __html: html || '' }} />;

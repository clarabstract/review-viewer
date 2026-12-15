// Text with the commits named in it marked: a hash, a version tag, HEAD~2.
// What looks like one is looked up (git-refs.mjs), and what the folder's
// repository doesn't have stays plain text. GitRefs.jsx shows a marked one's
// message on hover, focus or tap.

import { useQuery } from '@apollo/client/react';
import { createContext, useContext } from 'react';
import { doc } from '../client/apollo.mjs';
import { COMMITS } from '../client/documents.mjs';
import { markRefs, refsIn, refsInHtml, segments } from './git-refs.mjs';

// whether there is a server to ask
export const CommitsContext = createContext(false);

const MOST = 40; // in one text: the server takes 50 at once
// Finds a commit by its ref, among `refs` (a string: "a,b"), or gives null. A
// ref is asked for once (src/client/apollo.mjs); while it is, and when it
// can't be, its text stays plain.
export function useCommits(refs) {
  const { data } = useQuery(doc(COMMITS), { variables: { refs: refs.split(',').slice(0, MOST) } });
  return (ref) => data?.commits.find((c) => c.ref === ref) ?? null;
}

function Marked({ text, refs, compared, control }) {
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

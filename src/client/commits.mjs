// Finds a commit by its ref, among `refs` (a string: "a,b"), or gives null. A
// ref is asked for once (apollo.mjs); while it is, and when it can't be, its
// text stays plain.
import { useQuery } from '@apollo/client/react';
import { doc } from './apollo.mjs';
import { COMMITS } from './documents.mjs';

const MOST = 40; // in one text: the server takes 50 at once
export function useCommits(refs) {
  const { data } = useQuery(doc(COMMITS), { variables: { refs: refs.split(',').slice(0, MOST) } });
  return (ref) => data?.commits.find((c) => c.ref === ref) ?? null;
}

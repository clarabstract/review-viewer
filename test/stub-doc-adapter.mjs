// The stub adapter's folder (stub-adapter.mjs: the same notes, files and
// words), drawn as a ReviewDoc, for the tests of a served page: its controls
// are on the page only when there is a document.
import { docAdapter } from '../src/review-doc.mjs';
import stub, { StubLoadError } from './stub-adapter.mjs';
import { docOf } from './state-doc.mjs';

const { render, targets, title, richText, compare, changesTags, ...base } = stub;
export { StubLoadError };
export default docAdapter({
  ...base,
  doc: ({ notes }) => docOf({
    notes: notes.map((n, i) => ({ note: n.key, kind: n.kind, name: n.text.slice(0, 40), dom: `note-${i + 1}`, level: 'normal' })),
    items: [{ on: 'doc', type: 'file', dom: 'doc' }],
    walkthrough: [{ at: 'summary' }],
  }, { title: 'Notes' }),
  compare,
  changesTags,
});

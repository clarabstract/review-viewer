// The smallest adapter the viewer runs with: a folder whose doc/notes.txt
// holds one note per line ("key: text"), shown as a page of notes, plus the
// file itself as one item and a summary in the walkthrough. A note is a
// choice (verdict and comment) unless its key ends in "?" ("key?: text"),
// which makes it an open question (answer and comment). A note whose text
// says TODO is reported as a check result.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { folderReader } from '../src/readers.mjs';
import { docAdapter } from '../src/review-doc.mjs';
import { esc } from '../src/util.mjs';
import { fakeRater } from './fake-rater.mjs';
import { docOf } from './state-doc.mjs';

export class StubLoadError extends Error {}

const NOTES = 'doc/notes.txt';

function load(dir, reader = folderReader(dir)) {
  if (!reader.exists(NOTES)) throw new StubLoadError(`${reader.describe(NOTES)} is missing`);
  const notes = [];
  for (const line of reader.read(NOTES).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = /^([a-z0-9-]+)(\?)?:\s*(.+)$/.exec(line);
    if (!m) throw new StubLoadError(`not "key: text": ${line}`);
    notes.push({ key: m[1], kind: m[2] ? 'unresolved' : 'choice', text: m[3] });
  }
  // its check results: a note still saying TODO
  return { model: { notes }, lines: notes.filter((n) => /\bTODO\b/.test(n.text)).map((n) => `${n.key} still says TODO`) };
}

const ACCEPTS = { choice: ['verdict', 'comment'], unresolved: ['answer', 'comment'] };

// the document the page is drawn from
const doc = ({ notes }) => docOf({
  notes: notes.map((n, i) => ({ note: n.key, kind: n.kind, name: n.text.slice(0, 40), dom: `note-${i + 1}`, level: 'normal' })),
  items: [{ on: 'doc', type: 'file', dom: 'doc' }],
  walkthrough: [{ at: 'summary' }],
}, { title: 'Notes' });

// what can be answered, in the words the tests read
function targets(model) {
  return {
    notes: model.notes.map((n, i) => ({
      note: n.key, kind: n.kind, level: 'normal', on: null, name: n.text.slice(0, 40), dom: `note-${i + 1}`,
      accepts: ACCEPTS[n.kind], what: n.kind === 'choice' ? 'a note' : 'an open question', info: { kind: n.kind }, wording: n.kind === 'choice' ? [n.text] : [n.kind, n.text],
    })),
    items: [{ on: 'doc', type: 'file', dom: 'doc', accepts: ['comment'], what: 'a file', label: 'file doc', info: {} }],
    walkthrough: [{ at: 'summary', name: 'Summary', dom: null, sel: '.summary', accepts: ['comment'], what: 'part of the walkthrough', info: {} }, { at: 'all', name: 'Everything', dom: 'section-all', accepts: ['comment'], what: 'part of the walkthrough', info: {} }],
    resolve: (ref) => (ref === 'doc' ? { on: 'doc' } : { error: `${ref} is not on the page` }),
  };
}

const base = {
  name: 'stub',
  folderLabel: 'notes folder',
  url: import.meta.url,
  cli: fileURLToPath(new URL('./stub-cli.mjs', import.meta.url)),
  check: (dir) => (existsSync(path.join(dir, 'doc')) ? null : `${dir} has no doc/ folder`),
  files: {
    watch: ['doc/**'],
    state: (rel) => rel === NOTES,
    snapshot: (reader) => (reader.exists(NOTES) ? [NOTES] : []),
    drafts: () => [],
  },
  load,
  isLoadError: (e) => e instanceof StubLoadError,
  doc,
  compare() {
    throw new StubLoadError('nothing to compare');
  },
  changesTags: () => '',
  // ratings in review/attention.json, when a test writes one; a stand-in rater
  attention: { rater: async () => fakeRater },
};
export default { ...docAdapter(base), targets, richText: () => esc };

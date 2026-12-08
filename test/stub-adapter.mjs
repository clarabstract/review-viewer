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
import { esc } from '../src/util.mjs';
import { fakeRater } from './fake-rater.mjs';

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

const head = (target, accepts, attention, inner) =>
  `<div data-target="${esc(target)}" data-accepts="${esc(accepts.join(' '))}"${attention ? ` data-attention="${attention}"` : ''}><p data-target-head>${inner}</p></div>`;

function render(model, { bodyEnd = '' } = {}) {
  const notes = model.notes.map((n) => head(`note:${n.key}`, ACCEPTS[n.kind], 'normal', esc(n.text))).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Notes</title></head><body><main>${head('at:summary', ['comment'], null, 'Summary')}${head('on:doc', ['comment'], null, 'The notes file')}<p class="counts" data-progress-after>${model.notes.length} notes</p>${notes}</main>${bodyEnd}</body></html>`;
}

function targets(model) {
  return {
    notes: model.notes.map((n, i) => ({
      note: n.key, kind: n.kind, level: 'normal', on: null, name: n.text.slice(0, 40), dom: `note-${i + 1}`,
      accepts: ACCEPTS[n.kind], what: n.kind === 'choice' ? 'a note' : 'an open question', info: { kind: n.kind }, wording: n.kind === 'choice' ? [n.text] : [n.kind, n.text],
    })),
    items: [{ on: 'doc', type: 'file', dom: 'doc', accepts: ['comment'], what: 'a file', label: 'file doc', info: {} }],
    walkthrough: [{ at: 'summary', name: 'Summary', dom: null, sel: '.summary', accepts: ['comment'], what: 'part of the walkthrough', info: {} }],
    resolve: (ref) => (ref === 'doc' ? { on: 'doc' } : { error: `${ref} is not on the page` }),
  };
}

export default {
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
  render,
  title: () => 'Notes',
  targets,
  richText: () => esc,
  compare() {
    throw new StubLoadError('nothing to compare');
  },
  changesTags: () => '',
  // ratings in review/attention.json, when a test writes one; a stand-in rater
  attention: { rater: async () => fakeRater },
};

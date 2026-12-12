// The client scripts find what a reviewer can act on by the page's markers
// alone (README.md, "The page"), never by a renderer's classes, so any
// skill's markup works.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const CLIENT = ['ui/NoteControls.jsx', 'ui/ItemActions.jsx', 'ui/ProgressWidget.jsx', 'ui/ThreadView.jsx', 'ui/Attention.jsx', 'ui/review-store.mjs'];
const read = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');

test('no selector in a client script names a renderer\'s class or its old attributes', () => {
  const planner = /article\.req|aside\.note|li\.ent|\.card\b|\.case-state|req-more|\.peek\b|\.note-pop|data-note|\.lvl-|lvl-high/;
  for (const name of CLIENT) {
    const src = read(name);
    for (const m of src.matchAll(/(?:querySelector(?:All)?|closest|matches)\(\s*'([^']*)'/g)) {
      assert.doesNotMatch(m[1], planner, `${name}: ${m[1]}`);
    }
    assert.doesNotMatch(src, /classList\.contains\('lvl-/, name);
  }
});

test('page targets are found by data-accepts, so the controls the scripts add (which carry data-target) are never taken for one', () => {
  for (const name of CLIENT) {
    for (const m of read(name).matchAll(/(?:querySelector(?:All)?|closest)\(\s*'([^']*data-target(?:\^?=|\])[^']*)'/g)) {
      if (/\.ia-acts/.test(m[1])) continue;
      for (const part of m[1].split(',')) assert.match(part, /\[data-accepts\]/, `${name}: ${m[1]}`);
    }
  }
});

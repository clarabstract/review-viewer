import assert from 'node:assert/strict';
import test from 'node:test';
import { HIGHLIGHT_CSS, highlightLines } from '../src/highlight.mjs';

const tokens = (text, language) => highlightLines(text, language).flatMap((l) => l.tokens);

test('highlights with highlight.js, as tokens: text stays text', () => {
  const [comment, ...rest] = tokens('/** @spec(x) */\nexport declare const A: { s: "<x>" };', 'typescript');
  assert.equal(comment[0], 'hljs-comment');
  assert.deepEqual(rest[0], ['hljs-keyword', 'export']);
  assert.ok(rest.some((t) => t[0] === 'hljs-string' && t[1] === '"<x>"'));
  assert.match(JSON.stringify(tokens('type Q { f: ID! @allow(roles: [STAFF]) }', 'graphql')), /"hljs-/);
  assert.match(JSON.stringify(tokens('{"a": 1}')), /"hljs-/, 'a missing language is guessed');
  assert.deepEqual(tokens('<b>', 'cobol'), ['<b>']);
  assert.match(HIGHLIGHT_CSS, /prefers-color-scheme: dark/);
});

test('a line at a time, each with its indentation: a token over several lines is closed and opened again', () => {
  assert.deepEqual(highlightLines('a\r\n    /* x\n  y */\n\n\tz\n', 'typescript'), [
    { tokens: ['a'] },
    { tokens: ['    ', ['hljs-comment', '/* x']], indent: 4 },
    { tokens: [['hljs-comment', '  y */']], indent: 2 },
    { tokens: [] },
    { tokens: ['\tz'], indent: 2 },
  ]);
  assert.deepEqual(highlightLines(undefined, 'json'), [{ tokens: [] }]);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { HIGHLIGHT_CSS, highlight } from '../src/highlight.mjs';

test('highlights with highlight.js, escaping the text', () => {
  const h = highlight('/** @spec(x) */\nexport declare const A: { s: "<x>" };', 'typescript');
  assert.match(h, /class="hljs-comment"/);
  assert.match(h, /class="hljs-keyword">export</);
  assert.match(h, /&lt;x&gt;/);
  assert.match(highlight('type Q { f: ID! @allow(roles: [STAFF]) }', 'graphql'), /class="hljs-/);
  assert.equal(highlight('<b>', 'cobol'), '&lt;b&gt;');
  assert.match(HIGHLIGHT_CSS, /prefers-color-scheme: dark/);
});

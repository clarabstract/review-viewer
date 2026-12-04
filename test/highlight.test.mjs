import assert from 'node:assert/strict';
import test from 'node:test';
import { highlight } from '../src/highlight.mjs';

test('typescript: comments with tags, keywords, types, numbers, strings', () => {
  const h = highlight('/** @spec(x) */\nexport declare const A: { n: 16; s: "<x>" };', 'typescript');
  assert.match(h, /<span class="hl-c">\/\*\* <span class="hl-tag">@spec<\/span>/);
  assert.match(h, /<span class="hl-k">export<\/span>/);
  assert.match(h, /<span class="hl-t">A<\/span>/);
  assert.match(h, /<span class="hl-n">16<\/span>/);
  assert.match(h, /<span class="hl-s">&quot;&lt;x&gt;&quot;<\/span>/);
});

test('graphql directives and an unknown language shown plain', () => {
  assert.match(highlight('f: ID! @allow(roles: [STAFF])', 'graphql'), /<span class="hl-tag">@allow<\/span>/);
  assert.equal(highlight('<b>', 'none'), '&lt;b&gt;');
});

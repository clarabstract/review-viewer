// @spec(...) annotations, marked and linked to what they name (src/spec-annotations.mjs).
import assert from 'node:assert/strict';
import test from 'node:test';
import { codeParts } from '../src/doc-comments.mjs';
import { highlightLines } from '../src/highlight.mjs';
import { markdown } from '../src/markdown.mjs';
import { renderDoc } from '../src/review-doc.mjs';
import { annotationsIn } from '../src/spec-annotations.mjs';

const linkOf = (name) => (/^a:requirements\.\w+$/.test(name) ? { dom: name.replace(/\W/g, '-') } : null);
const textOf = (t) => (typeof t === 'string' ? t : Array.isArray(t) ? t.slice(1).map(textOf).join('') : t.text);
const marks = (tokens) => tokens.flatMap((t) => (!Array.isArray(t) ? [] : t[0] === 'spec-annotation' ? [t] : marks(t.slice(1))));

test('found whole, each reference that names something linked', () => {
  const at = (text) => annotationsIn(text, linkOf).map(({ from, to, refs }) => [text.slice(from, to), refs.map((r) => text.slice(r.from, r.to))]);
  assert.deepEqual(at('x @spec(a:requirements.b) @spec(partly: "a:requirements.c") y'), [['@spec(a:requirements.b)', ['a:requirements.b']], ['@spec(partly: "a:requirements.c")', ['a:requirements.c']]]);
  assert.deepEqual(at('@spec(serves: ["a:requirements.b", "gone:x"], note: "(so)")'), [['@spec(serves: ["a:requirements.b", "gone:x"], note: "(so)")', ['a:requirements.b']]]);
  for (const none of ['@spec', '@spec(a:requirements.b', '@specs(a:requirements.b)', 'me@spec(a:requirements.b)', '@param a:requirements.b', '@spec(a:requirements.b\nconst x = 1; // done :)']) assert.deepEqual(at(none), [], none);
});

test('in code: marked among its tokens, with not a character changed', () => {
  for (const [language, code] of [
    ['typescript', '// is @spec(a:requirements.b) here\n/**\n * @spec(partly:\n *   "a:requirements.c") more\n */\nconst a = 1; // @spec(gone:x)'],
    ['graphql', 'type A @spec(serves: [\n  "a:requirements.b"\n  "a:requirements.c"\n]) {\n  id: ID!\n}'],
    [undefined, '- `stdout`: what @spec(a:requirements.b)'],
    ['python', '@spec(a:requirements.b)'],
  ]) {
    const lines = highlightLines(code, language, linkOf);
    assert.equal(lines.map((l) => l.tokens.map(textOf).join('')).join('\n'), code);
    assert.deepEqual(lines.map((l) => l.indent), highlightLines(code, language).map((l) => l.indent));
    const links = lines.flatMap((l) => marks(l.tokens)).flatMap((m) => m.filter((t) => t.to)).map((t) => t.text);
    assert.deepEqual(links, code.match(/a:requirements\.\w+/g));
  }
  const [, , , over] = highlightLines('/**\n * a\n * @spec(partly:\n *   "a:requirements.c") more\n */', 'typescript', linkOf);
  assert.equal(marks(over.tokens).map(textOf).join(), '"a:requirements.c")', 'not the star before it');
});

test('in Markdown: code that is an annotation, whole', () => {
  const kids = (s) => markdown(s, linkOf).children[0].children;
  assert.deepEqual(kids('`@spec(partly: "a:requirements.b")`')[0], {
    type: 'element', tagName: 'spec-annotation', properties: {}, children: [
      { type: 'text', value: '@spec(partly: "' },
      { type: 'element', tagName: 'a', properties: { href: '#a-requirements-b' }, children: [{ type: 'text', value: 'a:requirements.b' }] },
      { type: 'text', value: '")' },
    ],
  });
  const marked = (s) => JSON.stringify(markdown(s, linkOf, { tables: true })).split('"spec-annotation"').length - 1;
  for (const [s, n] of [['One. Serves @spec(a:requirements.b) and @spec(gone:x).', 2], ['- @spec(a:requirements.b)', 1], ['| x |\n| --- |\n| @spec(a:requirements.b) |', 1]]) assert.equal(marked(s), n, s);
  assert.equal(kids('`see @spec(a:requirements.b)`')[0].tagName, 'code');
});

test('in a doc comment: every one on a line, and one whose quoted text has parentheses', () => {
  const [{ doc }] = codeParts('/**\n * @spec(a:requirements.b) @spec(a:requirements.c)\n * @spec(partly: "a:requirements.b", note: "x (y)")\n */\ntype A = 1;', 'typescript', linkOf);
  assert.equal(JSON.stringify(doc).split('"spec-annotation"').length - 1, 3);
});

test('code like none of the languages is still drawn', () => {
  assert.deepEqual(highlightLines('hello world'), [{ tokens: ['hello world'] }]);
});

test('on the page: linked in a doc comment and in code, plain where the item is not there or is its own', () => {
  const item = (id, more) => ({ id, kind: 'export', title: id, code: true, codeOpen: true, target: { on: id }, ...more });
  const html = renderDoc({ title: 't', summary: 's', sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', items: [
    item('One', { codeLanguage: 'typescript', docComments: true, codeText: '/**\n * One.\n * @spec(a:req.x)\n * @spec(a:req.gone)\n */\ntype One = 1;' }),
    item('two', { codeText: '- `two`: what @spec(a:req.x) @spec(two)', blocks: [{ block: 'code', text: 'see @spec(two)' }] }),
    item('a:req.x', { kind: 'requirement' }),
  ] }] }] });
  const found = [...html.matchAll(/<(code|span) class="spec-annotation">([\s\S]*?\))<\/\1>/g)].map((m) => m[2]);
  assert.equal(found.length, 5);
  assert.deepEqual(found.map((f) => /href="#([^"]+)"/.exec(f)?.[1] ?? null).sort(), ['requirement-a-req-x', null, 'requirement-a-req-x', null, null].sort());
});

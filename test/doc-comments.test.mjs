// Doc comments drawn as the Markdown they are (src/doc-comments.mjs), in a
// declaration of an item with `docComments`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { codeParts, commentMarkdown } from '../src/doc-comments.mjs';
import { documentOf, renderDoc } from '../src/review-doc.mjs';

const CODE = `/**
 * Refused **before** anything runs:
 *
 * | Request | Answer |
 * | --- | --- |
 * | a batch \`[]\` | 400 |
 *
 * - one
 *   more
 * - see \`Other\`
 *
 * @spec(a:requirements.b)
 * @spec(partly:
 *   "a:requirements.c") the rest is said elsewhere
 * @throws {Refused} when it is refused
 */
export interface Thing {
  /** Its name. */
  readonly name: string; /** beside code */
  /*** not one */
  /**
   * An example:
   *
   * \`\`\`ts
   * @decorated
   * const a = 1;
   * \`\`\`
   */
  readonly size: number;
}`;
const textOf = (n) => (n.type === 'text' ? n.value : (n.children ?? []).map(textOf).join(''));
const tags = (n) => [n.tagName, ...(n.children ?? []).flatMap(tags)].filter(Boolean);
const codeText = (p) => p.lines.map((l) => l.tokens.map(function t(x) { return typeof x === 'string' ? x : x.slice(1).map(t).join(''); }).join('')).join('\n');

test('a declaration in pieces: its comments as Markdown, the code between them as code', () => {
  const parts = codeParts(CODE, 'typescript');
  assert.deepEqual(parts.map((p) => (p.doc ? 'doc' : 'code')), ['doc', 'code', 'doc', 'code', 'doc', 'code']);
  assert.deepEqual(parts.filter((p) => p.doc).map((p) => p.indent), [undefined, 2, 2]);
  const [first, , , , example] = parts;
  for (const t of ['strong', 'table', 'thead', 'th', 'td', 'ul']) assert.ok(tags(first.doc).includes(t), t);
  assert.equal(codeText(parts[1]), 'export interface Thing {');
  assert.equal(codeText(parts[3]), '  readonly name: string; /** beside code */\n  /*** not one */');
  assert.equal(codeText(parts[5]), '  readonly size: number;\n}');
  assert.match(textOf(example.doc), /@decorated\nconst a = 1;/, 'a tag in a code block is code');
});

test('each tag starts a paragraph, as code, also one that runs over a line', () => {
  const [{ doc }] = codeParts(CODE, 'typescript');
  const said = doc.children.filter((n) => n.tagName === 'p').map(textOf);
  assert.deepEqual(said.slice(1), ['@spec(a:requirements.b)', '@spec(partly: "a:requirements.c") the rest is said elsewhere', '@throws {Refused} when it is refused']);
  assert.equal(commentMarkdown(' one line '), 'one line');
  assert.equal(commentMarkdown('\n * a\n * ~~~\n * ```\n * @x\n * ~~~\n * @y z\n '), 'a\n~~~\n```\n@x\n~~~\n\n`@y` z');
});

test('nothing to draw as Markdown: no pieces', () => {
  assert.equal(codeParts('export type A = string;', 'typescript'), null);
  assert.equal(codeParts('/* a */\n// b\ntype A = 1;', 'typescript'), null);
});

test('a comment stays code when Markdown would change what it says', () => {
  const kept = (inner) => codeParts(`/**\n${inner.split('\n').map((l) => ` * ${l}`).join('\n')}\n */\ntype A = 1;`, 'typescript') === null;
  for (const said of ['| V | A |\n| --- | --- |\n| `a | b` | 400 |', 'Text.\n\n[default]: 10', 'Encodes < as &lt;', 'src/*.ts and test/*.ts', '2*3*4', '`a` is __proto__']) assert.ok(kept(said), said);
  for (const said of ['**Bold**. *Also*, a [link](https://a.example/b).', '1. one\n2. two', '```json\n{"a": "/*"}\n```', '`a/*` and `__b__`', '| a |\n| --- |\n| `x \\| y` |']) assert.ok(!kept(said), said);
});

test('a comment before code on its own line takes nothing after it with it', () => {
  const [first, doc] = codeParts('interface A {\n  /** Its id. */ readonly id: string;\n  /** Its name. */\n  readonly name: string;\n}', 'typescript');
  assert.match(codeText(first), /Its id\. \*\/ readonly id/);
  assert.equal(textOf(doc.doc), 'Its name.');
});

test('stars that are bullets stay bullets', () => {
  assert.equal(commentMarkdown('\nThings:\n* one\n* two\n'), 'Things:\n* one\n* two');
});

test('on the page: only for an item that says so, linked to other items and not to itself', () => {
  const item = (id, more) => ({ id, kind: 'export', title: id, code: true, codeText: `/** \`${id}\` and \`Other\` <b>x</b> */\ntype ${id} = 1;`, codeLanguage: 'typescript', codeOpen: true, target: { on: id }, ...more });
  const doc = { title: 't', purpose: 'Keeps `things`.', summary: 'Two.', sections: [{ key: 's', title: 'S', blocks: [{ block: 'items', items: [item('Thing', { docComments: true }), item('Other')] }] }] };
  const { items } = documentOf(doc);
  assert.ok(items['export-thing'].codeParts && !items['export-thing'].codeLines);
  assert.ok(items['export-other'].codeLines && !items['export-other'].codeParts);
  const html = renderDoc(doc);
  const comment = /<div class="doc-comment"[\s\S]*?<\/p>/.exec(html)[0];
  assert.match(comment, /<code>Thing<\/code>/);
  assert.match(comment, /<a [^>]*href="#export-other"/);
  assert.match(comment, /&lt;b&gt;x&lt;\/b&gt;/, 'HTML in a comment is shown as typed');
  assert.ok(html.indexOf('doc-purpose"') < html.indexOf('class="summary"'), 'the purpose is first');
});

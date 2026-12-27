// A declaration whose doc comments are written in Markdown, in the order it
// is written, for an item with `docComments` (README, "Items with more
// structure"):
//
//   { lines }          code, highlighted (highlight.mjs has the shape)
//   { doc, indent? }   a doc comment, as the tree markdown.mjs makes
//
// Only a comment alone on its lines is drawn as Markdown: one beside code stays
// code, and so does one that Markdown would change: a reviewer approves what
// this shows, so no word of a comment may be lost. The declaration is highlighted whole, so each piece keeps the colours
// it has in its place.

import { highlightLines } from './highlight.mjs';
import { markdown } from './markdown.mjs';

const COMMENT = /^([ \t]*)\/\*\*(?![*/])((?:(?!\*\/)[\s\S])*)\*\/[ \t]*$/gm;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
// @throws, @spec(<reference>), also when what is in the parentheses runs over a line
const TAG = /^@[a-zA-Z]\w*(?:\((?:"[^"]*"|[^()"])*\))?/;

// The comment's text as Markdown: without its stars, and with a paragraph of
// its own for each tag, the tag itself as code.
export function commentMarkdown(inner) {
  const [first, ...more] = inner.split('\n');
  // without a star on every line, those there are bullets
  const starred = more.every((line) => !line.trim() || /^[ \t]*\*/.test(line));
  const lines = [first.replace(/^ /, ''), ...more.map((line) => (starred ? line.replace(/^[ \t]*\*(?!\*) ?/, '') : line))];
  const out = [];
  let fence = null;
  for (let i = 0; i < lines.length; i += 1) {
    const mark = FENCE.exec(lines[i])?.[1];
    if (fence) {
      if (mark?.startsWith(fence) && !lines[i].trim().slice(mark.length)) fence = null;
    } else if (mark) fence = mark;
    else if (lines[i].startsWith('@')) {
      const rest = lines.slice(i).join('\n');
      const tag = TAG.exec(rest)?.[0];
      if (tag) {
        const over = tag.split('\n').length - 1; // the further lines the tag takes
        i += over;
        out.push('', `\`${tag.replace(/\s*\n\s*/g, ' ')}\`${lines[i].slice(over ? tag.length - tag.lastIndexOf('\n') - 1 : tag.length)}`);
        continue;
      }
    }
    out.push(lines[i]);
  }
  return out.join('\n').trim();
}

const FENCE_LINE = /^[ \t>]*(`{3,}|~{3,}).*$/gm;
const wordsIn = (text) => text.match(/[\p{L}\p{N}_]+/gu) ?? [];
const shownBy = (node) => (node.type === 'text' ? node.value : `${(node.children ?? []).map(shownBy).join('')} ${node.properties?.href ?? ''}`);

// Whether the tree still says everything the Markdown does. What Markdown can
// lose: a table row's cells past its header's, a link definition, an entity,
// the underscores of __name__, the stars of src/*.ts and 2*3*4.
function keepsAll(source, tree) {
  const prose = source.replace(/^([ \t]*)(`{3,}|~{3,})[\s\S]*?^[ \t]*\2.*$/gm, '').replace(/(`+)[^`][\s\S]*?\1/g, '');
  if (/\/\*|\w\*\w/.test(prose)) return false;
  const left = new Map();
  for (const w of wordsIn(shownBy(tree))) left.set(w, (left.get(w) ?? 0) + 1);
  // a fence's language and a list's numbers are drawn, not said
  return wordsIn(source.replace(FENCE_LINE, '').replace(/^[ \t>]*\d+[.)](?=\s)/gm, '')).every((w) => {
    left.set(w, (left.get(w) ?? 0) - 1);
    return left.get(w) >= 0;
  });
}

// `linkOf`: as markdown() takes it. null when no comment in it is drawn as Markdown.
export function codeParts(text, language, linkOf) {
  const source = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\n$/, '');
  const comments = [...source.matchAll(COMMENT)];
  if (!comments.length) return null;
  const lines = highlightLines(source, language, (name) => linkOf?.(name, { code: true }) ?? null);
  const parts = [];
  let next = 0; // the first line not yet in a part
  const code = (to) => {
    const some = lines.slice(next, to);
    if (some.some((l) => l.tokens.length)) parts.push({ lines: some });
  };
  const lineOf = (offset) => source.slice(0, offset).split('\n').length - 1;
  for (const found of comments) {
    const [whole, , inner] = found;
    const from = lineOf(found.index);
    const said = commentMarkdown(inner);
    const doc = markdown(said, linkOf, { tables: true });
    if (!keepsAll(said, doc)) continue;
    code(from);
    next = from + whole.split('\n').length;
    if (doc.children.length) parts.push({ doc, ...(lines[from].indent ? { indent: lines[from].indent } : {}) });
  }
  code(lines.length);
  return parts.some((p) => p.doc) ? parts : null;
}

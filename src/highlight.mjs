// Syntax highlighting for code on a review page, with highlight.js, run on
// the server: the page's security policy loads no outside scripts. Its
// GitHub light and dark themes are inlined into the page. Languages:
// typescript, graphql, yaml, json, javascript; a missing one is left to
// highlight.js to guess among those, and an unknown one is not highlighted.
//
// lowlight gives highlight.js's result as a syntax tree. The page carries it
// cut into lines, in a shorter form than that tree (Code in src/ui/Refs.jsx
// draws it):
//
//   line   { tokens: [token], indent? }
//   token  its text, [class name, ...tokens], or { to, text }: a link to an element of the page
//
// An @spec(...) annotation is a token of the class spec-annotation (spec-annotations.mjs).

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import graphql from 'highlight.js/lib/languages/graphql';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import typescript from 'highlight.js/lib/languages/typescript';
import yaml from 'highlight.js/lib/languages/yaml';
import { createLowlight } from 'lowlight';
import { annotationsIn } from './spec-annotations.mjs';

const LANGUAGES = { typescript, graphql, yaml, json, javascript };
const lowlight = createLowlight(LANGUAGES);

function treeOf(text, language) {
  if (!language) {
    const { children } = lowlight.highlightAuto(text, { subset: Object.keys(LANGUAGES) });
    return children.length ? children : [{ type: 'text', value: text }]; // none, when it is like none of them
  }
  if (!Object.hasOwn(LANGUAGES, language)) return [{ type: 'text', value: text }];
  return lowlight.highlight(language, text).children;
}

// The nodes as lines of tokens: one that runs over several lines is closed at each line's end and opened again on the next.
function linesOf(nodes) {
  const lines = [[]];
  for (const node of nodes) {
    const parts = node.type === 'text'
      ? node.value.split('\n').map((s) => (s ? [s] : []))
      : linesOf(node.children).map((tokens) => (tokens.length ? [[node.properties.className.join(' '), ...tokens]] : []));
    lines.at(-1).push(...parts[0]);
    lines.push(...parts.slice(1));
  }
  return lines;
}

const textOf = (token) => (typeof token === 'string' ? token : token.slice(1).map(textOf).join(''));

// The tokens of a line from one offset to another, one that is cut keeping its class on each side.
function cut(tokens, from, to) {
  const out = [];
  let at = 0;
  for (const token of tokens) {
    const start = at;
    at += textOf(token).length;
    if (at <= from || start >= to) continue;
    if (typeof token === 'string') out.push(token.slice(Math.max(0, from - start), to - start));
    else if (start >= from && at <= to) out.push(token);
    else out.push([token[0], ...cut(token.slice(1), from - start, to - start)]);
  }
  return out;
}

// A line's tokens with its annotations marked; `start` is the line's offset in the source.
function annotated(tokens, start, annotations) {
  const text = tokens.map(textOf).join('');
  const out = [];
  let next = 0;
  for (const { from, to, refs } of annotations) {
    let at = Math.max(0, from - start);
    const end = Math.min(text.length, to - start);
    // one that began on an earlier line: past this line's indentation and star
    if (from < start) at = /^[ \t]*(?:\*[ \t]*)?/.exec(text)[0].length;
    if (at >= end) continue;
    out.push(...cut(tokens, next, at));
    next = at;
    const inside = [];
    for (const ref of refs.filter((r) => r.from >= start + at && r.to <= start + text.length)) {
      inside.push(text.slice(next, ref.from - start), { to: ref.dom, text: text.slice(ref.from - start, ref.to - start) });
      next = ref.to - start;
    }
    out.push(['spec-annotation', ...inside, text.slice(next, end)].filter((t) => t !== ''));
    next = end;
  }
  return next ? [...out, ...cut(tokens, next, text.length)] : tokens;
}

// `text` highlighted, a line at a time, so that a long line wraps under its
// own indentation: `indent` is its leading whitespace (in characters, a tab
// counting as TAB_WIDTH), and CODE_CSS hangs the wrapped part 2 characters past it.
// `linkOf`: as annotationsIn takes it.
const TAB_WIDTH = 2;
export function highlightLines(text, language, linkOf = () => null) {
  const source = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\n$/, '');
  const annotations = annotationsIn(source, linkOf);
  let start = 0;
  return linesOf(treeOf(source, language)).map((plain) => {
    const line = plain.map(textOf).join('');
    const tokens = annotations.length ? annotated(plain, start, annotations) : plain;
    start += line.length + 1;
    const lead = /^[ \t]*/.exec(line)[0];
    const indent = [...lead].reduce((n, c) => n + (c === '\t' ? TAB_WIDTH : 1), 0);
    return { tokens, ...(indent ? { indent } : {}) };
  });
}

// Code that wraps instead of scrolling sideways (see highlightLines).
export const CODE_CSS = `
pre.wrap { overflow-x: visible; white-space: pre-wrap; tab-size: ${TAB_WIDTH}; }
pre.wrap .cl { display: block; padding-left: calc((var(--i, 0) + 2) * 1ch); text-indent: calc((var(--i, 0) + 2) * -1ch); overflow-wrap: anywhere; min-height: 1lh; }
`;

const require = createRequire(import.meta.url);
const theme = (name) => readFileSync(require.resolve(`highlight.js/styles/${name}.css`), 'utf8');

// The themes' backgrounds are left to the page; only the token colours apply.
export const HIGHLIGHT_CSS = `${theme('github')}
@media (prefers-color-scheme: dark) {
${theme('github-dark')}
}
pre code.hljs, code.hljs, .hljs { background: transparent; padding: 0; }
`;

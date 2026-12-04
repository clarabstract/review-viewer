// Syntax highlighting for code on a review page, with highlight.js, run on
// the server: the page's security policy loads no outside scripts. Its
// GitHub light and dark themes are inlined into the page. Languages:
// typescript, graphql, yaml, json, javascript; an unknown or missing one is
// left to highlight.js to guess among those.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import hljs from 'highlight.js/lib/core';
import graphql from 'highlight.js/lib/languages/graphql';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import typescript from 'highlight.js/lib/languages/typescript';
import yaml from 'highlight.js/lib/languages/yaml';
import { esc } from './util.mjs';

const LANGUAGES = { typescript, graphql, yaml, json, javascript };
for (const [name, lang] of Object.entries(LANGUAGES)) hljs.registerLanguage(name, lang);

export function highlight(text, language) {
  const s = String(text ?? '');
  try {
    if (language && LANGUAGES[language]) return hljs.highlight(s, { language, ignoreIllegals: true }).value;
    if (language) return esc(s);
    return hljs.highlightAuto(s, Object.keys(LANGUAGES)).value;
  } catch {
    return esc(s);
  }
}

// Highlighted HTML (or escaped text) as one element per line, so a long line
// wraps under its own indentation: each line gets its leading whitespace as
// --i (in characters, a tab counting as TAB_WIDTH) and CODE_CSS hangs the
// wrapped part 2 characters past it. highlight.js spans that run over several
// lines are closed at each line end and opened again on the next.
const TAB_WIDTH = 2;
export function codeLines(html) {
  const open = []; // the <span ...> tags open at the current point
  return String(html ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n$/, '')
    .split('\n')
    .map((line) => {
      const head = open.join('');
      for (const tag of line.match(/<span\b[^>]*>|<\/span>/g) ?? []) {
        if (tag === '</span>') open.pop();
        else open.push(tag);
      }
      const lead = /^[ \t]*/.exec(line.replace(/<[^>]*>/g, ''))[0];
      const indent = [...lead].reduce((n, c) => n + (c === '\t' ? TAB_WIDTH : 1), 0);
      return `<span class="cl"${indent ? ` style="--i:${indent}"` : ''}>${head}${line}${'</span>'.repeat(open.length)}</span>`;
    })
    .join('');
}

// Code that wraps instead of scrolling sideways (see codeLines).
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

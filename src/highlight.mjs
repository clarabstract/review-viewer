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

const require = createRequire(import.meta.url);
const theme = (name) => readFileSync(require.resolve(`highlight.js/styles/${name}.css`), 'utf8');

// The themes' backgrounds are left to the page; only the token colours apply.
export const HIGHLIGHT_CSS = `${theme('github')}
@media (prefers-color-scheme: dark) {
${theme('github-dark')}
}
pre code.hljs, code.hljs, .hljs { background: transparent; padding: 0; }
`;

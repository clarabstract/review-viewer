// Syntax highlighting for code on a review page, done on the server: the
// page's security policy loads no outside scripts. Small on purpose: it
// marks comments (and doc tags in them), strings, numbers, keywords and
// type names, which is what reading a declaration needs. Languages:
// typescript, graphql, yaml; anything else is shown plain. Unknown
// language: guessed from the text.

import { esc } from './util.mjs';

const KEYWORDS = {
  typescript: 'export declare const let var function class interface type enum namespace module extends implements readonly keyof typeof infer is in of new return import from as default async await public private protected static abstract unique never unknown any void undefined null true false string number boolean bigint symbol object this',
  graphql: 'type input enum scalar interface union schema directive extend query mutation subscription fragment on implements repeatable true false null',
  yaml: 'true false null yes no',
};

const SETS = Object.fromEntries(Object.entries(KEYWORDS).map(([k, v]) => [k, new Set(v.split(' '))]));

export function guessLanguage(text) {
  const s = String(text ?? '');
  if (/^\s*(export |declare |interface |\/\*\*)/m.test(s)) return 'typescript';
  if (/^\s*(type|input|enum|scalar|schema|extend type)\s+\w*\s*[@{]/m.test(s) || /^\s*"""/m.test(s)) return 'graphql';
  if (/^[\w-]+:\s/m.test(s)) return 'yaml';
  return 'typescript';
}

function tokenRules(language) {
  const comment = language === 'typescript' ? String.raw`\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*` : String.raw`#[^\n]*`;
  const strings = language === 'graphql' ? String.raw`"""[\s\S]*?(?:"""|$)|"(?:[^"\\\n]|\\.)*"?` : String.raw`"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?` + (language === 'typescript' ? String.raw`|\x60(?:[^\x60\\]|\\.)*\x60?` : '');
  const key = language === 'yaml' ? String.raw`|^[ \t-]*[\w.-]+(?=:(?:\s|$))` : '';
  const directive = language === 'graphql' ? String.raw`|@\w+` : '';
  return new RegExp(`(${comment})|(${strings})${key ? `|(${key.slice(1)})` : '|((?!))'}${directive ? `|(${directive.slice(1)})` : '|((?!))'}|(\\b\\d[\\d_.]*\\b)|([A-Za-z_$][\\w$]*)`, 'gm');
}

// Doc tags (@param, @spec(...)) inside a comment.
const commentHtml = (text) => `<span class="hl-c">${esc(text).replace(/(^|[\s*])(@[\w-]+)/g, '$1<span class="hl-tag">$2</span>')}</span>`;

export function highlight(text, language = guessLanguage(text)) {
  const s = String(text ?? '');
  if (!SETS[language]) return esc(s);
  const words = SETS[language];
  const rule = tokenRules(language);
  let out = '';
  let last = 0;
  for (const m of s.matchAll(rule)) {
    if (!m[0]) continue;
    out += esc(s.slice(last, m.index));
    last = m.index + m[0].length;
    const [all, comment, string, key, directive, number, word] = m;
    if (comment) out += commentHtml(all);
    else if (string) out += `<span class="hl-s">${esc(all)}</span>`;
    else if (key) out += `<span class="hl-k">${esc(all)}</span>`;
    else if (directive) out += `<span class="hl-tag">${esc(all)}</span>`;
    else if (number) out += `<span class="hl-n">${esc(all)}</span>`;
    else if (word && words.has(word)) out += `<span class="hl-k">${esc(all)}</span>`;
    else if (word && /^[A-Z]/.test(word)) out += `<span class="hl-t">${esc(all)}</span>`;
    else out += esc(all);
  }
  return out + esc(s.slice(last));
}

export const HIGHLIGHT_CSS = `
.hl-c { color: #6a6478; font-style: italic; }
.hl-tag { color: #8a4b00; font-style: normal; }
.hl-s { color: #1f7a4d; }
.hl-n { color: #a03a7a; }
.hl-k { color: #5b34a8; font-weight: 600; }
.hl-t { color: #1d5fa8; }
@media (prefers-color-scheme: dark) {
  .hl-c { color: #9a94a8; }
  .hl-tag { color: #f0c07a; }
  .hl-s { color: #8fd6a8; }
  .hl-n { color: #f0a0d0; }
  .hl-k { color: #c3adf5; }
  .hl-t { color: #8cc4ff; }
}
`;

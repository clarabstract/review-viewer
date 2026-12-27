// A reply, an outcome or a doc comment (doc-comments.mjs), which is Markdown, as elements: a tree the page
// draws with its own components (src/ui/Markdown.jsx), never as HTML. (The
// document's prose is not Markdown, and neither is the reviewer's own text.)
//
// The tree is hast, as plain JSON, and holds only what is listed here:
// paragraphs (a heading is one, in bold), strong and em, code, quotes, lists,
// links to the web and to this page. HTML in the text, an image and a link
// anywhere else are shown as they were typed. Two things are the page's:
//   a with an href of "#<element id>"   what {name}, or `name`, names on the page
//   named-commits                       text that may name commits (Refs.jsx)
//   spec-annotation                     an @spec(...), in text or as code of its own (spec-annotations.mjs)
//
// splitReplyMeta takes the parenthesised first and last paragraphs of a reply
// ("(Forked from the planning session.)", "(Answered by sonnet.)") apart from
// the answer itself.

import { sanitize } from 'hast-util-sanitize';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmTableFromMarkdown } from 'mdast-util-gfm-table';
import { toHast } from 'mdast-util-to-hast';
import { gfmTable } from 'micromark-extension-gfm-table';
import { annotationsIn } from './spec-annotations.mjs';
import { refsIn } from './ui/git-refs.mjs';

const ALLOWED = {
  tagNames: ['p', 'strong', 'em', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'a', 'br', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
  attributes: { a: ['href'], ol: ['start'] },
  protocols: { href: ['http', 'https'] },
};
const WEB = /^https?:\/\/[^\s<>"']+$/i;
const ON_PAGE = /^#[\w.:-]+$/;

const text = (value) => ({ type: 'text', value });
const element = (tagName, children, properties = {}) => ({ type: 'element', tagName, properties, children });

// What Markdown has and a reply doesn't, as what it is there: `typed(node)` is its source.
function plainer(node, typed, inline = false) {
  if (node.type === 'html') return inline ? text(node.value) : { type: 'paragraph', children: [text(node.value)] };
  if (node.type === 'image' || node.type === 'imageReference') return text(typed(node));
  if (!node.children) return node;
  const holdsText = ['paragraph', 'heading', 'emphasis', 'strong', 'link', 'linkReference', 'tableCell'].includes(node.type);
  const children = node.children.map((c) => plainer(c, typed, holdsText));
  return node.type === 'heading' ? { ...node, type: 'paragraph', depth: undefined, children: [{ type: 'strong', children }] } : { ...node, children };
}

// text in one piece where it was cut around HTML
function joined(nodes) {
  const out = [];
  for (const n of nodes) {
    const last = out.at(-1);
    if (n.type === 'text' && last?.type === 'text') out[out.length - 1] = text(last.value + n.value);
    else out.push(n);
  }
  return out;
}

const commits = (value, control) => (refsIn(value).length ? element('named-commits', [text(value)], control ? { control: true } : {}) : text(value));
const HOLDS_BLOCKS = new Set(['ul', 'ol', 'blockquote', 'table', 'thead', 'tbody', 'tr']);

// `value`: the Markdown. `linkOf(name, { code })`: what {name}, or with `code`
// `name`, is on the page, { dom (its element id), label, code (false: its label is words) }, or null. With dom null it is
// a reference to something this page doesn't have: shown by its label, not linked.
// `tables`: draw them too. A row's cells past its header's are lost, so only for a caller that checks (doc-comments.mjs).
export function markdown(value, linkOf = () => null, { tables = false } = {}) {
  const source = String(value ?? '');
  const typed = ({ position: p }) => source.slice(p.start.offset, p.end.offset);

  const linked = ({ dom, label, code = true }, name) => element('a', [code ? element('code', [commits(label ?? name, true)]) : commits(label ?? name, true)], { href: `#${dom}` });
  const absent = ({ label }, name) => [element('code', [text(label ?? name)]), text(' (not on this page)')];
  const annotation = (s, refs) => {
    let next = 0;
    const children = refs.flatMap(({ from, to, dom }) => {
      const before = text(s.slice(next, from));
      next = to;
      return [before, element('a', [text(s.slice(from, to))], { href: `#${dom}` })];
    });
    return element('spec-annotation', [...children, text(s.slice(next))]);
  };
  // {names} in text: a link, and as typed when it is nothing on the page
  const named = (s) => s.split(/(\{[^{}]+\})/).filter(Boolean).flatMap((part) => {
    const name = /^\{([^{}]+)\}$/.exec(part)?.[1];
    const to = name && linkOf(name, { code: false });
    if (!to) return [commits(part)];
    return to.dom == null ? absent(to, name) : [linked(to, name)];
  });

  // text, its annotations as they are in code
  const said = (s) => {
    let next = 0;
    const out = annotationsIn(s, (n) => linkOf(n, { code: true })).flatMap(({ from, to, refs }) => {
      const before = named(s.slice(next, from));
      next = to;
      return [...before, annotation(s.slice(from, to), refs.map((r) => ({ ...r, from: r.from - from, to: r.to - from })))];
    });
    return [...out, ...named(s.slice(next))];
  };

  // what is sent: new nodes, with nothing of the parser's on them
  const finish = (node, { inLink = false, inPre = false, inCode = false } = {}) => {
    if (node.type === 'text') {
      if (inPre || inCode) return [commits(node.value, inLink)];
      const s = node.value.replace(/\s*\n\s*/g, ' ');
      return inLink ? [commits(s, true)] : joined(said(s));
    }
    if (node.type !== 'element') return [];
    const { tagName, properties } = node;
    if (tagName === 'a') {
      const { href = '' } = properties;
      if (inLink || !(WEB.test(href) || ON_PAGE.test(href))) return [commits(typed(node), inLink)];
      return [element('a', within(node, { inLink: true }), { href })];
    }
    if (tagName === 'code' && !inPre && !inLink) {
      const name = node.children[0]?.value ?? '';
      const to = linkOf(name, { code: true });
      if (to && to.dom != null) return [linked({ ...to, label: name, code: true }, name)];
      const [spec] = annotationsIn(name, (n) => linkOf(n, { code: true }));
      if (spec?.from === 0 && spec.to === name.length) return [annotation(name, spec.refs)];
    }
    return [element(tagName, within(node, { inLink, inPre: inPre || tagName === 'pre', inCode: tagName === 'code' }), properties)];
  };
  const within = (node, where) => joined(node.children)
    .filter((c) => c.type !== 'text' || c.value.trim() || !(node.type === 'root' || HOLDS_BLOCKS.has(node.tagName)))
    .flatMap((c) => finish(c, where));

  try {
    return { type: 'root', children: within(sanitize(toHast(plainer(fromMarkdown(source, tables ? { extensions: [gfmTable()], mdastExtensions: [gfmTableFromMarkdown()] } : {}), typed)), ALLOWED)) };
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    return { type: 'root', children: [element('p', [text(source)])] }; // nested past what can be drawn: as it was typed
  }
}

// A reply's first and last paragraphs, when each is wholly one parenthesised
// sentence: { head, body, foot }, with head and foot as text without the
// parentheses (or ''), and body what is left. Any other reply is all body.
export function splitReplyMeta(value) {
  const paras = String(value ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const meta = (p) => { const x = /^\(([^()]+)\)$/.exec(p.replace(/\s*\n\s*/g, ' ')); return x ? x[1].trim() : null; };
  let head = '';
  let foot = '';
  if (paras.length > 1) {
    const h = meta(paras[0]);
    if (h !== null) { head = h; paras.shift(); }
  }
  if (paras.length > 1) {
    const f = meta(paras[paras.length - 1]);
    if (f !== null) { foot = f; paras.pop(); }
  }
  return { head, body: paras.join('\n\n'), foot };
}

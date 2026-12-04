// A review page drawn from a ReviewDoc: data an adapter hands over instead of
// HTML (docs/review-doc.md). The adapter builds the document from its model;
// this draws it, with the markers the client scripts look for, and lists what
// on it can be answered. An adapter made with docAdapter() needs no renderer
// of its own.

import { readFileSync } from 'node:fs';
import { renderMap } from './diagrams.mjs';
import { layoutGrid } from './map-layout.mjs';
import { rateDoc, withRatings } from './attention.mjs';
import { CODE_CSS, HIGHLIGHT_CSS, codeLines, highlight } from './highlight.mjs';
import { MENU_BAR, MENU_CSS, MENU_DIALOG, MENU_SCRIPT } from './menu.mjs';
import { esc } from './util.mjs';
import { compareDocSources } from './doc-diff.mjs';

// ---- Prose ---------------------------------------------------------------

// The restricted prose a document's text is written in: paragraphs split by a
// blank line, `code` in backticks, and {references} to items on the page,
// which link to them. A reference to nothing on the page shows as code.
export function prose(text, links = new Map()) {
  const inline = (s) =>
    s
      .split(/(`[^`]*`|\{[^{}\s]+\})/)
      .map((part) => {
        if (/^`[^`]*`$/.test(part)) return `<code>${esc(part.slice(1, -1))}</code>`;
        const ref = /^\{([^{}\s]+)\}$/.exec(part);
        if (ref) {
          const to = links.get(ref[1]);
          return to ? `<a class="ref" href="#${esc(to.dom)}"><code>${esc(to.label ?? ref[1])}</code></a>` : `<code>${esc(ref[1])}</code>`;
        }
        return esc(part);
      })
      .join('');
  return String(text ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${inline(p.replace(/\s*\n\s*/g, ' '))}</p>`)
    .join('');
}

const inlineProse = (text, links) => prose(text, links).replace(/^<p>|<\/p>$/g, '').replace(/<\/p><p>/g, ' ');

// ---- Targets -------------------------------------------------------------

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';

const ACCEPTS_DEFAULT = { note: ['verdict', 'comment'], finding: ['verdict', 'comment'], on: ['comment'] };

// Every item in the document, with the element id it gets.
export function itemsOf(doc) {
  const out = [];
  const used = new Set();
  for (const section of doc.sections ?? []) {
    for (const block of section.blocks ?? []) {
      if (block.block !== 'items') continue;
      for (const item of block.items ?? []) {
        let dom = `${slug(item.kind ?? 'item')}-${slug(item.id)}`;
        for (let n = 2; used.has(dom); n++) dom = `${slug(item.kind ?? 'item')}-${slug(item.id)}-${n}`;
        used.add(dom);
        out.push({ item, dom, section });
      }
    }
  }
  return out;
}

export const sectionDom = (s) => `section-${slug(s.key)}`;

// What on the page can be answered, in the shape the server takes (see
// review-address.mjs): items addressed by note are notes (they take a
// verdict), items addressed by finding are findings (agreed unless dismissed),
// items addressed by `on` are items, and each section is a part of the
// walkthrough that takes a comment (and a verdict, when the section says it
// accepts one: Approve list for a section of findings).
export function docTargets(doc) {
  const notes = [];
  const items = [];
  const findings = [];
  for (const { item, dom } of itemsOf(doc)) {
    const t = item.target;
    if (!t) continue;
    if (t.note != null) {
      notes.push({
        note: t.note, kind: item.kind ?? 'choice', level: item.level ?? 'normal', on: t.of ?? null, name: item.title, dom,
        accepts: item.accepts ?? ACCEPTS_DEFAULT.note, what: item.what ?? 'a choice', info: { kind: item.kind ?? 'choice' },
        wording: [item.title, item.body ?? ''],
      });
    } else if (t.finding != null) {
      findings.push({ finding: t.finding, name: item.title, dom, level: item.level ?? 'normal', accepts: item.accepts ?? ACCEPTS_DEFAULT.finding, what: 'a finding', info: { kind: 'finding' } });
    } else if (t.on != null) {
      items.push({ on: t.on, type: slug(item.kind ?? 'item'), name: item.title, dom, accepts: item.accepts ?? ACCEPTS_DEFAULT.on, what: item.what ?? `an item`, label: `${item.kind ?? 'item'} ${item.title}`, info: {} });
    }
  }
  const walkthrough = (doc.sections ?? []).map((s) => ({ at: s.key, name: s.title, dom: sectionDom(s), accepts: s.accepts ?? ['comment'], what: 'a section of the page', info: {} }));
  const byOn = new Map(items.map((i) => [i.on, i]));
  const aliases = doc.aliases ?? new Map();
  return {
    notes,
    items,
    walkthrough,
    findings,
    resolve(ref) {
      const on = byOn.has(ref) ? ref : aliases.get(ref);
      return on && byOn.has(on) ? { on } : { error: `${ref} is not on the page` };
    },
  };
}

// ---- Drawing -------------------------------------------------------------

function legend(diagram, layout) {
  if (diagram.kind !== 'states') return '';
  const box = '<svg width="34" height="18" viewBox="0 0 34 18" aria-hidden="true"><rect class="shape shape-plain shape-state" x="2" y="2" width="30" height="14" rx="7"/></svg>';
  const arrow = '<svg width="34" height="18" viewBox="0 0 34 18" aria-hidden="true" class="legend-arrow"><path d="M2 9 L26 9"/><path class="head" d="M32 9 L25 5 L25 13 Z"/></svg>';
  const both = '<svg width="34" height="18" viewBox="0 0 34 18" aria-hidden="true" class="legend-arrow"><path d="M8 9 L26 9"/><path class="head" d="M32 9 L25 5 L25 13 Z"/><path class="head" d="M2 9 L9 5 L9 13 Z"/></svg>';
  const items = [[box, 'a state'], layout.routes.length && [arrow, 'can change to'], layout.routes.some((r) => r.both) && [both, 'can change either way']].filter(Boolean);
  return `<ul class="legend" aria-label="Legend">${items.map(([svg, t]) => `<li>${svg}${esc(t)}</li>`).join('')}</ul>`;
}

// A `map` or `states` diagram: { kind, layers, conns, groups?, subtitles?, caption }.
// layers are rows of cells { id, name } (or null for a gap); conns are
// { key, from, to, label?, both? } between cell ids.
export function drawDiagram(diagram, id = 'diagram', links = new Map()) {
  const states = diagram.kind === 'states';
  const layers = (diagram.layers ?? []).map((row) => row.map((c) => (c ? { ...c, outside: true } : { empty: true })));
  const subtitles = diagram.subtitles instanceof Map ? diagram.subtitles : new Map(Object.entries(diagram.subtitles ?? {}));
  const layout = layoutGrid(layers, diagram.conns ?? [], { groups: diagram.groups ?? [], subtitles });
  const svg = renderMap(layout, { id, states, componentsByKey: new Map(), noteCount: () => 0, label: diagram.label ?? (states ? 'State diagram' : 'Map') });
  return `<figure class="doc-diagram">${legend(diagram, layout)}<div class="diagram">${svg}</div>${diagram.caption ? `<figcaption>${prose(diagram.caption, links)}</figcaption>` : ''}</figure>`;
}

function drawItem(entry, links) {
  const { item, dom } = entry;
  const t = item.target;
  const kind = t?.note != null ? 'note' : t?.finding != null ? 'finding' : t?.on != null ? 'on' : null;
  const target = kind ? `${kind}:${t[kind]}` : null;
  const accepts = target ? (item.accepts ?? ACCEPTS_DEFAULT[kind]) : null;
  const level = item.level && item.level !== 'normal' ? ` data-attention="${esc(item.level)}"` : '';
  const marks = target ? ` data-target="${esc(target)}" data-accepts="${esc(accepts.join(' '))}"${level}` : '';
  const title = item.code ? `<code>${esc(item.title)}</code>` : esc(item.title);
  const tags = (item.tags ?? []).map((tag) => `<span class="doc-tag${tag.tone ? ` doc-tag-${esc(tag.tone)}` : ''}">${esc(tag.text)}</span>`).join('');
  const fields = (item.fields ?? []).length
    ? `<dl class="doc-fields">${item.fields.map((f) => `<dt>${esc(f.label)}</dt><dd>${Array.isArray(f.value) ? `<ul>${f.value.map((v) => `<li>${inlineProse(v, links)}</li>`).join('')}</ul>` : inlineProse(f.value, links)}</dd>`).join('')}</dl>`
    : '';
  const where = item.where ? `<span class="doc-where">${esc(item.where)}</span>` : '';
  const code = item.codeText ? `<details class="doc-code"${item.codeOpen ? ' open' : ''}><summary>${esc(item.codeLabel ?? 'Declaration')}</summary><pre class="wrap"><code>${codeLines(highlight(item.codeText, item.codeLanguage))}</code></pre></details>` : '';
  const tag = kind === 'note' || kind === 'finding' ? 'aside' : 'article';
  return `<${tag} class="doc-item doc-${esc(slug(item.kind ?? 'item'))}" id="${esc(dom)}"${marks}><div class="doc-head" data-target-head="flex"><h4>${title}</h4>${tags}${where}</div>${item.body ? prose(item.body, links) : ''}${fields}${code}</${tag}>`;
}

function drawBlock(block, links, id) {
  if (block.block === 'prose') return prose(block.text, links);
  if (block.block === 'code') return `<pre class="doc-pre wrap"><code>${codeLines(highlight(block.text, block.language))}</code></pre>`;
  if (block.block === 'diagram') return drawDiagram(block.diagram, id, links);
  if (block.block === 'items') {
    const all = block.entries.map((e) => drawItem(e, links));
    const open = block.fold ? all.slice(0, block.fold.after) : all;
    const folded = block.fold ? all.slice(block.fold.after) : [];
    return `<div class="doc-items">${open.join('')}</div>${folded.length ? `<details class="doc-fold"><summary>${esc(block.fold.label ?? `${folded.length} more`)}</summary><div class="doc-items">${folded.join('')}</div></details>` : ''}`;
  }
  return '';
}

// The detail control, at the top of the contents. Shown by the page script;
// it only folds and unfolds items by their data-attention, nothing leaves the page.
// With no rated item, a hint takes the control's place, so a missing ratings file is visible.
const VIEW_NONE = '<p class="view-none">No attention ratings yet, so there is no detail filter and every item shows in full.</p>';
const VIEW_CTL = '<div class="view-ctl" role="radiogroup" aria-label="Detail" hidden><button type="button" role="radio" aria-checked="false" data-view="high">High only</button><button type="button" role="radio" aria-checked="true" data-view="default">Default</button><button type="button" role="radio" aria-checked="false" data-view="all">Everything</button></div>';

// The page. `bodyEnd` goes before </body>.
export function renderDoc(doc, { bodyEnd = '' } = {}) {
  const entries = itemsOf(doc);
  const bySection = new Map();
  for (const e of entries) bySection.set(e.item, e);
  // {references} in prose link to the items they name
  const links = new Map();
  for (const { item, dom } of entries) {
    for (const name of [item.id, ...(item.refs ?? [])]) if (!links.has(name)) links.set(name, { dom, label: item.title });
  }
  // the contents: each section, folding open to its items
  const toc = (doc.sections ?? [])
    .map((s) => {
      const head = `<a href="#${esc(sectionDom(s))}">${esc(s.title)}</a>${s.count != null ? ` <span class="doc-count">${esc(String(s.count))}</span>` : ''}`;
      const own = entries.filter((e) => e.section === s);
      if (!own.length) return `<li>${head}</li>`;
      const list = own.map((e) => `<li><a href="#${esc(e.dom)}">${e.item.code ? `<code>${esc(e.item.title)}</code>` : esc(e.item.title)}</a></li>`).join('');
      return `<li><details class="toc-sec"><summary>${head}</summary><ul>${list}</ul></details></li>`;
    })
    .join('');
  let n = 0;
  const sections = (doc.sections ?? [])
    .map((s) => {
      const blocks = (s.blocks ?? [])
        .map((b) => drawBlock(b.block === 'items' ? { ...b, entries: (b.items ?? []).map((i) => bySection.get(i)) } : b, links, `${sectionDom(s)}-d${++n}`))
        .join('');
      const body = `${s.text ? prose(s.text, links) : ''}${blocks}`;
      const inner = s.fold
        ? `<details class="doc-section-fold"><summary>${esc(s.fold)}</summary>${body}</details>`
        : body;
      return `<section class="doc-section" id="${esc(sectionDom(s))}" data-target="at:${esc(s.key)}" data-accepts="${esc((s.accepts ?? ['comment']).join(' '))}"><h2 data-target-head>${esc(s.title)}</h2>${inner}</section>`;
    })
    .join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.title)}</title>
<style>${DOC_CSS}${HIGHLIGHT_CSS}${CODE_CSS}${toc ? MENU_CSS : ''}</style>
</head><body>${toc ? MENU_BAR : ''}<div class="page">
<header class="top" id="top">${doc.kicker ? `<p class="kicker">${esc(doc.kicker)}</p>` : ''}<h1>${esc(doc.title)}</h1>${doc.summary ? `<div class="summary">${prose(doc.summary, links)}</div>` : ''}${doc.counts ? `<p class="counts" data-progress-after>${esc(doc.counts)}</p>` : '<p class="counts" data-progress-after></p>'}</header>
<div class="layout">${toc ? `<nav class="toc-nav" aria-label="Contents">${entries.some((e) => e.item.level) ? VIEW_CTL : VIEW_NONE}<details class="toc" open><summary>Contents</summary><ul>${toc}</ul></details></nav>` : ''}<main>${sections}</main></div>
</div>${toc ? MENU_DIALOG : ''}
<script>${DOC_SCRIPT}</script>${toc ? `<script>${MENU_SCRIPT}</script>` : ''}${bodyEnd}</body></html>`;
}

// ---- An adapter from a document -------------------------------------------

// Fills in an adapter's render, title, targets and richText from
// `doc(model)`, which returns the ReviewDoc. The document is built once per
// model. Everything else (name, url, cli, check, files, load, isLoadError,
// words, answerer...) is the skill's own. The "what changed" view compares
// two documents item by item (doc-diff.mjs), loading each side with the
// skill's `load`; a skill can bring its own `compare` and `changesTags`.
export function docAdapter(base) {
  // a rated item gets its level from the ratings file (attention.mjs), over item.level
  const ratingsOf = new WeakMap();
  base = withRatings(base, ratingsOf);
  const docs = new WeakMap();
  const docOf = (model) => {
    if (!docs.has(model)) docs.set(model, rateDoc(base.doc(model), ratingsOf.get(model)));
    return docs.get(model);
  };
  return {
    compare(dir, source, reader) {
      if (!base.files || !base.load) throw new NoCompareError('This page has no "what changed" view.');
      return compareDocSources(base, dir, source, reader);
    },
    changesTags: ({ files, ...cfg }) => changesTags({ ...cfg, script: files?.[CHANGES_CLIENT] }),
    ...base,
    clientFiles: { [CHANGES_CLIENT]: new URL('./doc-changes-client.js', import.meta.url), ...(base.clientFiles ?? {}) },
    render: (model, opts) => renderDoc(docOf(model), opts),
    title: (model) => docOf(model).title,
    targets: (model) => docTargets(docOf(model)),
    richText: (model) => {
      const links = new Map(itemsOf(docOf(model)).map(({ item, dom }) => [item.id, { dom, label: item.title }]));
      return (s) => inlineProse(s, links);
    },
    isLoadError: (e) => e instanceof NoCompareError || (base.isLoadError ? base.isLoadError(e) : false),
  };
}

export class NoCompareError extends Error {}

const CHANGES_CLIENT = 'doc-changes-client.js';
// JSON inside a <script> element: nothing in it can close the element.
const scriptJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => (c === '\u2028' ? '\\u2028' : '\\u2029'));

// What goes before </body> for the "what changed" view: its configuration
// ({ mode, source, comparison, error }) and the client that draws it.
export function changesTags({ mode, source = null, comparison = null, error = null, script = null } = {}) {
  if (mode === 'static' && !comparison) return '';
  const js = script ?? readFileSync(new URL('./doc-changes-client.js', import.meta.url), 'utf8');
  return `
<script type="application/json" id="changes-data">${scriptJson({ mode, source, error, comparison })}</script>
<script>${js}</script>
`;
}

// ---- Style and script ------------------------------------------------------

export const DOC_CSS = `
:root {
  color-scheme: light dark;
  --bg: #faf9fc; --surface: #ffffff; --fg: #1e1c24; --muted: #5e5a69; --rule: #d9d5e0;
  --accent: #5b34a8; --accent-tint: #efeaf8; --warn: #8a4b00; --warn-tint: #fbf1e3;
  --bar1: 2.6rem; --bar2: 2.2rem;
  --mono: ui-monospace, "Cascadia Mono", "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  --sans: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --serif: Georgia, "Iowan Old Style", "Times New Roman", serif;
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #16141a; --surface: #1e1b24; --fg: #e6e3ec; --muted: #a29db0; --rule: #3b3646; --accent: #b9a2f0; --accent-tint: #2b2440; --warn: #f0c07a; --warn-tint: #33291a; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.55 var(--sans); }
code, pre { font-family: var(--mono); font-size: 0.9em; }
a { color: var(--accent); text-underline-offset: 2px; }
a.ref { text-decoration: none; } a.ref:hover { text-decoration: underline; } a.ref code { color: inherit; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
h1 { font: 700 2rem/1.2 var(--serif); margin: 0 0 0.5rem; }
h2 { font: 700 1.35rem/1.25 var(--serif); margin: 0 0 0.6rem; }
h4 { font-size: 1rem; margin: 0; overflow-wrap: anywhere; }
p { margin: 0.45rem 0; }
ul { margin: 0.3rem 0; padding-left: 1.3rem; }
.page { max-width: 1400px; margin: 0 auto; padding: 1.5rem 1rem 5rem; }
.top { margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 1px solid var(--rule); }
.kicker { margin: 0; font: 600 0.75rem/1.4 var(--sans); letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }
.top .summary p { font-size: 1.05rem; }
.counts { color: var(--muted); font-size: 0.9rem; margin: 0.6rem 0 0; }
.toc { border: 1px solid var(--rule); background: var(--surface); padding: 0.5rem 0.9rem; margin-bottom: 1.5rem; font-size: 0.9rem; }
.toc > summary { cursor: pointer; font-weight: 600; }
.toc ul { list-style: none; padding-left: 0; margin: 0.4rem 0; }
.toc li { margin: 0.1rem 0; }
.toc li:not(:has(> details)) { display: flex; align-items: baseline; }
.toc-sec > summary { display: flex; align-items: baseline; cursor: pointer; list-style: none; }
.toc-sec > summary::-webkit-details-marker { display: none; }
.toc-sec > summary::before { content: '▸'; color: var(--muted); font-size: 0.75em; width: 0.9em; flex: none; }
.toc-sec[open] > summary::before { content: '▾'; }
.toc-sec ul { margin: 0 0 0.3rem 0.9rem; font-size: 0.85rem; }
.toc-sec ul a { padding: 0.08rem 0.5rem; overflow-wrap: anywhere; }
.toc-sec ul code { font-size: 0.95em; }
.toc a { display: block; flex: 1; padding: 0.15rem 0.5rem; text-decoration: none; }
.toc a:hover { text-decoration: underline; }
.toc a[aria-current] { font-weight: 600; background: var(--accent-tint); box-shadow: inset 3px 0 0 var(--accent); }
.toc .doc-count { font-size: 0.8rem; font-variant-numeric: tabular-nums; }
@media (min-width: 61em) {
  .layout { display: grid; grid-template-columns: 15rem minmax(0, 1fr); gap: 2.5rem; align-items: start; }
  .toc-nav { position: sticky; top: 1rem; max-height: calc(100vh - 2rem); overflow-y: auto; border-right: 1px solid var(--rule); padding-right: 0.8rem; }
  .toc { border: 0; background: transparent; padding: 0; margin: 0; }
  .toc > summary { display: none; }
}
.doc-count { color: var(--muted); }
.doc-section { margin: 0 0 2.2rem; scroll-margin-top: 1rem; }
.doc-items { display: grid; gap: 0.6rem; }
.doc-item { background: var(--surface); border: 1px solid var(--rule); border-radius: 4px; padding: 0.6rem 0.8rem; scroll-margin-top: 1rem; }
aside.doc-item { border-left: 3px solid var(--warn); }
.doc-item[data-attention="high"] { border-left: 3px solid var(--accent); }
.doc-item:target { box-shadow: 0 0 0 2px var(--accent); }
.doc-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.3rem 0.6rem; }
.doc-head h4 { margin-right: auto; }
.doc-tag { font: 600 0.7rem/1 var(--sans); letter-spacing: 0.05em; text-transform: uppercase; padding: 0.2rem 0.4rem; border-radius: 2px; border: 1px solid var(--rule); color: var(--muted); }
.doc-tag-warn { border-color: var(--warn); color: var(--warn); background: var(--warn-tint); }
.doc-tag-accent { border-color: var(--accent); color: var(--accent); background: var(--accent-tint); }
.doc-where { font: 0.8rem var(--mono); color: var(--muted); }
.doc-fields { display: grid; grid-template-columns: max-content 1fr; gap: 0.15rem 0.8rem; margin: 0.4rem 0 0; font-size: 0.92rem; }
.doc-fields dt { color: var(--muted); }
.doc-fields dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.doc-fields ul { margin: 0; padding-left: 1.1rem; }
@media (max-width: 560px) { .doc-fields { grid-template-columns: 1fr; } .doc-fields dd { margin-bottom: 0.3rem; } }
.doc-code summary, .doc-fold > summary, .doc-section-fold > summary { cursor: pointer; color: var(--accent); font-size: 0.9rem; margin-top: 0.4rem; }
.doc-fold { margin-top: 0.6rem; }
.doc-fold > .doc-items { margin-top: 0.6rem; }
pre { overflow-x: auto; background: var(--bg); border: 1px solid var(--rule); padding: 0.5rem; margin: 0.4rem 0 0; font-size: 0.82rem; line-height: 1.45; }
.doc-diagram { margin: 0.6rem 0 1rem; }
.doc-diagram figcaption { color: var(--muted); font-size: 0.9rem; }
.legend { list-style: none; padding: 0; margin: 0 0 0.3rem; display: flex; flex-wrap: wrap; gap: 0.2rem 1rem; font-size: 0.85rem; color: var(--muted); }
.legend li { display: flex; align-items: center; gap: 0.35rem; }
.legend svg { color: var(--fg); }
.legend-arrow path { stroke: currentColor; stroke-width: 1.4; fill: none; }
.legend-arrow .head { fill: currentColor; stroke: none; }
.diagram { overflow-x: auto; border: 1px solid var(--rule); background: var(--surface); padding: 0.5rem; }
.diagram svg { display: block; width: 100%; height: auto; color: var(--fg); font-family: var(--sans); }
svg .shape { fill: var(--surface); stroke: currentColor; stroke-width: 1.5; }
svg .shape-plain { stroke-dasharray: 3 3; }
svg .shape-plain.shape-state { stroke-dasharray: none; }
svg .plain-name { font: 13px var(--sans); fill: currentColor; }
svg .box-sub { font: 11.5px var(--sans); fill: var(--muted); }
svg .edge path { stroke: currentColor; stroke-width: 1.4; }
svg .head { fill: currentColor; }
svg .edge-label { font: 12px var(--mono); fill: currentColor; }
svg .label-bg { fill: var(--surface); stroke: var(--rule); stroke-width: 0.8; }
svg .frame rect { fill: var(--bg); stroke: var(--muted); stroke-width: 1.2; }
svg .frame text { font: 600 11px var(--sans); letter-spacing: 0.05em; text-transform: uppercase; fill: var(--muted); }
.view-ctl { display: flex; border: 1px solid var(--rule); border-radius: 6px; overflow: hidden; margin-bottom: 0.8rem; font-size: 0.8rem; }
.view-ctl[hidden] { display: none; }
.view-none { margin: 0 0 0.8rem; padding: 0.4rem 0.5rem; font-size: 0.8rem; color: var(--muted); border: 1px dashed var(--rule); border-radius: 6px; }
.view-ctl button { flex: 1; background: var(--surface); color: var(--fg); border: 0; border-right: 1px solid var(--rule); padding: 0.4rem 0.3rem; font: inherit; cursor: pointer; }
.view-ctl button:last-child { border-right: 0; }
.view-ctl button[aria-checked="true"] { background: var(--accent); color: var(--bg); font-weight: 700; }
html[data-view="default"] .doc-item[data-attention="low"]:not(.rv-open):not(:target) > :not(.doc-head),
html[data-view="high"] .doc-item:not([data-attention="high"]):not(.rv-open):not(:target) > :not(.doc-head) { display: none; }
.doc-show { display: none; font: inherit; font-size: 0.8rem; color: var(--accent); background: none; border: 0; padding: 0; cursor: pointer; }
html[data-view="default"] .doc-item[data-attention="low"]:not(.rv-open):not(:target) .doc-show,
html[data-view="high"] .doc-item:not([data-attention="high"]):not(.rv-open):not(:target) .doc-show { display: inline; }
html[data-view="default"] .doc-item[data-attention="low"]:not(.rv-open):not(:target) .doc-head,
html[data-view="high"] .doc-item:not([data-attention="high"]):not(.rv-open):not(:target) .doc-head { cursor: pointer; }
[data-rv-done] { opacity: 0.75; }
html.rv-open-only [data-rv-done] { display: none; }
`;

// What the client scripts ask of the page (window.reviewPage): keep and put
// back the reader's place across a reload, and jump to an element, opening
// any fold around it.
export const DOC_SCRIPT = `(function () {
  var KEY = 'review-doc-place:' + location.pathname;
  function savePlace() { try { sessionStorage.setItem(KEY, String(window.scrollY)); } catch (e) {} }
  function restoreScroll() {
    var y = null;
    try { y = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch (e) {}
    if (y !== null && !location.hash) window.scrollTo(0, Number(y) || 0);
  }
  function jumpTo(node) {
    if (!node) return;
    for (var d = node.parentElement; d; d = d.parentElement) if (d.tagName === 'DETAILS') d.open = true;
    if (node.tagName === 'DETAILS') node.open = true;
    if (node.classList && node.classList.contains('doc-item')) node.classList.add('rv-open');
    node.scrollIntoView({ block: 'start' });
    if (node.focus) { if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1'); node.focus({ preventScroll: true }); }
  }
  // the detail control: High only, Default, Everything (as the planner's)
  var ctl = document.querySelector('.view-ctl');
  if (ctl) {
    var saved = 'default';
    try { var sv = localStorage.getItem('review-view'); if (sv === 'high' || sv === 'default' || sv === 'all') saved = sv; } catch (e) {}
    var applyView = function (v) {
      document.documentElement.setAttribute('data-view', v);
      [].forEach.call(document.querySelectorAll('.doc-item.rv-open'), function (n) { n.classList.remove('rv-open'); });
      [].forEach.call(ctl.querySelectorAll('button'), function (b) {
        var on = b.getAttribute('data-view') === v;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      });
    };
    var chooseView = function (v) {
      try { localStorage.setItem('review-view', v); } catch (err) {}
      applyView(v);
    };
    ctl.hidden = false;
    ctl.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) chooseView(b.getAttribute('data-view')); });
    ctl.addEventListener('keydown', function (e) {
      var step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      var bs = [].slice.call(ctl.querySelectorAll('button'));
      var i = bs.indexOf(document.activeElement);
      if (i < 0) i = bs.findIndex(function (b) { return b.getAttribute('aria-checked') === 'true'; });
      var next = bs[(i + step + bs.length) % bs.length];
      chooseView(next.getAttribute('data-view'));
      next.focus();
    });
    // a folded item shows only its head; a click on the head or "show" opens it
    [].forEach.call(document.querySelectorAll('.doc-item > .doc-head'), function (h) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'doc-show'; b.textContent = 'show';
      h.appendChild(b);
    });
    document.addEventListener('click', function (e) {
      var h = e.target.closest('.doc-item > .doc-head');
      if (!h || (e.target.closest('a, input, select, textarea') ) || (e.target.closest('button') && !e.target.closest('.doc-show'))) return;
      var it = h.parentElement;
      if (getComputedStyle(h).cursor === 'pointer') it.classList.add('rv-open');
    });
    applyView(saved);
  }
  window.addEventListener('beforeunload', savePlace);
  window.addEventListener('hashchange', function () { var n = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (n) jumpTo(n); });
  // the contents list marks the section being read
  var links = [].slice.call(document.querySelectorAll('.toc > ul > li > a[href^="#"], .toc-sec > summary > a[href^="#"]'));
  function mark() {
    var cur = null;
    links.forEach(function (a) { var s = document.getElementById(a.getAttribute('href').slice(1)); if (s && s.getBoundingClientRect().top < window.innerHeight * 0.3) cur = a; });
    if (!cur && links.length) cur = links[0];
    links.forEach(function (a) {
      if (a === cur) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
      var sec = a.closest('.toc-sec');
      if (sec && a === cur) sec.open = true;
    });
    // and the item being read, within the current section
    var line = window.innerHeight * 0.3;
    var item = null;
    var sec = cur && cur.closest('.toc-sec');
    [].forEach.call(document.querySelectorAll('.toc-sec ul a[aria-current]'), function (a) { a.removeAttribute('aria-current'); });
    if (sec) {
      [].forEach.call(sec.querySelectorAll('ul a[href^="#"]'), function (a) {
        var n = document.getElementById(a.getAttribute('href').slice(1));
        if (n && n.offsetParent !== null && n.getBoundingClientRect().top < line) item = a;
      });
    }
    if (item) {
      item.setAttribute('aria-current', 'true');
      // keep it in view in the sidebar, when the sidebar scrolls on its own
      var nav = item.closest('.toc-nav');
      if (nav && nav.scrollHeight > nav.clientHeight && getComputedStyle(nav).position === 'sticky') {
        var r = item.getBoundingClientRect(), b = nav.getBoundingClientRect();
        if (r.top < b.top || r.bottom > b.bottom) nav.scrollTop += r.top - b.top - nav.clientHeight / 3;
      }
    }
  }
  var queued = false;
  window.addEventListener('scroll', function () { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; mark(); }); }, { passive: true });
  mark();
  window.reviewPage = { savePlace: savePlace, restoreScroll: restoreScroll, jumpTo: jumpTo };
})();`;

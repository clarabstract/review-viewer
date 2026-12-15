// A review page drawn from a ReviewDoc: data an adapter hands over instead of
// HTML (docs/review-doc.md). The adapter builds the document from its model;
// this draws it, with the markers the client scripts look for, and lists what
// on it can be answered. Every page is drawn here; docAdapter() makes an
// adapter of one.

import { renderFlow, renderMap } from './diagrams.mjs';
import { layoutGrid } from './map-layout.mjs';
import { rateDoc, withRatings } from './attention.mjs';
import { CODE_CSS, HIGHLIGHT_CSS, codeLines, highlight } from './highlight.mjs';
import { MENU_CSS } from './menu.mjs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { App } from './build/doc-page.mjs';
import { clientBundleTag } from './client-tag.mjs';
import { esc } from './util.mjs';
import { compareDocSources } from './doc-diff.mjs';
import { casesCount, documentTag, listBlocks } from './document-data.mjs';

// ---- Prose ---------------------------------------------------------------

// The restricted prose a document's text is written in: paragraphs split by a
// blank line, `code` in backticks, and {references} to items on the page,
// which link to them. A reference to nothing on the page shows as code, and
// so does code that names nothing there; code that is exactly the name of an
// item (its id, or one of its `refs`) links to it, as {name} would.
export function prose(text, links = new Map()) {
  const inline = (s) =>
    s
      .split(/(`[^`]*`|\{[^{}]+\})/)
      .map((part) => {
        if (/^`[^`]*`$/.test(part)) {
          // code that is exactly the name of an item on the page links to it
          const name = part.slice(1, -1);
          const to = links.get(name);
          return to ? `<a class="ref" href="#${esc(to.dom)}"><code>${esc(name)}</code></a>` : `<code>${esc(name)}</code>`;
        }
        const ref = /^\{([^{}]+)\}$/.exec(part);
        if (ref && (links.has(ref[1]) || !/\s/.test(ref[1]))) { // braces around words that name nothing are just braces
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

// What {references} and `code` in prose link to: each item by its id, then by
// its `refs` (names the item answers to, such as the members of a type),
// where an id wins over a ref and the first item over a later one.
export function linkMap(entries) {
  const links = new Map();
  for (const { item, dom } of entries) if (!links.has(item.id)) links.set(item.id, { dom, label: item.title });
  for (const { item, dom } of entries) for (const name of item.refs ?? []) if (!links.has(name)) links.set(name, { dom, label: item.title });
  return links;
}

// ---- Targets -------------------------------------------------------------

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';

const ACCEPTS_DEFAULT = { note: ['verdict', 'comment'], finding: ['verdict', 'comment'], on: ['comment'] };

// An entry in an items block that shows an item written out elsewhere in
// the document ({ ref: id, compact? }), not an item of its own.
export const isOccurrence = (entry) => entry != null && entry.ref != null;

// Every item in the document, with the element id it gets (item.dom, else
// one made from its kind and id): those in the sections' items blocks, and
// after each item those in the items blocks inside it (item.blocks, with
// `parent` set). Occurrences are left out. `listId`: the address of the list
// it is approved with, the nearest block or section around it that takes a verdict.
export function itemsOf(doc) {
  const out = [];
  const used = new Set();
  const verdictAt = (at, accepts) => (at != null && (accepts ?? []).includes('verdict') ? `at:${at}` : null);
  const walk = (blocks, section, parent, around) => {
    for (const block of blocks ?? []) {
      if (block.block !== 'items') continue;
      const listId = verdictAt(block.target, block.accepts) ?? around;
      for (const item of block.items ?? []) {
        if (isOccurrence(item)) continue;
        let dom = item.dom ?? `${slug(item.kind ?? 'item')}-${slug(item.id)}`;
        for (let n = 2; item.dom == null && used.has(dom); n++) dom = `${slug(item.kind ?? 'item')}-${slug(item.id)}-${n}`;
        used.add(dom);
        out.push(parent ? { item, dom, section, parent, listId } : { item, dom, section, listId });
        walk(item.blocks, section, item, listId);
      }
    }
  };
  for (const section of doc.sections ?? []) walk(section.blocks, section, null, verdictAt(sectionAt(section), section.accepts));
  return out;
}

export const sectionDom = (s) => s.dom ?? `section-${slug(s.key)}`;
// A section's address in the walkthrough: section.target, else its key; null
// when it takes no answers of its own.
export const sectionAt = (s) => (s.target === undefined ? s.key : s.target);
// A block's element id: block.dom, else one made from its section's and its place.
export const blockDom = (s, i) => s.blocks[i].dom ?? `${sectionDom(s)}-b${i + 1}`;
// Whether a block is drawn in an element of its own (it has an id or an address).
export const ownsElement = (b) => b.dom != null || b.target != null;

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
  for (const { item, dom, listId } of itemsOf(doc)) {
    const t = item.target;
    if (!t) continue;
    if (t.note != null) {
      notes.push({
        note: t.note, kind: item.kind ?? 'choice', level: item.level ?? 'normal', on: t.of ?? null, name: item.title, dom,
        accepts: item.accepts ?? ACCEPTS_DEFAULT.note, what: item.what ?? 'a choice', info: { kind: item.kind ?? 'choice' },
        wording: [item.title, item.body ?? ''],
      });
    } else if (t.finding != null) {
      findings.push({ finding: t.finding, name: item.title, dom, level: item.level ?? 'normal', listId, accepts: item.accepts ?? ACCEPTS_DEFAULT.finding, what: 'a finding', info: { kind: 'finding' } });
    } else if (t.on != null) {
      const accepts = item.accepts ?? ACCEPTS_DEFAULT.on;
      items.push({ on: t.on, type: slug(item.kind ?? 'item'), name: item.title, dom, level: item.level ?? null, casesCount: item.cases && accepts.includes('cases') ? casesCount(item.cases) : null, accepts, what: item.what ?? `an item`, label: `${item.kind ?? 'item'} ${item.title}`, info: {} });
    }
  }
  const walkthrough = [];
  // the summary has no id: it is found by its selector
  if (doc.summaryTarget != null) walkthrough.push({ at: doc.summaryTarget, name: 'Summary', dom: null, sel: '.top > .summary', accepts: ['comment'], what: 'the summary', info: {} });
  for (const s of doc.sections ?? []) {
    if (sectionAt(s) != null) walkthrough.push({ at: sectionAt(s), name: s.title, dom: sectionDom(s), accepts: s.accepts ?? ['comment'], what: 'a section of the page', info: {} });
    (s.blocks ?? []).forEach((b, i) => {
      if (b.target == null) return;
      walkthrough.push({ at: b.target, name: b.title ?? `${b.block} in "${s.title}"`, dom: blockDom(s, i), accepts: b.accepts ?? ['comment'], what: 'a part of the page', info: {} });
    });
  }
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
  return items.map(([svg, t]) => `<li>${svg}${esc(t)}</li>`).join('');
}

// The key to a diagram with doc-supplied labels (diagram.legend): each
// encoding the diagram uses that has a label, in a fixed order.
const LEGEND_ORDER = ['arrows', 'both', 'frames', 'build', 'modify', 'reuse', 'external', 'outside', 'states', 'high', 'low', 'notes', 'dim'];
function legendKey(use, labels) {
  const sample = (cls, extra = '', wrap = '') =>
    `<svg width="34" height="18" viewBox="0 0 34 18" aria-hidden="true"${wrap}><rect class="shape ${cls}" x="2" y="2" width="30" height="14" rx="${cls === 'shape-build' ? 6 : 2}"/>${extra}</svg>`;
  const dot = (cls, body = '') => `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" class="${cls}"><circle cx="9" cy="9" r="${body ? 8 : 6}"/>${body}</svg>`;
  const svgs = {
    arrows: '<svg width="34" height="18" viewBox="0 0 34 18" aria-hidden="true" class="legend-arrow"><path d="M2 9 L26 9"/><path class="head" d="M32 9 L25 5 L25 13 Z"/></svg>',
    both: '<svg width="34" height="18" viewBox="0 0 34 18" aria-hidden="true" class="legend-arrow"><path d="M8 9 L26 9"/><path class="head" d="M32 9 L25 5 L25 13 Z"/><path class="head" d="M2 9 L9 5 L9 13 Z"/></svg>',
    frames: '<svg width="34" height="18" viewBox="0 0 34 18" aria-hidden="true" class="legend-frame"><rect x="1.5" y="1.5" width="31" height="15" rx="4"/></svg>',
    build: sample('shape-build'),
    modify: sample('shape-modify', '<rect class="shape-inner" x="5" y="5" width="24" height="8"/>'),
    reuse: sample('shape-reuse'),
    external: sample('shape-external'),
    outside: sample('shape-plain').replace('rx="2"', 'rx="7"'),
    states: sample('shape-plain shape-state').replace('rx="2"', 'rx="7"'),
    high: dot('legend-flag', '<text x="9" y="13" text-anchor="middle">!</text>'),
    low: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" class="legend-skip"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>',
    notes: dot('legend-note'),
    dim: sample('shape-build', '', ' class="legend-dim"'),
  };
  return LEGEND_ORDER.filter((k) => use[k] && labels[k] != null).map((k) => `<li>${svgs[k]}${esc(labels[k])}</li>`).join('');
}

// A `map` or `states` diagram: { kind, layers, conns, groups?, subtitles?,
// highlight?, layout?, peek?, legend?, label?, caption }. layers are rows of
// cells (null for a gap): { id, name } is a plain box; a cell with a `shape`
// (build, modify, reuse, external) is a box for an item on the page,
// { id, shape, ref?, kind?, title?, level?, peek?, notes?: { count, href? } },
// named by its id, linking to the item `ref` (else `id`) names, with that
// item's level unless it has its own. conns are { key, from, to, label?,
// both? } between cell ids; `layout` (map-layout.mjs's layoutGrid result)
// replaces laying the cells out here. `highlight`: the ids in focus, the
// rest dimmed. `peek`: boxes preview their items (data-peek, the item's
// element id; a cell's own `peek` wins). `legend`: labels for the
// encodings, as { arrows, both, frames, build, modify, reuse, external,
// outside, states, high, low, notes, dim, key? }; the key lists those used.
// A `flow` diagram: { kind: 'flow', steps: [{ from, to, label }], peek?,
// label?, caption }, each end { ref } (an item) or { name, peek? }.
export function drawDiagram(diagram, id = 'diagram', links = new Map()) {
  const { legend: items, svg } = diagramParts(diagram, id, { links });
  return `<figure class="doc-diagram">${items ? `<ul class="legend" aria-label="Legend">${items}</ul>` : ''}<div class="diagram">${svg}</div>${diagram.caption ? `<figcaption>${prose(diagram.caption, links)}</figcaption>` : ''}</figure>`;
}

// A diagram drawn: its legend's items (HTML, empty for a map without
// labels), its SVG, and, with doc-supplied labels, `key`, the summary of
// the key's fold. `links` maps item ids to { dom }; `levelOf(id)` is an
// item's level.
export function diagramParts(diagram, id = 'diagram', { links = new Map(), levelOf = () => null } = {}) {
  const domOf = (k) => links.get(k)?.dom ?? k;
  const peekOf = (k, own) => (own != null ? ` data-peek="${esc(own)}"` : diagram.peek && links.has(k) ? ` data-peek="${esc(domOf(k))}"` : '');
  if (diagram.kind === 'flow') {
    const ends = new Map();
    const end = (p = {}) => {
      if (p.ref == null) return { name: p.name ?? '' };
      if (p.peek != null) ends.set(p.ref, p.peek);
      return { component: p.ref };
    };
    const steps = (diagram.steps ?? []).map((s) => ({ from: end(s.from), to: end(s.to), label: s.label ?? '' }));
    const svg = renderFlow(steps, { label: diagram.label ?? 'Sequence diagram', href: (k) => `#${domOf(k)}`, peek: (k) => peekOf(k, ends.get(k)) });
    return { legend: '', svg };
  }
  const states = diagram.kind === 'states';
  const cells = (diagram.layers ?? []).flat().filter((c) => c && !c.empty && c.id != null);
  const boxes = new Map(cells.filter((c) => c.shape != null).map((c) => [c.id, c]));
  const layers = (diagram.layers ?? []).map((row) => row.map((c) => (!c ? { empty: true } : c.shape != null ? { id: c.id, span: c.span } : { ...c, outside: true })));
  const subtitles = diagram.subtitles instanceof Map ? diagram.subtitles : new Map(Object.entries(diagram.subtitles ?? {}));
  const layout = diagram.layout ?? layoutGrid(layers, diagram.conns ?? [], { groups: diagram.groups ?? [], subtitles });
  const refOf = (k) => boxes.get(k)?.ref ?? k;
  const level = (k) => boxes.get(k)?.level ?? levelOf(refOf(k)) ?? 'normal';
  const notes = (k) => boxes.get(k)?.notes ?? null;
  const svg = renderMap(layout, {
    id,
    states,
    highlight: diagram.highlight ?? [],
    label: diagram.label ?? (states ? 'State diagram' : 'Map'),
    componentsByKey: new Map([...boxes].map(([k, c]) => [k, { action: c.shape, kind: c.kind, purpose: c.title }])),
    noteCount: (k) => notes(k)?.count ?? 0,
    noteHref: (k) => notes(k)?.href ?? `#${id}-notes`,
    peek: (k) => peekOf(refOf(k), boxes.get(k)?.peek),
    level,
    href: (k) => `#${domOf(refOf(k))}`,
  });
  if (!diagram.legend) return { legend: legend(diagram, layout), svg };
  const items = [...boxes.keys()];
  const use = {
    outside: !states && cells.some((c) => c.shape == null),
    states,
    both: layout.routes.some((r) => r.both),
    high: items.some((k) => level(k) === 'high'),
    low: items.some((k) => level(k) === 'low'),
    notes: items.some((k) => (notes(k)?.count ?? 0) > 0),
    dim: (diagram.highlight ?? []).length > 0,
    arrows: layout.routes.length > 0,
    frames: layout.frames.size > 0,
  };
  for (const a of ['build', 'modify', 'reuse', 'external']) use[a] = [...boxes.values()].some((c) => c.shape === a);
  return { legend: legendKey(use, diagram.legend), svg, key: diagram.legend.key ?? 'Key' };
}

// What an item keeps of what the adapter wrote: what the page draws. (Its
// declaration is highlighted, its blocks and its address are made ready.)
const ITEM_FIELDS = ['id', 'title', 'tags', 'levelMark', 'where', 'body', 'brief', 'why', 'fields', 'cases', 'peek', 'codeLabel', 'codeOpen', 'edge', 'level', 'shown'];
const PAGE_FIELDS = ['title', 'pageTitle', 'titleCode', 'kicker', 'kindIcon', 'status', 'lines', 'summary', 'summaryTarget', 'counts', 'countsLink'];
const pick = (from, keys) => Object.fromEntries(keys.filter((k) => from[k] != null).map((k) => [k, from[k]]));

// The document as data (document-data.mjs says its shape): each item once, by
// its element id, with its address and highlighted code; each block ready to
// draw; the links {references} make. Plain JSON, with nothing shared.
export function documentOf(doc) {
  const entries = itemsOf(doc);
  const byItem = new Map(entries.map((e) => [e.item, e]));
  const byId = new Map();
  for (const e of entries) if (!byId.has(e.item.id)) byId.set(e.item.id, e);
  // {references} in prose link to the items they name
  const links = linkMap(entries);
  const levelOf = (k) => byId.get(k)?.item.level ?? null;
  // the first diagram's key is open; later ones keep theirs folded, a click away
  let firstKey = true;
  const entryOf = (i) => {
    if (!isOccurrence(i)) return itemOf(byItem.get(i));
    const of = byId.get(i.ref);
    return of ? { ref: itemOf(of), ...(i.compact ? { compact: true } : {}), ...(i.shown ? { shown: true } : {}) } : null;
  };
  // a block ready to draw: the items it lists, code highlighted, a diagram drawn
  const blockOf = (b, own, id) => {
    const { dom: _dom, target: _target, ...rest } = b;
    const out = own ? { ...rest, own } : rest;
    if (b.block === 'items') return { ...out, items: (b.items ?? []).map(entryOf).filter(Boolean) };
    if (b.block === 'code') {
      const { text, language, ...block } = out;
      return { ...block, html: codeLines(highlight(text, language)) };
    }
    if (b.block === 'diagram') {
      const { diagram, ...block } = out;
      const drawn = diagramParts(diagram, own?.dom ?? id, { links, levelOf });
      if (drawn.key != null) {
        drawn.keyOpen = firstKey;
        firstKey = false;
      }
      return { ...block, drawn: { ...drawn, label: diagram.label ?? null, caption: diagram.caption ?? null } };
    }
    return out;
  };
  // an item, made ready once, when first listed; returns its element id
  const ready = new Map();
  const itemOf = ({ item, dom, listId }) => {
    if (ready.has(dom)) return dom;
    ready.set(dom, null);
    const t = item.target;
    const kind = t?.note != null ? 'note' : t?.finding != null ? 'finding' : t?.on != null ? 'on' : null;
    ready.set(dom, {
      dom,
      ...pick(item, ITEM_FIELDS),
      kindSlug: slug(item.kind ?? 'item'),
      ...(item.code ? { code: true } : {}),
      ...(kind ? { target: `${kind}:${t[kind]}`, accepts: item.accepts ?? ACCEPTS_DEFAULT[kind] } : {}),
      ...(kind === 'finding' && listId ? { listId } : {}),
      ...(item.about != null ? { about: `on:${item.about}` } : {}),
      ...(item.codeText ? { codeHtml: codeLines(highlight(item.codeText, item.codeLanguage)) } : {}),
      blocks: (item.blocks ?? []).map((b, i) => blockOf(b, b.dom != null ? { dom: b.dom, at: b.target ?? null } : null, `${dom}-d${i + 1}`)),
    });
    return dom;
  };
  // with doc.numbered, the sections outside a group are numbered 1, 2, ...
  let num = 0;
  let n = 0;
  // a group named in doc.groupHeads ({ [group]: element id }) gets a heading before its first section, and its sections are parts under it
  const heads = doc.groupHeads ?? {};
  const headed = (section) => section.group != null && heads[section.group] != null;
  const sections = (doc.sections ?? []).map((section, i, all) => ({
    dom: sectionDom(section),
    at: sectionAt(section) ?? null,
    accepts: section.accepts ?? ['comment'],
    title: section.title,
    ...pick(section, ['group', 'count', 'text', 'fold']),
    num: doc.numbered && section.group == null ? ++num : null,
    headed: headed(section),
    groupHead: headed(section) && (i === 0 || all[i - 1].group !== section.group) ? { title: section.group, dom: heads[section.group] } : null,
    blocks: (section.blocks ?? []).map((b, j) => blockOf(b, ownsElement(b) ? { dom: blockDom(section, j), at: b.target ?? null } : null, `${sectionDom(section)}-d${++n}`)),
  }));
  // blocks in the header, under the summary (no addresses of their own)
  const topBlocks = (doc.topBlocks ?? []).map((b, i) => blockOf(b, b.dom != null ? { dom: b.dom, at: null } : null, `top-d${i + 1}`));
  const document = {
    ...pick(doc, PAGE_FIELDS),
    summaryLive: doc.summaryLive ? { ...doc.summaryLive, targets: doc.summaryLive.targets.map((k) => `note:${k}`) } : null,
    hasLevels: entries.some((e) => e.item.level),
    // doc.collapse false: items outside the level groups never fold away to their heads
    collapse: doc.collapse !== false,
    links: Object.fromEntries([...links].map(([name, to]) => [name, to.dom])),
    topBlocks,
    sections,
    items: Object.fromEntries(entries.filter((e) => ready.get(e.dom)).map((e) => [e.dom, ready.get(e.dom)])),
  };
  listBlocks(document).forEach(({ block, targets }, i) => Object.assign(block, { listKey: `list-${i + 1}`, targets }));
  return JSON.parse(JSON.stringify(document));
}

// The page: the document drawn with the React components in src/doc (built
// into src/build), the phone menu's bar, the document itself as data, and the
// browser bundle (client-tag.mjs). `bodyEnd` goes before </body>.
// `bundle` is the text of the bundle to inline (the current file's, unless given).
export function renderDoc(doc, { bodyEnd = '', bundle } = {}) {
  const document = documentOf(doc);
  const nav = document.sections.length > 0;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.pageTitle ?? doc.title)}</title>
<style>${DOC_CSS}${HIGHLIGHT_CSS}${CODE_CSS}${nav ? MENU_CSS : ''}</style>
</head><body><div id="root">${renderToString(createElement(App, { document }))}</div>
${documentTag(document, scriptJson)}${clientBundleTag(bundle)}${bodyEnd}</body></html>`;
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
    changesTags,
    ...base,
    render: (model, opts) => renderDoc(docOf(model), opts),
    title: (model) => docOf(model).title,
    targets: (model) => docTargets(docOf(model)),
    richText: (model) => {
      const links = linkMap(itemsOf(docOf(model)));
      // a piece of text between code or bold: inlineProse trims, and the spaces at its ends matter here
      const rich = (s) => /^\s*/.exec(s)[0] + (s.trim() ? inlineProse(s, links) + /\s*$/.exec(s)[0] : '');
      // code in a reply that names an item links to it
      rich.code = (name) => {
        const to = links.get(name);
        return to ? `<a class="ref" href="#${esc(to.dom)}"><code>${esc(name)}</code></a>` : null;
      };
      return rich;
    },
    isLoadError: (e) => e instanceof NoCompareError || (base.isLoadError ? base.isLoadError(e) : false),
  };
}

export class NoCompareError extends Error {}

// JSON inside a <script> element: nothing in it can close the element.
const scriptJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => (c === '\u2028' ? '\\u2028' : '\\u2029'));

// What goes before </body> for the "what changed" view: its configuration
// ({ mode, source, comparison, error }), which the browser bundle draws
// (src/ui/Changes.jsx), which draws only data of its own kind ('doc').
export function changesTags({ mode, source = null, comparison = null, error = null } = {}) {
  if (mode === 'static' && !comparison) return '';
  return `
<script type="application/json" id="changes-data">${scriptJson({ kind: 'doc', mode, source, error, comparison })}</script>
`;
}

// ---- Style and script ------------------------------------------------------

export const DOC_CSS = `
:root {
  color-scheme: light dark;
  --bg: #faf9fc; --surface: #ffffff; --fg: #1e1c24; --muted: #5e5a69; --rule: #d9d5e0;
  --accent: #5b34a8; --accent-tint: #efeaf8; --warn: #8a4b00; --warn-tint: #fbf1e3; --danger: #b3261e; --ok: #2e6b3a;
  --chev: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m9 18 6-6-6-6'/%3E%3C/svg%3E");
  --bar1: 2.6rem; --bar2: 2.2rem;
  --mono: ui-monospace, "Cascadia Mono", "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  --sans: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --serif: Georgia, "Iowan Old Style", "Times New Roman", serif;
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #16141a; --surface: #1e1b24; --fg: #e6e3ec; --muted: #a29db0; --rule: #3b3646; --accent: #b9a2f0; --accent-tint: #2b2440; --warn: #f0c07a; --warn-tint: #33291a; --danger: #f2a49c; --ok: #8fd19e; }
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
.kicker { margin: 0 0 0.3rem; font: 600 0.8rem/1.4 var(--sans); color: var(--muted); }
.top .summary p { font-size: 1.05rem; }
.counts { color: var(--muted); font-size: 0.9rem; margin: 0.6rem 0 0; }
.toc { border: 1px solid var(--rule); background: var(--surface); padding: 0.5rem 0.9rem; margin-bottom: 1.5rem; font-size: 0.9rem; }
.toc > summary { cursor: pointer; font-weight: 600; }
.toc ul { list-style: none; padding-left: 0; margin: 0.4rem 0; }
.toc li { margin: 0.1rem 0; }
.toc li:not(:has(> details)) { display: flex; align-items: baseline; }
.toc-sec > summary { display: flex; align-items: baseline; cursor: pointer; list-style: none; }
.toc-sec > summary::-webkit-details-marker { display: none; }
.toc-sec > summary::before { color: var(--muted); align-self: center; }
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
.doc-group-head { margin: 0 0 1rem; scroll-margin-top: 1rem; }
.doc-section > h3 { font: 700 1.2rem/1.25 var(--serif); margin: 0 0 0.6rem; }
.doc-section > h3 small { font: 400 0.8rem var(--sans); color: var(--muted); }
main h2 .num { color: inherit; }
/* wide: the heading of the section being read stays at the top of the window, and a jump lands below it */
@media (min-width: 61em) {
  main .doc-section > h2, main .doc-section > h3 { position: sticky; top: var(--conn-h, 0px); z-index: 4; background: var(--bg); border-bottom: 1px solid var(--rule); padding: 0.45rem 0; }
  main [id] { scroll-margin-top: calc(var(--conn-h, 0px) + 3.4rem); }
  main .doc-section[id] { scroll-margin-top: var(--conn-h, 0px); }
}
@media (max-width: 40em) {
  h1 { font-size: 1.6rem; }
  main h2 { font-size: 1.1rem; }
  .doc-section > h3 { font-size: 1rem; }
}
.doc-items { display: grid; gap: 0.6rem; }
.doc-item { background: var(--surface); border: 1px solid var(--rule); border-radius: 4px; padding: 0.6rem 0.8rem; scroll-margin-top: 1rem; }
/* the left edge says one thing: rated Look */
.doc-item[data-attention="high"] { border-left: 3px solid var(--accent); }
.doc-item:target { box-shadow: 0 0 0 2px var(--accent); }
.doc-head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.5rem; }
.doc-head h4 { margin-right: auto; }
/* tags at the right edge of the head, after the review controls */
.doc-head > .doc-tag, .doc-head > .doc-kind, .doc-head > .chg-host > .chg-tag { order: 10; }
/* one chip style; colour only where it means something (warn: a problem to look at) */
.doc-tag { display: inline-flex; align-items: center; gap: 0.3rem; font: 500 0.75rem/1.3 var(--sans); padding: 0.05rem 0.45rem; border-radius: 999px; border: 1px solid var(--rule); color: var(--muted); white-space: nowrap; }
.doc-tag-warn { border-color: var(--warn); color: var(--warn); background: var(--warn-tint); }
.doc-tag-accent { border-color: var(--accent); color: var(--accent); background: var(--accent-tint); }
.doc-kind { display: inline-flex; align-items: center; gap: 0.25rem; font: 0.8rem/1.3 var(--sans); color: var(--muted); white-space: nowrap; }
.doc-kind + .doc-kind { margin-left: -0.2rem; }
.doc-dot { display: inline-block; width: 0.5rem; height: 0.5rem; border-radius: 50%; background: var(--muted); }
.doc-dot-high { background: var(--danger); } .doc-dot-medium { background: var(--warn); } .doc-dot-low { background: var(--rule); border: 1px solid var(--muted); }
.rv-icon { flex: none; vertical-align: -0.15em; }
/* prose in a card keeps a readable measure on a wide screen */
.doc-item p, .doc-item .doc-fields dd, .doc-item .doc-why-line { max-width: 75ch; }
.doc-where { font: 0.8rem var(--mono); color: var(--muted); }
.doc-fields { display: grid; grid-template-columns: max-content 1fr; gap: 0.15rem 0.8rem; margin: 0.4rem 0 0; font-size: 0.92rem; }
.doc-fields dt { color: var(--muted); }
.doc-fields dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.doc-fields ul { margin: 0; padding-left: 1.1rem; }
.doc-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); gap: 0 1.5rem; margin: 0.4rem 0 0; font-size: 0.92rem; }
.doc-col { min-width: 0; overflow-wrap: anywhere; }
.doc-col h5 { font: 600 0.72rem/1.4 var(--sans); letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); margin: 0.5rem 0 0.15rem; }
.doc-col ul { margin: 0; padding-left: 1.1rem; }
.doc-col p { margin: 0; }
.doc-headed { margin: 0.4rem 0 0; font-size: 0.92rem; }
.doc-ruled { gap: 0; }
.doc-ruled > .doc-item { border: 0; border-radius: 0; background: none; box-shadow: none; padding: 0.5rem 0; }
.doc-ruled > .doc-item + .doc-item { border-top: 1px solid var(--rule); }
.doc-ruled > .doc-item[data-attention="high"] { border-left: 3px solid var(--accent); padding-left: 0.6rem; }
.top .summary { display: flex; flex-wrap: wrap; gap: 0.3rem 0.5rem; align-items: flex-start; }
.top .summary-text { flex: 1 1 20rem; min-width: 0; }
.top .summary .ia-acts { order: 5; }
.summary-tags { order: 10; margin-left: auto; }
.doc-peek-text { font-weight: 600; }
.doc-peek-line { color: var(--muted); font-size: 0.9rem; }
@media (max-width: 560px) { .doc-fields { grid-template-columns: 1fr; } .doc-fields dd { margin-bottom: 0.3rem; } }
.doc-code summary, .doc-fold > summary, .doc-section-fold > summary { cursor: pointer; color: var(--accent); font-size: 0.9rem; margin-top: 0.4rem; }
/* every fold opens with the same chevron, which turns */
.doc-code > summary, .doc-fold > summary, .doc-section-fold > summary, .doc-cases > summary, .doc-body > summary.doc-brief, .doc-level-fold > summary, .doc-marker > summary, .legend-key > summary, .toc-sec > summary { list-style: none; }
.doc-code > summary::-webkit-details-marker, .doc-fold > summary::-webkit-details-marker, .doc-section-fold > summary::-webkit-details-marker, .doc-cases > summary::-webkit-details-marker, .doc-marker > summary::-webkit-details-marker, .legend-key > summary::-webkit-details-marker { display: none; }
.doc-code > summary::before, .doc-fold > summary::before, .doc-section-fold > summary::before, .doc-cases > summary::before, .doc-body > summary.doc-brief::before, .doc-level-fold > summary::before, .doc-marker > summary::before, .legend-key > summary::before, .toc-sec > summary::before {
  content: ""; display: inline-block; flex: none; width: 0.85em; height: 0.85em; margin-right: 0.3em; vertical-align: -0.08em; background: currentColor; -webkit-mask: var(--chev) center / contain no-repeat; mask: var(--chev) center / contain no-repeat; transition: transform 0.15s; }
.doc-code[open] > summary::before, .doc-fold[open] > summary::before, .doc-section-fold[open] > summary::before, .doc-cases[open] > summary::before, .doc-body[open] > summary.doc-brief::before, .doc-level-fold[open] > summary::before, .doc-marker[open] > summary::before, .legend-key[open] > summary::before, .toc-sec[open] > summary::before { transform: rotate(90deg); }
@media (prefers-reduced-motion: reduce) { summary::before { transition: none !important; } }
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
svg .edge-label { font: 12px var(--sans); fill: currentColor; }
svg .label-bg { fill: var(--surface); stroke: var(--rule); stroke-width: 0.8; }
svg .frame rect { fill: var(--bg); stroke: var(--muted); stroke-width: 1.2; }
svg .frame text { font: 600 11px var(--sans); letter-spacing: 0.05em; text-transform: uppercase; fill: var(--muted); }
.view-ctl { display: flex; border: 1px solid var(--rule); border-radius: 6px; overflow: hidden; margin-bottom: 0.8rem; font-size: 0.8rem; }
.view-ctl[hidden] { display: none; }
.view-hint { margin: -0.4rem 0 0.8rem; font-size: 0.78rem; line-height: 1.35; color: var(--muted); }
.view-hint[hidden] { display: none; }
.toc-index { margin: 0 0 0.6rem; font-size: 0.8rem; }
.toc-index a { color: var(--muted); text-decoration: none; padding: 0.15rem 0.5rem 0.15rem 0; }
.toc-index a:hover { color: var(--accent); text-decoration: underline; }
.view-none { margin: 0 0 0.8rem; padding: 0.4rem 0.5rem; font-size: 0.8rem; color: var(--muted); border: 1px dashed var(--rule); border-radius: 6px; }
.view-ctl button { flex: 1; background: var(--surface); color: var(--fg); border: 0; border-right: 1px solid var(--rule); padding: 0.4rem 0.3rem; font: inherit; cursor: pointer; }
.view-ctl button:last-child { border-right: 0; }
.view-ctl button[aria-checked="true"] { background: var(--accent); color: var(--bg); font-weight: 700; }
html[data-view="default"] .doc-item[data-attention="low"]:not(.doc-lv):not(.rv-open):not(:target) > :not(.doc-head),
html[data-view="high"] .doc-item[data-attention]:not([data-attention="high"]):not(.doc-lv):not(.rv-open):not(:target) > :not(.doc-head) { display: none; }
.doc-show { display: none; font: inherit; font-size: 0.8rem; color: var(--accent); background: none; border: 0; padding: 0; cursor: pointer; }
html[data-view="default"] .doc-item[data-attention="low"]:not(.rv-open):not(:target) .doc-show,
html[data-view="high"] .doc-item[data-attention]:not([data-attention="high"]):not(.rv-open):not(:target) .doc-show { display: inline; }
html[data-view="default"] .doc-item[data-attention="low"]:not(.rv-open):not(:target) .doc-head,
html[data-view="high"] .doc-item[data-attention]:not([data-attention="high"]):not(.rv-open):not(:target) .doc-head { cursor: pointer; }
.doc-level-mark { display: inline-block; font: 700 0.68rem/1 var(--sans); letter-spacing: 0.06em; text-transform: uppercase; background: var(--accent); color: var(--bg); padding: 0.22rem 0.4rem; border-radius: 2px; }
.doc-cases > summary { cursor: pointer; color: var(--accent); font-size: 0.88rem; margin-top: 0.4rem; }
.doc-cases[open] > summary { margin-bottom: 0.4rem; }
.doc-case-state { color: var(--muted); }
.doc-case-state[hidden] { display: none; }
.doc-block { scroll-margin-top: 1rem; }
.doc-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.7rem; margin: 0 0 0.5rem; }
.doc-title-row h1 { margin: 0; }
.doc-status, .doc-left { display: inline-flex; align-items: center; gap: 0.3rem; font: 600 0.8rem/1.3 var(--sans); padding: 0.2rem 0.6rem; border-radius: 999px; border: 1px solid var(--accent); color: var(--accent); white-space: nowrap; }
.doc-status-draft { border-color: var(--rule); color: var(--muted); }
.doc-left:empty { display: none; }
.doc-left[data-done] { border-color: var(--rule); color: var(--muted); }
.doc-tools { margin-left: auto; display: inline-flex; gap: 0.3rem; }
.doc-tools:empty { display: none; }
.kicker { display: flex; align-items: center; gap: 0.35rem; }
h1 code { font-size: 0.85em; }
.doc-line { color: var(--muted); font-size: 0.9rem; margin: 0.6rem 0 0; }
.num { color: var(--muted); font-variant-numeric: tabular-nums; margin-right: 0.1rem; }
.toc-group { margin: 0.7rem 0 0; padding-left: 0.5rem; color: var(--muted); font-size: 0.75rem; letter-spacing: 0.06em; text-transform: uppercase; }
.doc-caption { color: var(--muted); font-size: 0.9rem; margin-top: 0.4rem; max-width: 68ch; }
.doc-facts { display: grid; grid-template-columns: 8rem 1fr; gap: 0.5rem 1rem; max-width: 70ch; margin: 0.6rem 0; }
.doc-facts dt { font-weight: 600; color: var(--muted); }
.doc-facts dd { margin: 0; }
.doc-facts dd > p:first-child { margin-top: 0; }
@media (max-width: 560px) { .doc-facts { grid-template-columns: 1fr; gap: 0.1rem; } .doc-facts dd { margin-bottom: 0.6rem; } }
.doc-callout { margin: 1rem 0 0.4rem; padding: 0.6rem 0.9rem; background: var(--accent-tint); border: 1px solid var(--accent); }
.doc-callout-title { margin: 0 0 0.3rem; font-weight: 700; }
.doc-list-count { font-weight: 400; color: var(--muted); }
.doc-callout > ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 28rem), 1fr)); gap: 0.45rem 1.5rem; }
.doc-callout li { margin: 0; }
.doc-callout .doc-why { display: block; color: var(--muted); font-size: 0.88rem; margin-left: 0.1rem; }
.doc-callout ul.doc-sublines { display: block; list-style: none; margin: 0.15rem 0 0 0.9rem; padding: 0; }
.doc-list h3 { margin: 1.5rem 0 0.4rem; font-size: 1.1rem; }
.doc-list li { margin: 0.3rem 0; }
.doc-list > ul { max-width: 100ch; }
.doc-list .doc-why { color: var(--muted); font-size: 0.9rem; }
.doc-steps { padding-left: 0; list-style: none; counter-reset: step; max-width: 70ch; }
.doc-steps > li { counter-increment: step; border-left: 2px solid var(--accent); padding: 0.1rem 0 0.1rem 1rem; margin: 0.8rem 0 0.8rem 0.9rem; position: relative; }
.doc-steps > li::before { content: counter(step); position: absolute; left: -0.9rem; top: 0; background: var(--bg); color: var(--accent); font-weight: 700; width: 1.6rem; text-align: center; }
.doc-steps h4 { margin: 0; }
.doc-step-line a { margin-right: 0.6rem; }
.gk-case, .gk-rule { border-left: 2px solid var(--rule); padding: 0.1rem 0 0.1rem 0.8rem; margin: 0.6rem 0; }
.gk-rule { border-left-color: var(--accent); }
.gk-rule .gk-case { margin-left: 0; }
.gk h5 { font-size: 0.95rem; margin: 0 0 0.3rem; }
.gk h6 { font-size: 0.85rem; margin: 0.4rem 0 0.2rem; color: var(--muted); }
.gk-tags code { color: var(--muted); }
ol.gk-steps { list-style: none; padding-left: 0; margin: 0.2rem 0; }
ol.gk-steps li { margin: 0.1rem 0; }
.gk-kw { font-weight: 600; margin-right: 0.15rem; }
table.gk-table { border-collapse: collapse; margin: 0.4rem 0 0.4rem 1rem; font-size: 0.9rem; display: block; overflow-x: auto; max-width: 100%; }
table.gk-table th, table.gk-table td { border: 1px solid var(--rule); padding: 0.2rem 0.6rem; text-align: left; vertical-align: top; }
table.gk-table th { background: var(--accent-tint); }
table.gk-table caption { text-align: left; font-size: 0.8rem; color: var(--muted); padding-bottom: 0.2rem; }
@media (max-width: 560px) { table.gk-table { margin-left: 0; } }
.gk-error { color: var(--muted); font-style: italic; }
.doc-tag-strong { border-color: var(--fg); color: var(--fg); }
.doc-why-line { margin: 0.3rem 0; padding-left: 0.6rem; border-left: 3px solid var(--accent); font-size: 0.93rem; }
.doc-why-line p { margin: 0.2rem 0; }
.doc-body { margin-top: 0.3rem; }
.doc-body > summary.doc-brief { list-style: none; display: block; padding: 0.1rem 0; cursor: pointer; }
.doc-body > summary.doc-brief::-webkit-details-marker { display: none; }
.doc-body > summary.doc-brief::before { color: var(--accent); }
.doc-brief-text { font-weight: 600; }
.doc-brief-counts { display: block; margin-left: 1.1rem; color: var(--muted); font-size: 0.85rem; font-weight: 400; }
.doc-to-check { display: inline-block; margin-left: 1.1rem; font-size: 0.85rem; font-weight: 700; text-decoration: underline; }
.doc-body-inner { margin-top: 0.4rem; }
.doc-flags { margin: 0.4rem 0 0; padding-left: 1.1rem; list-style: none; }
.doc-flags li { margin: 0.3rem 0; }
/* an open body marks the lines in its lists; a copy not yet filled has none */
.doc-body[open]:not([data-fill-from]) + .doc-flags, .doc-body[open][data-filled] + .doc-flags { display: none; }
.doc-line-check > .doc-level-mark { margin: 0 0.3rem 0 0; }
.doc-line-check .doc-line-text { font-weight: 700; }
.doc-line-list { color: var(--muted); }
.doc-line-why { display: block; padding-left: 0.6rem; border-left: 3px solid var(--accent); font-size: 0.9rem; }
/* a routine line: the muted colour, which still meets AA, never opacity */
.doc-line-routine { color: var(--muted); position: relative; }
.doc-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.doc-empty { color: var(--muted); font-style: italic; }
.doc-block-heading { margin: 1rem 0 0.5rem; }
.doc-block-label { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin: 0.9rem 0 0.3rem; }
.doc-marker { display: block; margin: 0.4rem 0; font-size: 0.85rem; }
.doc-marker > summary { display: inline-flex; align-items: center; cursor: pointer; color: var(--accent); }
.doc-marker-body { margin-top: 0.4rem; font-size: 1rem; }
.doc-level-fold { margin: 0.5rem 0; }
/* a fold's summary is a disclosure row, not a heading: a triangle that turns, over the items it hides or shows */
.doc-level-fold > summary { display: flex; align-items: center; gap: 0.3rem; list-style: none; cursor: pointer; padding: 0.35rem 0; font-size: 0.85rem; color: var(--muted); }
.doc-level-fold > summary::-webkit-details-marker { display: none; }
.doc-level-fold > summary::before { margin-right: 0; }
.doc-level-fold[open] > summary { color: var(--fg); }
.doc-level-fold > .doc-items { margin-top: 0.5rem; }
.doc-level-groups > .doc-items + .doc-level-fold { margin-top: 0.6rem; }
.doc-level-quiet { display: contents; }
.doc-level-quiet > summary { display: none; }
html[data-view="high"] .doc-level-quiet { display: block; }
html[data-view="high"] .doc-level-quiet > summary { display: block; }
svg .shape-build { stroke-width: 2.5; fill: var(--accent-tint); }
svg .shape-modify { stroke-width: 2; fill: var(--accent-tint); }
svg .shape-inner { fill: none; stroke: currentColor; stroke-width: 1; }
svg .shape-reuse { stroke-width: 1; }
svg .shape-external { stroke-dasharray: 6 4; }
svg .shape-head { fill: var(--accent-tint); }
svg .box { cursor: pointer; }
svg .box:hover .shape, svg .box:focus .shape { stroke: var(--accent); }
svg .box-key { font: 600 13px var(--mono); fill: var(--accent); }
svg .box-kind { font: 11px var(--sans); fill: var(--muted); }
svg .step-no { font: 11px var(--mono); fill: var(--muted); }
svg .lifeline { stroke: var(--muted); stroke-dasharray: 4 4; }
svg.flow .edge-label { paint-order: stroke; stroke: var(--surface); stroke-width: 5px; stroke-linejoin: round; }
/* not in focus: faded, and drawn as a thin dotted outline with no fill, so it doesn't read as low attention (faded only) */
svg .dim { opacity: 0.4; }
svg .dim .shape, svg.legend-dim .shape { fill: none; stroke-width: 1; stroke-dasharray: 2 3; }
svg .skip-mark { fill: none; stroke: var(--muted); stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
svg .skip-mark path { fill: none; }
.legend-skip { fill: none; stroke: var(--muted); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
svg .lvl-high .shape { stroke-width: 3.5; }
svg .high-flag circle { fill: var(--fg); }
svg .high-flag text, .legend-flag text { font: 700 12px var(--sans); fill: var(--bg); }
.legend-flag circle { fill: var(--fg); }
.legend-note circle { fill: var(--accent); }
.legend-dim { opacity: 0.4; }
.legend-frame rect { fill: var(--bg); stroke: var(--muted); stroke-width: 1.2; }
svg .badge { cursor: pointer; }
svg .badge:focus-visible circle { stroke: var(--fg); stroke-width: 2.5; }
svg .badge circle { fill: var(--accent); stroke: var(--surface); stroke-width: 1.5; }
svg .badge text { font: 700 11px var(--sans); fill: var(--surface); }
/* the key is a fold: the first diagram's open, the rest closed (and every one closed below 700px, by the browser bundle) */
.legend-key { margin: 0 0 0.4rem; }
.legend-key > summary { display: flex; align-items: center; cursor: pointer; color: var(--muted); font-size: 0.85rem; padding: 0.15rem 0; }
.legend-key[open] > summary { margin-bottom: 0.2rem; }
@media (max-width: 700px) { .legend-key > summary { min-height: 44px; } }
/* the list that names items says where each stands */
.doc-state { display: inline-flex; vertical-align: -0.15em; margin-right: 0.3rem; color: var(--muted); }
.doc-state:empty { display: none; }
.doc-empty { color: var(--muted); margin: 0.4rem 0; }
.doc-state[data-state="open"] { color: var(--accent); }
li[data-state-row][data-state="decided"] > :not(.doc-state), li[data-state-row][data-state="fixed"] > :not(.doc-state), li[data-state-row][data-state="moot"] > :not(.doc-state), li[data-state-row][data-state="skip"] > :not(.doc-state) { opacity: 0.7; }
[data-rv-done="decided"] { opacity: 0.75; }
`;

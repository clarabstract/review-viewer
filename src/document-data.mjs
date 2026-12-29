// A review page's document as data: what documentOf (review-doc.mjs) makes of
// the ReviewDoc an adapter hands over, and everything the page is drawn from.
// It is JSON: the page carries it once, in a <script>, the GraphQL API serves
// it (Query.document), and the browser puts the page's copy in the Apollo
// cache. Its hash is the version of the review. Nothing here reads the markup.
//
//   { title, pageTitle, titleCode, kicker, kindIcon, status, purpose, lines, summary,
//     summaryTarget, summaryLive: { targets: [target], one, many },
//     counts, countsLink, hasLevels, collapse,
//     links: { [name]: element id },      what {references} and `code` link to
//     topBlocks: [block],
//     sections: [{ dom, at, accepts, title, num, group, groupHead, headed, count, text, fold, blocks }],
//     items: { [element id]: item } }
//
// An item is written once, in `items`, by the element id of its own entry. An
// `items` block lists what it shows: an element id for an item's own entry, or
// { ref: <element id>, compact, shown } for the item shown again. A block's
// own element, when it has one, is `own` ({ dom, at }). Code is highlighted
// already, as tokens (`lines`, an item's `codeLines`: highlight.mjs, or its
// `codeParts`: doc-comments.mjs), and a
// map is laid out (`drawn`: diagramData in review-doc.mjs).

import { noteAsks } from './select-review.mjs';

const DOCUMENT_ID = 'review-document';
const open = () => `<script type="application/json" id="${DOCUMENT_ID}">`; // a function, so the browser bundle leaves it out

// The document as it goes in the page; `json` makes JSON safe inside a <script>.
export const documentTag = (document, json) => `${open()}${json(document)}</script>`;

// The document a page carries, or null when it has none.
export function documentIn(html) {
  const tag = open();
  const at = html.indexOf(tag);
  if (at < 0) return null;
  const from = at + tag.length;
  return JSON.parse(html.slice(from, html.indexOf('</script>', from)));
}
// The same, from the page open in a browser.
export function pageDocument(page = document) {
  // eslint-disable-next-line no-restricted-properties -- the server's JSON, outside what React draws
  const el = page.getElementById(DOCUMENT_ID);
  return el ? JSON.parse(el.textContent) : null;
}

// The element id an entry of an `items` block names, and whether it is the item's own entry.
export const entryDom = (entry) => (typeof entry === 'string' ? entry : entry.ref);
export const isOwn = (entry) => typeof entry === 'string';

// What {name} or `name` in prose links to: { dom, label }, or null.
export function linkOf(document, name) {
  if (!Object.hasOwn(document.links, name)) return null;
  const dom = document.links[name];
  return { dom, label: document.items[dom].title };
}

// how many cases there are, in rules too
export const countCases = (items) => (items ?? []).reduce((n, it) => n + (it.kind === 'rule' ? countCases(it.items) : 1), 0);
// how many cases an item has: cases.count, else those in its body
export const casesCount = (c) => c.count ?? (c.body && !c.body.error ? countCases(c.body.items) : 0);

// ---- What the review's selection needs (select-review.mjs) ----

const rowTargets = (rows) => (rows ?? []).flatMap((r) => [...(r.target != null ? [r.target] : []), ...rowTargets(r.lines)]);

// Every list block whose rows name items, in page order, with the targets they name (documentOf keeps them on the block).
export function listBlocks(document) {
  const out = [];
  const walk = (blocks) => {
    for (const block of blocks ?? []) {
      if (block.block === 'items') for (const e of block.items) if (isOwn(e)) walk(document.items[e].blocks);
      const targets = block.block === 'list' ? rowTargets(block.rows) : [];
      if (targets.length) out.push({ block, targets });
    }
  };
  walk(document.topBlocks);
  for (const s of document.sections) walk(s.blocks);
  return out;
}

// cards: the items that hold others (holds: every address inside, at any
// depth, shown again ones too), and those with no address, as "#<element id>"
function cardsOf({ items }) {
  const inside = (dom, seen) => (items[dom].blocks ?? []).filter((b) => b.block === 'items').flatMap((b) => b.items.flatMap((e) => {
    const held = entryDom(e);
    if (seen.has(held)) return [];
    const { target } = items[held];
    return [...(target ? [target] : []), ...inside(held, new Set([...seen, held]))];
  }));
  const cards = new Map();
  for (const { dom, target: own } of Object.values(items)) {
    const holds = inside(dom, new Set([dom]));
    const target = own ?? `#${dom}`;
    if (own && !holds.length) continue;
    cards.set(target, { target, holds: [...new Set([...(cards.get(target)?.holds ?? []), ...holds])] });
  }
  return [...cards.values()];
}

// What can be decided on the page, in the shape of the GraphQL Review (and of selectReview's first argument).
export function partsOf(document) {
  const parts = { notes: [], items: [], findings: [], walkthrough: [], cards: cardsOf(document), lists: listBlocks(document).map(({ block }) => ({ key: block.listKey, targets: block.targets })), summaryLive: document.summaryLive ? { targets: document.summaryLive.targets } : null };
  for (const { target, accepts, level = null, cases, listId = null } of Object.values(document.items)) {
    if (!target) continue;
    const key = target.slice(target.indexOf(':') + 1);
    if (target.startsWith('note:')) parts.notes.push({ note: key, level: level ?? 'normal', asks: noteAsks(accepts) });
    else if (target.startsWith('finding:')) parts.findings.push({ finding: key, level: level ?? 'normal', listId });
    else parts.items.push({ on: key, level, casesCount: cases && accepts.includes('cases') ? casesCount(cases) : null });
  }
  if (document.summaryTarget != null) parts.walkthrough.push({ at: document.summaryTarget });
  for (const s of document.sections) {
    if (s.at != null) parts.walkthrough.push({ at: s.at });
    for (const b of s.blocks) if (b.own?.at != null) parts.walkthrough.push({ at: b.own.at });
  }
  return parts;
}

// An adapter's targets with what only the document says of them: each item's
// level and cases, each finding's list, the page's cards and lists, and the
// level it draws each address at (`drawn`), where it gives one.
export function withDocument(targets, document) {
  const { items: ofItems, findings: ofFindings, cards, lists, summaryLive } = partsOf(document);
  const by = (list, key) => new Map(list.map((x) => [x[key], x]));
  const items = by(ofItems, 'on');
  const findings = by(ofFindings, 'finding');
  return {
    ...targets,
    items: targets.items.map((i) => ({ ...i, level: items.get(i.on)?.level ?? null, casesCount: items.get(i.on)?.casesCount ?? null })),
    findings: (targets.findings ?? []).map((f) => ({ ...f, listId: findings.get(f.finding)?.listId ?? null })),
    cards,
    lists,
    summaryLive,
    drawn: Object.fromEntries(Object.values(document.items).filter((i) => i.target && i.level != null).map((i) => [i.target, i.level])),
  };
}

// ---- The contents ----

// The sidebar's contents: each section with the items it lists, or null for a page without sections.
export function navOf(document) {
  if (!document.sections.length) return null;
  return {
    view: document.hasLevels ? 'ctl' : 'none',
    sections: document.sections.map((s) => ({
      dom: s.dom,
      title: s.title,
      count: s.count ?? null,
      num: s.num ?? null,
      group: s.group ?? null,
      items: s.blocks.filter((b) => b.block === 'items').flatMap((b) => b.items.filter(isOwn)).map((dom) => ({ dom, title: document.items[dom].title, code: Boolean(document.items[dom].code) })),
    })),
  };
}

// What has each element id on the page, for a preview of it: { item }, { block }, { section } or { heading }.
export function placesOf(document) {
  const places = new Map();
  const blocks = (list) => {
    for (const block of list ?? []) if (block.own && !places.has(block.own.dom)) places.set(block.own.dom, { block });
  };
  blocks(document.topBlocks);
  for (const section of document.sections) {
    if (section.groupHead) places.set(section.groupHead.dom, { heading: section.groupHead.title });
    places.set(section.dom, { section });
    blocks(section.blocks);
  }
  for (const item of Object.values(document.items)) {
    places.set(item.dom, { item });
    blocks(item.blocks);
  }
  return places;
}

// What each element id on the page is in: { section (its element id), items:
// [element id], outermost first }, for its own entry.
export function holdersOf(document) {
  const holders = new Map();
  const blocks = (list, section, items) => {
    for (const block of list ?? []) {
      if (block.own && !holders.has(block.own.dom)) holders.set(block.own.dom, { section, items });
      if (block.block !== 'items') continue;
      for (const dom of block.items.filter(isOwn)) {
        holders.set(dom, { section, items });
        blocks(document.items[dom].blocks, section, [...items, dom]);
      }
    }
  };
  blocks(document.topBlocks, null, []);
  for (const s of document.sections) {
    holders.set(s.dom, { section: s.dom, items: [] });
    blocks(s.blocks, s.dom, []);
  }
  return holders;
}

// Where each item is shown again: its element id -> the element ids of the
// sections its copies are in, in page order, each once (the section its own
// entry is in left out).
export function copiesOf(document) {
  const copies = new Map();
  const holders = holdersOf(document);
  const blocks = (list, section) => {
    for (const block of list ?? []) {
      if (block.block !== 'items') continue;
      for (const entry of block.items) {
        if (isOwn(entry)) blocks(document.items[entry].blocks, section);
        else {
          const dom = entryDom(entry);
          if (holders.get(dom)?.section === section) continue;
          const list = copies.get(dom) ?? [];
          if (!list.includes(section)) list.push(section);
          copies.set(dom, list);
        }
      }
    }
  };
  for (const s of document.sections) blocks(s.blocks, s.dom);
  return copies;
}

// What a section is called where another part of the page points to it: "section 4", or its group and title
export const sectionName = (s) => (s.num != null ? `section ${s.num}` : s.group != null && s.group !== s.title ? `${s.group}: ${s.title}` : s.title);

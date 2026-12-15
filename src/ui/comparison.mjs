// A comparison (doc-diff.mjs; the README's "A comparison") as the parts of
// the page look themselves up in it:
//   rows   element id -> its row: what changed in an item, a section or a block
//   has    the sections with something changed in them
//   maps   a diagram of the document -> the map drawn in its place (mapDiagram's), with what was taken out of it
//   only   whether only what changed shows
//   items  the element ids of the items that changed, and which of them changed in their cases

import { isOwn } from '../document-data.mjs';

const diagramIn = (blocks, items) => {
  for (const b of blocks ?? []) {
    if (b.block === 'diagram') return b.drawn;
    if (b.block !== 'items') continue;
    for (const dom of b.items.filter(isOwn)) {
      const found = diagramIn(items[dom].blocks, items);
      if (found) return found;
    }
  }
  return null;
};

// `value`: documentValue's (src/doc/context.mjs)
export function comparisonView(cmp, { document, places, holders }, only = false) {
  if (!cmp) return null;
  const rows = new Map();
  const has = new Set();
  const holds = (dom) => { const s = holders.get(dom)?.section; if (s) has.add(s); };
  const put = (row) => {
    if (!row.dom || row.change === 'removed' || rows.has(row.dom)) return;
    rows.set(row.dom, row);
    holds(row.dom);
  };
  for (const row of [...(cmp.items ?? []), ...(cmp.sections ?? []), ...(cmp.blocks ?? [])]) put(row);
  const maps = new Map();
  for (const [dom, map] of Object.entries(cmp.maps ?? {})) {
    const what = places.get(dom);
    const drawn = what && diagramIn(what.block ? [what.block] : (what.item ?? what.section)?.blocks, document.items);
    if (!drawn) continue;
    maps.set(drawn, map);
    holds(dom);
  }
  const items = (cmp.items ?? []).filter((r) => document.items[r.dom]);
  return { rows, has, maps, only, items: items.map((r) => r.dom), inCases: items.filter((r) => r.change === 'changed' && r.cases?.length).map((r) => r.dom) };
}

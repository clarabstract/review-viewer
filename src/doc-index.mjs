// What a ReviewDoc page says of itself as data: who it is for the list of
// reviews, and what selectReview (select-review.mjs) needs to say where its
// items stand. renderDoc puts it in the page as JSON, so the server has it
// whichever adapter drew the page (an adapter hands over only HTML), and a
// static copy has it with no server. Nothing here comes from the markup.
//
//   { kicker, status: { text, draft } | null,
//     notes: [{ note, level }], items: [{ on, level, casesCount }],
//     findings: [{ finding, level, listId }], walkthrough: [{ at }],
//     cards: [{ target, holds: [target] }],
//     lists: [{ key, targets: [target] }],
//     summaryLive: { targets: [target] } | null }
//
// casesCount: how many cases wait for a tick, null on an item that takes
// none. cards: the items that hold others (holds: every address inside, at
// any depth, shown again ones too), and those with no address of their own,
// as "#<element id>". lists: the lists whose rows name items.
// summaryLive: the notes its line counts (its words are on the line itself).

const INDEX_ID = 'review-doc-index';
const open = () => `<script type="application/json" id="${INDEX_ID}">`; // a function, so the browser bundle leaves it out

const blocksIn = (doc) => [...(doc.topBlocks ?? []), ...(doc.sections ?? []).flatMap((s) => s.blocks ?? [])];
const rowTargets = (rows) => (rows ?? []).flatMap((r) => [...(r.target != null ? [r.target] : []), ...rowTargets(r.lines)]);

// The list blocks whose rows name items, each with a key: Map(block -> { key, targets }).
export function listsOf(doc) {
  const out = new Map();
  const walk = (blocks) => {
    for (const b of blocks ?? []) {
      if (b.block === 'items') for (const item of b.items ?? []) walk(item.blocks);
      const targets = b.block === 'list' ? rowTargets(b.rows) : [];
      if (targets.length && !out.has(b)) out.set(b, { key: `list-${out.size + 1}`, targets });
    }
  };
  walk(blocksIn(doc));
  return out;
}

// `entries`: the document's items, each { item, dom, target } (docView's).
function cardsOf(entries) {
  const byId = new Map();
  for (const e of entries) if (!byId.has(e.item.id)) byId.set(e.item.id, e);
  const byItem = new Map(entries.map((e) => [e.item, e]));
  const inside = (e, seen) => (e.item.blocks ?? []).filter((b) => b.block === 'items').flatMap((b) => (b.items ?? []).flatMap((i) => {
    const held = i.ref != null ? byId.get(i.ref) : byItem.get(i);
    if (!held || seen.has(held)) return [];
    return [...(held.target ? [held.target] : []), ...inside(held, new Set([...seen, held]))];
  }));
  const cards = new Map();
  for (const e of entries) {
    const holds = inside(e, new Set([e]));
    const target = e.target ?? `#${e.dom}`;
    if (e.target && !holds.length) continue;
    cards.set(target, { target, holds: [...new Set([...(cards.get(target)?.holds ?? []), ...holds])] });
  }
  return [...cards.values()];
}

// `targets`: docTargets(doc). `entries`: docView(doc).entries.
export function docIndex(doc, targets, entries) {
  return {
    kicker: doc.kicker ?? null,
    status: doc.status ? { text: doc.status.text, draft: Boolean(doc.status.draft) } : null,
    notes: targets.notes.map(({ note, level }) => ({ note, level })),
    items: targets.items.map(({ on, level, casesCount }) => ({ on, level, casesCount })),
    findings: targets.findings.map(({ finding, level, listId }) => ({ finding, level, listId })),
    walkthrough: targets.walkthrough.map(({ at }) => ({ at })),
    cards: cardsOf(entries),
    lists: [...listsOf(doc).values()],
    summaryLive: doc.summaryLive ? { targets: doc.summaryLive.targets.map((k) => `note:${k}`) } : null,
  };
}

// The index as it goes in the page; `json` makes JSON safe inside a <script>.
export const indexTag = (index, json) => `${open()}${json(index)}</script>`;

// The index a page carries, or null when it has none (an adapter that draws its own HTML).
export function indexIn(html) {
  const tag = open();
  const at = html.indexOf(tag);
  if (at < 0) return null;
  const from = at + tag.length;
  return JSON.parse(html.slice(from, html.indexOf('</script>', from)));
}
// The same, from the page open in a browser.
export function pageIndex(doc = document) {
  const el = doc.getElementById(INDEX_ID);
  return el ? JSON.parse(el.textContent) : null;
}

// An adapter's targets with what only the document says of them: each item's
// level and cases, each finding's list, and the page's cards and lists. An
// adapter that draws its own HTML may put these on its targets itself.
export function withIndex(targets, index) {
  const by = (list, key) => new Map((list ?? []).map((x) => [x[key], x]));
  const items = by(index?.items, 'on');
  const findings = by(index?.findings, 'finding');
  return {
    ...targets,
    items: targets.items.map((i) => ({ ...i, level: items.get(i.on)?.level ?? i.level ?? null, casesCount: items.get(i.on)?.casesCount ?? i.casesCount ?? null })),
    findings: (targets.findings ?? []).map((f) => ({ ...f, listId: findings.get(f.finding)?.listId ?? f.listId ?? null })),
    cards: index?.cards ?? targets.cards ?? [],
    lists: index?.lists ?? targets.lists ?? [],
    summaryLive: index?.summaryLive ?? targets.summaryLive ?? null,
  };
}

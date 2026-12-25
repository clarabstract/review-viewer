// The ways the index page can list its cards. Each gives groups,
// [{ key, title?, whole?, cards }]: `title` heads the group; `whole` is the
// card the group's cards are part of, drawn above them.

const text = (a, b) => a.localeCompare(b);
const byName = (a, b) => text(a.title, b.title) || text(a.name, b.name);
// the times are written so that they sort as text; the latest first
const latest = (key) => (a, b) => text(b[key] ?? '', a[key] ?? '') || byName(a, b);

function toReview(cards) {
  const waits = cards.filter((c) => c.left > 0).sort(latest('waitingSince'));
  const rest = cards.filter((c) => !(c.left > 0)).sort(latest('updated'));
  return [
    { key: 'waits', title: 'Needs your review', cards: waits },
    { key: 'rest', title: 'Nothing left to decide', cards: rest },
  ].filter((g) => g.cards.length);
}

function byType(cards) {
  const kinds = new Map();
  for (const c of cards) kinds.set(c.kind ?? '', [...(kinds.get(c.kind ?? '') ?? []), c]);
  return [...kinds]
    .sort(([a], [b]) => (a === '') - (b === '') || text(a, b))
    .map(([kind, list]) => ({ key: `kind-${kind}`, title: kind || 'Can\u2019t be read', cards: list.sort(byName) }));
}

// a part of several solutions is listed under each
function bySolution(cards) {
  const wholes = new Map(cards.filter((c) => c.whole).map((c) => [c.name, c]));
  const names = [...new Set([...wholes.keys(), ...cards.flatMap((c) => c.partOf)])].sort(text);
  const groups = names.map((name) => ({ key: `in-${name}`, title: name, whole: wholes.get(name) ?? null, cards: cards.filter((c) => !c.whole && c.partOf.includes(name)).sort(byName) }));
  const loose = cards.filter((c) => !c.whole && !c.partOf.length).sort(byName);
  return loose.length ? [...groups, { key: 'loose', title: 'In no solution', cards: loose }] : groups;
}

export const VIEWS = [
  { key: 'review', label: 'Latest to need review', list: toReview },
  { key: 'modified', label: 'Latest modified', list: (cards) => [{ key: 'all', cards: [...cards].sort(latest('updated')) }] },
  { key: 'type', label: 'By type', list: byType },
  { key: 'solution', label: 'By solution', list: bySolution },
];
export const viewOf = (key) => VIEWS.find((v) => v.key === key) ?? VIEWS[0];

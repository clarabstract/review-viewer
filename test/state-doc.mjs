// A ReviewDoc for a review state as a test writes it, so the page under test
// draws everything the state names: the notes and items in one section, the
// findings in a list of their own that can be approved, and each part of the
// walkthrough as the summary or a section.
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-');
const accepts = { unresolved: ['answer', 'comment'] };

export const noteItem = (n, over = {}) => ({
  id: `note:${n.note}`, kind: n.kind, title: n.name ?? n.note, dom: n.dom ?? `note-${slug(n.note)}`, ...(n.level ? { level: n.level } : {}),
  target: { note: n.note }, accepts: accepts[n.kind] ?? ['verdict', 'comment'], ...over,
});
export const partItem = (x, over = {}) => ({
  id: x.on, kind: x.type ?? 'part', title: x.on, dom: x.dom ?? slug(x.on), ...(x.level ? { level: x.level } : {}), target: { on: x.on },
  ...(x.casesCount ? { accepts: ['cases', 'comment'], cases: { count: x.casesCount, text: 'Its cases.', unreviewed: true } } : { accepts: ['comment'] }), ...over,
});
const findingItem = (f) => ({ id: `finding:${f.finding}`, kind: 'finding', title: f.finding, dom: f.dom ?? `finding-${slug(f.finding)}`, target: { finding: f.finding }, accepts: ['verdict', 'comment'] });

// `sections`: more of them, after these
export function docOf({ notes = [], items = [], findings = [], walkthrough = [] }, { sections = [], ...over } = {}) {
  const summary = walkthrough.find((w) => w.at === 'summary');
  const list = [...notes.map((n) => noteItem(n)), ...items.map((x) => partItem(x))];
  return {
    title: 'The plan',
    ...(summary ? { summary: 'Summary.', summaryTarget: 'summary' } : {}),
    sections: [
      ...(list.length ? [{ key: 'all', title: 'Everything', blocks: [{ block: 'items', items: list }] }] : []),
      ...walkthrough.filter((w) => w !== summary).map((w) => ({
        key: w.at, title: w.name ?? w.at, target: w.at, accepts: w.accepts ?? ['comment'],
        blocks: w.at === 'findings' ? [{ block: 'items', items: findings.map(findingItem) }] : [{ block: 'prose', text: 'A part of the walkthrough.' }],
      })),
      ...sections,
    ],
    ...over,
  };
}

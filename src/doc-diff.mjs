// The "what changed" view for a page drawn from a ReviewDoc: compares two
// documents item by item, so any adapter made with docAdapter() gets the view
// without a differ of its own. Items are matched by kind and id; sections by
// key. The result is plain JSON for the what-changed view (src/ui/Changes.jsx):
//   { items: [{ key, dom, section, title, code, change, fields }],
//     gone: [{ key, section, title, code, was }]     items no longer there, and what they were
//     sections: [{ key, dom, title, change, fields }] section text or diagrams
//     counts: { added, changed, removed } }
// `fields` are { label, words } (see diff-text.mjs wordDiff) or
// { label, note } for a change that has no words to show (a diagram).
// An adapter's own comparison may also have fields with nested `sub` entries,
// `blocks` rows, `maps` and a `notice`: see the README.

import { wordDiff } from './diff-text.mjs';
import { SourceError, filesOf, resolveSides } from './diff-sources.mjs';
import { itemsOf, sectionDom, slug } from './review-doc.mjs';

const norm = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const keyOf = (item) => `${item.kind ?? 'item'}:${item.id}`;

// A value as text: a link's words and its address, a check line's text and its reason.
const valueText = (v) => {
  if (v === null || typeof v !== 'object') return String(v ?? '');
  if (typeof v.href === 'string') return v.text && v.text !== v.href ? `${v.text} (${v.href})` : v.href;
  return [v.text, v.why].filter(Boolean).join(': ');
};
// `compare`: what a comparison reads of a field or of the code in place of what is shown (README, "A comparison").
const fieldText = (f) => f.compare ?? (Array.isArray(f.value) ? f.value.map(valueText).join('\n') : valueText(f.value));
const codeText = (item) => item.codeCompare ?? item.codeText;
const tagText = (item) => (item.tags ?? []).map((t) => t.text).join(', ');

// What changed in one item, as a list of fields (empty: unchanged).
function itemFields(a, b) {
  const out = [];
  const text = (label, x, y) => {
    if (norm(x) !== norm(y)) out.push({ label, words: wordDiff(String(x ?? ''), String(y ?? '')) });
  };
  text('Title', a.title, b.title);
  text('Text', a.body, b.body);
  text('Tags', tagText(a), tagText(b));
  const labels = [...new Set([...(a.fields ?? []), ...(b.fields ?? [])].map((f) => f.label))];
  for (const label of labels) {
    const x = (a.fields ?? []).find((f) => f.label === label);
    const y = (b.fields ?? []).find((f) => f.label === label);
    text(label, x ? fieldText(x) : '', y ? fieldText(y) : '');
  }
  text(a.codeLabel ?? b.codeLabel ?? 'Declaration', codeText(a), codeText(b));
  return out;
}

// What a removed item was, for a preview of it: its kind, tags, text and fields.
const whatWas = ({ kind, tags, body, fields }) => ({
  kindSlug: slug(kind ?? 'item'),
  ...(tags?.length ? { tags } : {}),
  ...(body ? { body } : {}),
  ...(fields?.length ? { fields } : {}),
});

const diagramsOf = (s) => (s.blocks ?? []).filter((b) => b.block === 'diagram').map((b) => JSON.stringify(b.diagram));
const sectionText = (s) => [s.text ?? '', ...(s.blocks ?? []).filter((b) => b.block === 'prose' || b.block === 'code').map((b) => b.text ?? '')].join('\n\n');

export function compareDocs(oldDoc, newDoc) {
  const oldItems = new Map(itemsOf(oldDoc).map((e) => [keyOf(e.item), e]));
  const newItems = itemsOf(newDoc);
  const items = [];
  for (const { item, dom, section } of newItems) {
    const key = keyOf(item);
    const was = oldItems.get(key);
    const row = { key, id: item.id, dom, section: section.key, title: item.title, code: Boolean(item.code) };
    if (!was) items.push({ ...row, change: 'added', fields: [] });
    else {
      const fields = itemFields(was.item, item);
      if (fields.length) items.push({ ...row, change: 'changed', fields });
    }
  }
  const newKeys = new Set(newItems.map((e) => keyOf(e.item)));
  const gone = [...oldItems.entries()]
    .filter(([key]) => !newKeys.has(key))
    .map(([key, { item, section }]) => ({ key, id: item.id, section: section.key, title: item.title, code: Boolean(item.code), was: whatWas(item) }));

  const oldSections = new Map((oldDoc.sections ?? []).map((s) => [s.key, s]));
  const sections = [];
  for (const s of newDoc.sections ?? []) {
    const was = oldSections.get(s.key);
    const row = { key: s.key, dom: sectionDom(s), title: s.title };
    if (!was) {
      sections.push({ ...row, change: 'added', fields: [] });
      continue;
    }
    const fields = [];
    if (norm(sectionText(was)) !== norm(sectionText(s))) fields.push({ label: 'Text', words: wordDiff(sectionText(was), sectionText(s)) });
    if (diagramsOf(was).join() !== diagramsOf(s).join()) fields.push({ label: 'Diagram', note: 'The diagram is drawn differently: something in it was added, removed or renamed.' });
    if (fields.length) sections.push({ ...row, change: 'changed', fields });
  }
  const counts = {
    added: items.filter((i) => i.change === 'added').length,
    changed: items.filter((i) => i.change === 'changed').length,
    removed: gone.length,
  };
  return { items, gone, sections, counts };
}

// The comparison for `sourceId` (see diff-sources.mjs): both sides are loaded
// with the adapter's own `load` and turned into documents with its `doc`.
// An old side that has none of the files yet (the thing under review is new
// since then) is an empty document, so everything shows as added, with a
// notice saying so; an old side that can't be read for another reason shows
// everything as added too, with the reason. A new side that can't be loaded
// is a SourceError, so the page says so instead of failing.
const EMPTY_DOC = { sections: [] };
export async function compareDocSources(base, dir, sourceId, reader) {
  const sides = await resolveSides(dir, sourceId, base.files, reader);
  const work = base.words?.work || 'document';
  let notice = null;
  const docOf = (side, { old = false } = {}) => {
    try {
      return base.doc(base.load(dir, side.reader).model);
    } catch (e) {
      if (!base.isLoadError?.(e)) throw e;
      if (!old) throw new SourceError(`Couldn't read ${side.label}: ${e.message}`);
      let none = false;
      try {
        none = filesOf(side.reader, base.files).length === 0;
      } catch {}
      notice = none
        ? `New ${work}: everything is new.`
        : `${side.label} couldn't be read (${e.message}), so everything shows as new.`;
      return EMPTY_DOC;
    }
  };
  const cmp = compareDocs(docOf(sides.old, { old: true }), docOf(sides.new));
  if (base.classify && !notice) attachVerdicts(cmp, () => base.classify(sides.old.reader, sides.new.reader, dir));
  cmp.source = { id: sides.id, label: sides.label, oldLabel: sides.oldLabel, newLabel: sides.newLabel };
  const notices = [sides.notice, notice].filter(Boolean);
  if (notices.length) cmp.notice = notices.join(' ');
  return cmp;
}

// Breaking-change verdicts from the skill's own checker (the adapter's
// classify(oldReader, newReader, dir) -> [{ ref, verdict: major | check |
// minor, why }]): each goes on the item row or gone row whose id is its ref,
// as row.breaking { verdict, why } (the worst verdict, every reason); the
// rest are cmp.verdictsElsewhere. cmp.effect is the worst of them all, or
// none; a checker that fails is cmp.verdictsError, never a failed comparison.
const RANK = { major: 0, check: 1, minor: 2 };
export function attachVerdicts(cmp, classify) {
  let list;
  try {
    list = classify() ?? [];
  } catch (e) {
    cmp.verdictsError = String(e?.message ?? e);
    return cmp;
  }
  const rows = new Map();
  for (const r of [...cmp.items, ...cmp.gone]) if (r.id != null && !rows.has(String(r.id))) rows.set(String(r.id), r);
  const elsewhere = [];
  for (const v of list) {
    if (!(v.verdict in RANK)) continue;
    const row = rows.get(String(v.ref));
    if (!row) {
      elsewhere.push({ ref: v.ref, verdict: v.verdict, why: v.why });
      continue;
    }
    const was = row.breaking;
    row.breaking = !was ? { verdict: v.verdict, why: v.why } : { verdict: RANK[v.verdict] < RANK[was.verdict] ? v.verdict : was.verdict, why: was.why + '; ' + v.why };
  }
  cmp.verdictsElsewhere = elsewhere;
  const worst = list.filter((v) => v.verdict in RANK).sort((a, b) => RANK[a.verdict] - RANK[b.verdict])[0];
  cmp.effect = worst ? worst.verdict : 'none';
  return cmp;
}

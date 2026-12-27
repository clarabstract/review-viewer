// What a reviewer's answer or question points at, and how it is written down.
// An address is one of { note }, { on } and { at }; the feeding skill's
// adapter says what exists at each (its targets(model)), and this finds the
// one an entry names.
//
// targets is { notes, items, walkthrough, findings?, resolve }:
//   notes        [{ note, name, dom, accepts, keeps?, what, info?, wording? }]
//   items        [{ on, name, dom, accepts, what, label?, reviewed? }]
//   walkthrough  [{ at, name, dom | sel, accepts, what, info? }]
//   findings     [{ finding, name, dom, accepts, what, info? }]: a reviewer's
//                findings (spec-reviewer), each agreed or dismissed
//   resolve(ref) the canonical `on` for a reference as a reviewer or agent
//                may write it: { on } or { error }
// accepts lists the fields an answer on it can hold, in the order they are
// named in messages; `what` names it in those messages ("a requirement").
// `info` is added to its QUESTION line; `wording` is what a proposal on it
// was made against, and `reviewed` what a "cases: reviewed" tick covers.

// The fields an address is written with; an entry names exactly one.
export const ADDRESS_FIELDS = ['note', 'on', 'at', 'finding'];

// Finds what an entry points at. Returns { kind: 'note' | 'item' |
// 'walkthrough' | 'finding', target } or { error }. An entry names exactly
// one of note, on, at and finding.
export function findTarget(targets, entry) {
  const named = ADDRESS_FIELDS.filter((f) => entry[f] !== undefined && entry[f] !== null);
  if (named.length !== 1) return { error: 'name exactly one of note, on, at and finding' };
  const [field] = named;
  const value = entry[field];
  if (typeof value !== 'string' || !value.trim()) return { error: `${field} must be text` };
  if (field === 'note') {
    const t = targets.notes.find((n) => n.note === value);
    return t ? { kind: 'note', target: t } : { error: `there is no note "${value}"` };
  }
  if (field === 'finding') {
    const t = (targets.findings ?? []).find((f) => f.finding === value);
    return t ? { kind: 'finding', target: t } : { error: `there is no finding "${value}"` };
  }
  if (field === 'at') {
    const t = targets.walkthrough.find((w) => w.at === value);
    return t ? { kind: 'walkthrough', target: t } : { error: `there is no part of the walkthrough at "${value}"` };
  }
  const r = targets.resolve ? targets.resolve(value) : { on: value };
  if (r.error) return { error: r.error };
  const t = targets.items.find((x) => x.on === r.on);
  return t ? { kind: 'item', target: t } : { error: `${value} is not on the page` };
}

// The address an entry is stored under, for matching entries to each other.
export const targetId = (e) => (e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`);

// The address of what findTarget found, written canonically.
export const addressOf = (found) => (found.kind === 'note' ? { note: found.target.note } : found.kind === 'finding' ? { finding: found.target.finding } : found.kind === 'item' ? { on: found.target.on } : { at: found.target.at });

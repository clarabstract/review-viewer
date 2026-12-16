// What is on record about a finding, and whether it still holds. A finding's
// id is kept from one review run to the next, while what it says, and whether
// it was fixed, may not be. So each record says what it was made of, and one
// that doesn't match what is there now, or doesn't say, doesn't count:
//
//   verdict-of  on a finding: the sum of its wording when it was agreed or
//               dismissed (with what came back to the reviewer by then, when
//               agreed). On an approved list: { <id>: that sum } of every
//               finding in it, so one that came or changed since isn't covered
//   outcome-of  the wording, the review run and the reviewer's comment the
//               outcome was written for: a finding that a later run lists
//               again isn't fixed, and a later comment isn't answered
//   factors-of  the wording the reviewer corrected the rating of
//   of          in the skill's provenance entry: the wording it decided on
//
// All are written here (stamp) except `of`, which the thread recording a
// decision copies from the `findings` command. markOutdated says which don't
// hold, for select-review.mjs, as the answer's derived field `outdated`.

import { contentHash } from './review-files.mjs';
import { isObject } from './util.mjs';

const idOf = (f) => `finding:${f.finding}`;
// the sum of what a finding says: its id, kind and text
export const findingSum = (f) => contentHash(f.wording ?? [f.finding]);
const outcomeSum = (f, entry) => contentHash([findingSum(f), f.run ?? null, entry.comment ?? null]);
const finishes = (status) => status === 'fixed' || status === 'moot';
// What agreeing with it agrees with: its wording, and what an outcome or a specialist has put to the reviewer since.
function agreementSum(f, answer, rating) {
  const back = answer?.outcome && !finishes(answer.status) ? answer.outcome : null;
  const s = rating?.specialistState;
  const asks = s && (s.state === 'needs-approval' || s.state === 'cant-decide') ? [s.state, s.decision ?? null, s.why ?? null] : null;
  return contentHash([findingSum(f), back, asks]);
}

const entriesOf = (list) => new Map((list ?? []).filter((e) => isObject(e) && (e.finding != null || e.at != null)).map((e) => [e.finding != null ? idOf(e) : `at:${e.at}`, e]));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// The answers as they are to be stored: `after`, with the sums of what
// changed since `before`. `fresh`: the target of a verdict given just now, the same or not.
// `items`: the ratings by target (attentionView).
export function stamp(targets, before, after, { fresh = null, items = {} } = {}) {
  const old = entriesOf(before);
  const now = entriesOf(after);
  const findings = targets?.findings ?? [];
  const byId = new Map(findings.map((f) => [idOf(f), f]));
  const agreed = (f) => agreementSum(f, now.get(idOf(f)), items[idOf(f)]);
  return after.map((e) => {
    if (!isObject(e) || (e.finding == null && e.at == null)) return e;
    const id = e.finding != null ? idOf(e) : `at:${e.at}`;
    const was = old.get(id) ?? {};
    const f = byId.get(id);
    const listed = findings.filter((x) => x.listId === id);
    if (!f && !listed.length) return e;
    const out = { ...e };
    const set = (key, changed, sum) => {
      delete out[key];
      const v = changed ? sum() : was[key];
      if (v != null) out[key] = v;
    };
    if (e.verdict) {
      set('verdict-of', fresh === id || e.verdict !== was.verdict, () => (f ? (e.verdict === 'accept' ? agreed(f) : findingSum(f)) : Object.fromEntries(listed.map((x) => [x.finding, agreed(x)]))));
    } else delete out['verdict-of'];
    if (f && e.outcome) set('outcome-of', e.outcome !== was.outcome || e.status !== was.status || e.resolved !== was.resolved, () => outcomeSum(f, e));
    if (f && e.factors) set('factors-of', !same(e.factors, was.factors), () => findingSum(f));
    else delete out['factors-of'];
    return out;
  });
}

// Which of an entry's records don't hold: for a finding, of 'verdict',
// 'outcome' and 'factors'; for an approved list, the ids of the findings it doesn't cover. [] when all do.
function outdatedOf(targets, entry, answers, items) {
  if (entry.finding != null) {
    const f = (targets.findings ?? []).find((x) => x.finding === entry.finding);
    if (!f) return [];
    return [
      entry.verdict && entry['verdict-of'] !== (entry.verdict === 'accept' ? agreementSum(f, entry, items[idOf(f)]) : findingSum(f)) && 'verdict',
      entry.outcome && entry['outcome-of'] !== outcomeSum(f, entry) && 'outcome',
      entry.factors && entry['factors-of'] !== findingSum(f) && 'factors',
    ].filter(Boolean);
  }
  if (entry.at == null || entry.verdict !== 'accept') return [];
  const covers = isObject(entry['verdict-of']) ? entry['verdict-of'] : {};
  return (targets.findings ?? []).filter((f) => f.listId === `at:${entry.at}` && covers[f.finding] !== agreementSum(f, answers.get(idOf(f)), items[idOf(f)])).map((f) => f.finding);
}

// The answers with `outdated` on each one on a finding or a list: what of it doesn't hold, [] when all does.
export function markOutdated(targets, list, items = {}) {
  const answers = entriesOf(list);
  return (list ?? []).map((e) => {
    if (!isObject(e)) return e;
    const { outdated: _sent, ...entry } = e;
    const outdated = outdatedOf(targets, entry, answers, items);
    return entry.finding != null || entry.at != null ? { ...entry, outdated } : entry;
  });
}

// What attentionView needs to judge a finding's rating and the decision on
// record for it: { sum(id), staleFactors(id), alone(name) }. `alone`: the specialists that decide alone (reviewer.mjs).
export function findingJudge(targets, answers, alone) {
  const byId = new Map((targets.findings ?? []).map((f) => [idOf(f), f]));
  const now = entriesOf(answers);
  return {
    sum: (id) => (byId.has(id) ? findingSum(byId.get(id)) : null),
    staleFactors: (id) => Boolean(now.get(id)?.factors) && byId.has(id) && now.get(id)['factors-of'] !== findingSum(byId.get(id)),
    alone: (name) => alone.has(String(name).trim().toLowerCase()),
  };
}

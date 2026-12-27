// What is on record about a finding, and whether it still holds. A finding's
// id is kept from one review run to the next, while what it says, and whether
// it was fixed, may not be. So each record says what it was made of, and one
// that doesn't match what is there now, or doesn't say, doesn't count:
//
//   verdict-of  on a finding: the sum of its wording when it was agreed or
//               dismissed (with what came back to the reviewer by then, when
//               agreed). On an approved list: { <id>: that sum } of every
//               finding in it, so one that came or changed since isn't
//               covered, nor one that waits for a specialist
//   verdict-at  on an approved list: when it was approved (what verdict-of
//               covers was listed then)
//   outcome-of  the wording and the review run the outcome was written for: a
//               finding that a later run lists again isn't fixed
//   comment-of  the reviewer's comment that the outcome answers: one the
//               thread didn't name, or a later one, has no answer yet
//   back-of     the outcome that handed it back to the reviewer, kept while
//               later ones only answer a comment
//   factors-of  the wording the reviewer corrected the rating of
//   verdict-of  on an accepted note (a choice): the sum of its wording then. A note
//               reworded since is the reviewer's again if it is still rated Look or
//               Maybe (select-review.mjs); an accept from before this was kept holds
//   of          in the skill's provenance entry, and on a decision the reviewer
//               typed or confirmed on the page: the wording it decided on
//
// All are written here (stamp) except `of`, which the thread recording a
// decision copies from the `findings` command, and the server puts on the reviewer's own. markOutdated says which don't
// hold, for select-review.mjs, as the answer's derived field `outdated`. A
// record from before sums were kept can't be told from one that changed, so
// it doesn't count either, and `outdated` says so ('unrecorded:verdict').

import { ANSWERED, contentHash } from './review-files.mjs';
import { isObject, specialistKey } from './util.mjs';

const idOf = (f) => `finding:${f.finding}`;
const sumOf = (texts) => contentHash(texts.map((s) => String(s ?? '').replace(/\s+/g, ' ').trim()));
// the sum of what a finding says: everything the reviewer is shown of it (its
// `wording`, review-doc.mjs), however its lines are broken
export const findingSum = (f) => sumOf(f.wording ?? [f.finding]);
// the sum records made before v0.28.0 have: of its id, kind and text only
export const oldFindingSum = (f) => sumOf(f.oldWording ?? f.wording ?? [f.finding]);
const outcomeSum = (f) => contentHash([findingSum(f), f.run ?? null]);
// An outcome is of the wording and the review run it was written for. One
// written before v0.28.0 has the old sum, which is as good: a later run is
// another run, so the same run is the same findings file, the same fix included.
// A dismissal made before v0.28.0 has the old sum too, and holds on the same
// id, kind and text: what it dismissed is the problem the text states, and
// keeping it dismissed does nothing without the reviewer.
const dismissalHolds = (entry, f) => entry['verdict-of'] === findingSum(f) || entry['verdict-of'] === oldFindingSum(f);
const outcomeHolds = (entry, f) => entry['outcome-of'] === outcomeSum(f) || entry['outcome-of'] === contentHash([oldFindingSum(f), f.run ?? null]);
// the sum of the reviewer's comment on an entry, which the thread that answers it gives back
export const commentSum = (entry) => contentHash(entry.comment ?? null);
// the sum of what a note says, or null when its page doesn't say what that is
const noteSum = (n) => (n?.wording ? sumOf(n.wording) : null);
// whether the reviewer's accept of a note is still of what the note says now
export const acceptHolds = (entry, n) => entry?.verdict === 'accept' && (entry['verdict-of'] == null || entry['verdict-of'] === noteSum(n));
const noteOf = (targets, entry) => (targets?.notes ?? []).find((n) => n.note === entry.note);
const finishes = (status) => ['fixed', 'moot', 'logged'].includes(status);
// the sum of what an outcome handed back to the reviewer, or null
const handedBack = (a) => (a?.outcome && !finishes(a.status) && a.status !== ANSWERED ? a['back-of'] ?? contentHash(a.outcome) : null);
// What agreeing with it agrees with: its wording, and what an outcome or a specialist has put to the reviewer since.
function agreementSum(f, answer, rating) {
  const s = rating?.specialistState;
  const asks = s && (s.state === 'needs-approval' || s.state === 'cant-decide') ? [s.state, s.decision ?? null, s.why ?? null] : null;
  return contentHash([findingSum(f), handedBack(answer), asks]);
}

// waits for a specialist, so it isn't the reviewer's to agree to
const withSpecialist = (rating) => rating?.specialistState?.state === 'waiting';

// What a verdict on findings must have been given on, besides the page as it
// was drawn (Review.version): it changes when an outcome or a specialist's
// decision that came back to the reviewer does. '' for a page without findings.
export function comeBack(targets, list, items = {}) {
  const answers = entriesOf(list);
  const findings = targets?.findings ?? [];
  return findings.length ? contentHash(findings.map((f) => [f.finding, agreementSum(f, answers.get(idOf(f)), items?.[idOf(f)]), withSpecialist(items?.[idOf(f)])])) : '';
}

const entriesOf = (list) => new Map((list ?? []).filter((e) => isObject(e) && (e.finding != null || e.at != null)).map((e) => [e.finding != null ? idOf(e) : `at:${e.at}`, e]));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// The answers as they are to be stored: `after`, with the sums of what
// changed since `before`. `fresh`: the target of a verdict given just now, the
// same or not; `corrected`: that of a correction of a rating.
// `items`: the ratings by target (attentionView). `reply`: the outcome only
// answers a comment, so what was handed back stays what it was. `answers`: the
// commentSum of the comment a new outcome was written for, null for none; a
// comment with another sum still has no answer. Left out, it's the one there.
export function stamp(targets, before, after, { fresh = null, corrected = null, items = {}, reply = false, answers, now: time = new Date() } = {}) {
  const old = entriesOf(before);
  const now = entriesOf(after);
  const findings = targets?.findings ?? [];
  const byId = new Map(findings.map((f) => [idOf(f), f]));
  const agreed = (f) => agreementSum(f, now.get(idOf(f)), items?.[idOf(f)]);
  return after.map((e) => {
    if (isObject(e) && e.note != null) {
      const { 'verdict-of': _was, ...rest } = e;
      if (e.verdict !== 'accept') return rest;
      const had = (before ?? []).find((x) => isObject(x) && x.note === e.note);
      const n = noteOf(targets, e);
      const sum = n && (fresh === `note:${e.note}` || had?.verdict !== 'accept') ? noteSum(n) : had?.['verdict-of'];
      return sum == null ? rest : { ...rest, 'verdict-of': sum };
    }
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
      const given = fresh === id || e.verdict !== was.verdict;
      set('verdict-of', given, () => (f ? (e.verdict === 'accept' ? agreed(f) : findingSum(f)) : Object.fromEntries(listed.filter((x) => !withSpecialist(items?.[idOf(x)])).map((x) => [x.finding, agreed(x)]))));
      if (!f) set('verdict-at', given, () => time.toISOString());
    } else {
      delete out['verdict-of'];
      delete out['verdict-at'];
    }
    if (f && e.outcome) {
      const written = e.outcome !== was.outcome || e.status !== was.status || e.resolved !== was.resolved;
      set('outcome-of', written, () => outcomeSum(f));
      set('comment-of', written && (answers === undefined || answers === commentSum(e)), () => commentSum(e));
      set('back-of', written, () => handedBack(reply ? was : { outcome: e.outcome, status: e.status }));
    }
    if (f && e.factors) set('factors-of', corrected === id || !same(e.factors, was.factors), () => findingSum(f));
    else delete out['factors-of'];
    return out;
  });
}

// Whether an outcome written for `entry` without a status only answers what the
// reviewer wrote there, and the status it then has: the finding stays as it
// stood, finished, handed back or neither. null when it answers nothing: there
// is no comment left to answer, or it is dismissed, and the comment says why.
export function replyStatus(targets, entry) {
  const f = (targets?.findings ?? []).find((x) => x.finding === entry?.finding);
  if (!f || !entry.comment || entry['comment-of'] === commentSum(entry)) return null;
  if (entry.verdict === 'overrule' && dismissalHolds(entry, f)) return null;
  if (!entry.outcome) return ANSWERED;
  if (finishes(entry.status)) return outcomeHolds(entry, f) ? entry.status : ANSWERED;
  return entry.status === ANSWERED ? ANSWERED : 'not-fixed';
}

// Whether finding `f` was dismissed as it reads now, by the dismissals the
// server kept, and its answer doesn't say so any more: an edit of answers.yaml
// lost it. The dismissal kept (`maybe`: there may have been one), or null.
const lostDismissal = (dismissals, f, answer) => (answer?.verdict === 'overrule' ? null : dismissals.find((d) => isObject(d) && d.finding === f.finding && dismissalHolds(d, f)) ?? null);

// Which of an entry's records don't hold: for a finding, of 'verdict',
// 'outcome', 'factors' and 'comment' (it has no answer); for an approved
// list, the ids of the findings it doesn't cover. [] when all do. Each that has no sum at all is named once more, as 'unrecorded:<which>'.
function outdatedOf(targets, entry, answers, items, dismissals) {
  if (entry.finding != null) {
    const f = (targets.findings ?? []).find((x) => x.finding === entry.finding);
    if (!f) return [];
    const gone = (key, sum) => (entry[`${key}-of`] === sum ? [] : [key, ...(entry[`${key}-of`] == null ? [`unrecorded:${key}`] : [])]);
    return [
      ...(entry.verdict ? gone('verdict', entry.verdict === 'accept' ? agreementSum(f, entry, items?.[idOf(f)]) : dismissalHolds(entry, f) ? entry['verdict-of'] : findingSum(f)) : []),
      ...(entry.outcome ? gone('outcome', outcomeHolds(entry, f) ? entry['outcome-of'] : outcomeSum(f)) : []),
      ...(entry.factors ? gone('factors', findingSum(f)) : []),
      ...(entry.comment && entry['comment-of'] !== commentSum(entry) ? ['comment'] : []),
    ];
  }
  if (entry.note != null) {
    const sum = noteSum(noteOf(targets, entry));
    return entry.verdict === 'accept' && entry['verdict-of'] != null && sum != null && entry['verdict-of'] !== sum ? ['verdict'] : [];
  }
  if (entry.at == null || entry.verdict !== 'accept') return [];
  const covers = isObject(entry['verdict-of']) ? entry['verdict-of'] : {};
  return [
    ...(targets.findings ?? []).filter((f) => f.listId === `at:${entry.at}` && (covers[f.finding] !== agreementSum(f, answers.get(idOf(f)), items?.[idOf(f)]) || lostDismissal(dismissals, f, answers.get(idOf(f))))).map((f) => f.finding),
    ...(isObject(entry['verdict-of']) ? [] : ['unrecorded:verdict']),
  ];
}

// The answers with `outdated` on each one on a finding, a list or a note: what of it doesn't hold, [] when all does.
// `dismissals`: those the server kept; an approved list doesn't cover a finding whose dismissal was lost.
export function markOutdated(targets, list, items = {}, dismissals = []) {
  const answers = entriesOf(list);
  return (list ?? []).map((e) => {
    if (!isObject(e)) return e;
    const { outdated: _sent, ...entry } = e;
    const outdated = outdatedOf(targets, entry, answers, items, dismissals);
    return entry.finding != null || entry.at != null || entry.note != null ? { ...entry, outdated } : entry;
  });
}

// The dismissals the server keeps beside the answers (review-files.mjs) after
// a save that made `before` into `after`: a dismissal goes only when the save
// takes it back, gives another verdict, records what they decided or approves the list. One that isn't in `before` either was
// lost from the file by something else, so it stays. `kept`, the list as it
// was, when nothing changes.
export function keptDismissals(kept, before, after) {
  const was = entriesOf(before);
  const now = entriesOf(after);
  const dismissed = (e) => e?.verdict === 'overrule';
  const next = new Map(kept.filter((d) => isObject(d) && d.finding != null).map((d) => [d.finding, d]));
  for (const [id, e] of was) if (dismissed(e) && !dismissed(now.get(id))) next.delete(e.finding);
  for (const [id, e] of [...now].sort(([, a], [, b]) => (a.finding != null) - (b.finding != null))) { // the lists first
    if (e.finding == null) {
      // the list approved just now: with it, each finding in it that the page showed as not dismissed
      if (e.verdict === 'accept' && isObject(e['verdict-of']) && e['verdict-at'] !== was.get(id)?.['verdict-at']) for (const f of Object.keys(e['verdict-of'])) next.delete(f);
      continue;
    }
    if (!dismissed(e)) {
      if ((e.verdict && e.verdict !== was.get(id)?.verdict) || (e.decision && !same(e.decision, was.get(id)?.decision))) next.delete(e.finding);
    } else if (e['verdict-of'] != null) next.set(e.finding, { finding: e.finding, 'verdict-of': e['verdict-of'] });
  }
  const out = [...next.values()];
  return same(out, kept) ? kept : out;
}

// The dismissals to go on with when the file of them is damaged (`text`) and
// the server hasn't read it before: each that can still be made out in it,
// and, as `maybe`, every other finding the reviewer has given no verdict on,
// since one of it may be what was lost. Those wait until they are settled on the page.
export function salvagedDismissals(text, targets, answers) {
  const found = [...text.matchAll(/\bfinding["']?:\s*["']?([^\s"',}]+)["']?,?\s*["']?verdict-of["']?:\s*["']?([\w-]{16})(?![\w-])/g)];
  const out = new Map(found.map(([, finding, of]) => [finding, { finding, 'verdict-of': of }]));
  const now = entriesOf(answers);
  for (const f of targets.findings ?? []) if (!out.has(f.finding) && !now.get(idOf(f))?.verdict) out.set(f.finding, { finding: f.finding, 'verdict-of': findingSum(f), maybe: true });
  return [...out.values()];
}

// What attentionView needs to judge a finding's rating and the decision on
// record for it: { sum(id), staleFactors(id): null, 'changed' or 'unrecorded', alone(name), lostDismissal(id) }.
// `alone`: the specialists that decide alone (decidesAlone in reviewer.mjs). `dismissals`: those the server kept.
export function findingJudge(targets, answers, alone, dismissals = []) {
  const byId = new Map((targets.findings ?? []).map((f) => [idOf(f), f]));
  const now = entriesOf(answers);
  return {
    sum: (id) => (byId.has(id) ? findingSum(byId.get(id)) : null),
    staleFactors(id) {
      const a = now.get(id);
      if (!a?.factors || !byId.has(id) || a['factors-of'] === findingSum(byId.get(id))) return null;
      return a['factors-of'] == null ? 'unrecorded' : 'changed';
    },
    alone: (name) => alone.has(specialistKey(name)),
    lostDismissal: (id) => (byId.has(id) ? lostDismissal(dismissals, byId.get(id), now.get(id)) : null),
  };
}

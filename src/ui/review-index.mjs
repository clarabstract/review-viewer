// The review as the controls look things up in it: answers and questions by
// target, which targets the page has and what they are called, and what the
// reviewer has read. Built from the review the Apollo cache holds
// (useReview() in LiveRoot.jsx); nothing here is kept between reviews.
//
// What has been read: a reply counts as new until the reader opens it, kept
// per question id (with the reply's time, so a later reply is new again),
// and the agent's outcome on an answer the same way, under "o:" and the
// target. The server keeps the record for each reviewer (Reviewer.seen), so
// every device of theirs agrees. An outcome on a finding that needed nothing
// from the reviewer (routine, below) is never new.
//
// Target ids: "note:<key>", "finding:<id>", "on:<reference>", "at:<address>".

import { selectReview } from '../select-review.mjs';

export const tid = (e) => (e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`);
export const targetOf = (id) => {
  const i = id.indexOf(':');
  return { [id.slice(0, i)]: id.slice(i + 1) };
};
// an entry as it is sent: empty fields left out
export function entryWith(base, change) {
  const entry = { ...base, ...change };
  for (const k of Object.keys(entry)) {
    const v = entry[k];
    if (v === '' || v == null || (Array.isArray(v) && !v.length)) delete entry[k];
  }
  return entry;
}

const isObject = (v) => Boolean(v) && typeof v === 'object';

// The reply and outcome marks of `qs` and of the outcome on target `id` that are still new.
export function newMarks(index, qs, id) {
  const marks = {};
  for (const q of qs) if (index.isNew(q)) marks[q.id] = q.replied || 'yes';
  if (id && index.outcomeNew(id)) marks[`o:${id}`] = index.answers[id].resolved || 'yes';
  return marks;
}

// Every reply and outcome still new ("Mark all as read").
export function allMarks(index) {
  const marks = newMarks(index, index.review.questions.filter(isObject), null);
  for (const id of Object.keys(index.answers)) Object.assign(marks, newMarks(index, [], id));
  return marks;
}

// `review`: the review as the cache has it, or null. `words`: { agent, work }. `selection`: selectReview of it.
export function indexReview(review, words, selection = review && selectReview(review, review)) {
  if (!review) return null;
  const answers = {}; // target id -> entry
  for (const e of review.answers || []) if (isObject(e)) answers[e.target || tid(e)] = e;
  const byTarget = {}; // target id -> questions
  for (const q of review.questions || []) if (isObject(q)) (byTarget[q.target || tid(q)] = byTarget[q.target || tid(q)] || []).push(q);
  const names = {}; // target id -> { kind, name }, for every target the review has
  const walkAt = {}; // target id of each part of the walkthrough -> true
  for (const it of review.items || []) {
    const dom = it.dom || '';
    const part = dom.indexOf(`${it.type}-`) === 0 ? dom.slice(it.type.length + 1) : it.on;
    // an id made from the reference itself (spaces and dots as dashes) is named by the reference
    const key = it.on.toLowerCase().replace(/[^a-z0-9]+/g, '-') === part ? it.on : part;
    names[`on:${it.on}`] = { kind: it.type, name: key };
  }
  // a choice is called one (spec-component's provisional choices, the planner's choices); other notes are notes
  for (const n of review.notes || []) names[`note:${n.note}`] = { kind: n.kind === 'choice' || n.kind === 'provisional' ? 'choice' : 'note', name: n.name || n.note };
  for (const f of review.findings || []) names[`finding:${f.finding}`] = { kind: 'finding', name: f.name || f.finding };
  const ignored = Object.fromEntries((review.findings || []).filter((f) => f.ignored).map((f) => [`finding:${f.finding}`, f.ignored]));
  for (const w of review.walkthrough || []) {
    walkAt[`at:${w.at}`] = true;
    names[`at:${w.at}`] = { kind: w.block ? (w.block === 'order' ? 'build order' : w.block === 'flow' ? 'flow' : 'map') : w.at === 'summary' ? 'the' : 'section', name: w.at === 'summary' ? 'summary' : w.name };
  }
  const seen = {};
  for (const m of (review.reviewer && review.reviewer.seen) || []) seen[m.id] = m.value;

  const isNew = (q) => Boolean(q && q.status === 'answered' && q.replyTree) && seen[q.id] !== (q.replied || 'yes');
  // An outcome on a finding that went ahead without the reviewer, or that they
  // agreed to, and on which they said nothing, has nothing for them to read:
  // it shows on the card, and isn't news. What they wrote, asked or dismissed
  // there gets an answer, which is; so is the end of one they never agreed to.
  const routine = (id, a) => id.indexOf('finding:') === 0 && !a.comment && a.verdict !== 'overrule' && !(byTarget[id] || []).length
    && selection.get(id).quiet && selection.get(id).because !== 'handed-back';
  const outcomeNew = (id) => {
    const a = answers[id];
    return Boolean(a && a.outcomeTree) && !routine(id, a) && seen[`o:${id}`] !== (a.resolved || 'yes');
  };
  return {
    review,
    words,
    answers,
    seen,
    answer: (id) => answers[id],
    questions: (id) => byTarget[id] || [],
    ignored: (id) => ignored[id] ?? null,
    hasName: (id) => Boolean(names[id]),
    // Whether the review has this target. A part of the walkthrough is acted
    // on in the page itself, never inside a preview (`inPreview`).
    known(target, inPreview) {
      if (!target) return false;
      if (target.indexOf('at:') === 0) return !inPreview && Boolean(walkAt[target]);
      return Boolean(names[target]);
    },
    // How the panel names a target; one gone from the work since, without the path to it.
    label(id) {
      const n = names[id];
      if (n) return `${n.kind} ${n.name}`;
      const key = String(id).replace(/^\w+:/, '').replace(/(?:solution-spec\.(?:components|connections|constraints|no-gos)\.|requirements\.|solution-spec\.)/g, '');
      return `no longer in the ${words.work}: ${key}`;
    },
    isNew,
    outcomeNew,
    // how many outcomes show as new on the page (one on something since gone from it doesn't)
    newOutcomes: () => Object.keys(answers).filter((id) => names[id] && outcomeNew(id)).length,
    findQuestion: (qid) => (review.questions || []).find((q) => isObject(q) && q.id === qid) || null,
  };
}

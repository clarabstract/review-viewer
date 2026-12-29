// What one target's controls show, out of the review as it is now: plain
// values and the answer as the cache has it, so a target nothing happened to
// compares the same after another is saved, and isn't drawn again
// (sameView). `review` is ReviewContext's value.

import { reviewedNow } from '../select-review.mjs';

const isDecision = (target) => /^(note|finding):/.test(target);

export function viewOf(review, target) {
  const { index, selection, ratings, fails } = review;
  const answer = index.answer(target);
  const questions = index.questions(target);
  const { state, level, needsCases, listId, because = null, specialist = null, unanswered = false, specialists = 0 } = selection.get(target);
  const rating = ratings[target];
  const outcomeNew = index.outcomeNew(target);
  return {
    target,
    known: index.known(target),
    // whether there is, or was, something to decide on it: it gets a state icon, and fades once decided
    asks: Boolean(selection.targets[target]) && (isDecision(target) || needsCases),
    name: index.label(target),
    answer,
    state, level, listId, because, specialist, unanswered, specialists,
    ignored: index.ignored(target), // why a decision on record for a finding isn't used
    done: Boolean(selection.targets[target]?.done), // nothing in it is open, so Hide approved leaves it out
    rated: Boolean(rating),
    rating: rating ? rating.level : null,
    holds: rating?.holds ?? null, // why a finding's level doesn't let it go ahead
    ratedBefore: Boolean(rating?.outdated), // rated Skip, and its words changed since
    page: rating ? rating.page : null, // the level the rating gives it on the page, over the document's
    comments: answer && answer.comment ? 1 : 0,
    outcome: Boolean(answer && answer.outcomeTree),
    outcomeNew,
    questions: questions.length,
    waiting: questions.filter((q) => q.status !== 'answered').length,
    fresh: questions.filter(index.isNew).length + (outcomeNew ? 1 : 0),
    fail: fails[target] ?? null,
  };
}

export function sameView(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return Object.keys(a).every((k) => Object.is(a[k], b[k]));
}

// what a requirement's cases say of themselves until they are ticked
export function caseMark(view) {
  const a = view && view.answer;
  if (reviewedNow(a)) return null;
  return a && a.casesChanged ? ' · changed since checked' : ' · unchecked';
}

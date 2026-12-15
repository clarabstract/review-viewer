// Where an item stands, from the reviewer's answers: what the progress
// widget counts as left to decide, the state icon on a card, and the rows of
// a list that names items (Look at these first) all read it from here.
//
//   open     something is left for the reviewer to decide
//   decided  decided, or nothing to decide
//   fixed    a finding someone fixed (its outcome's status is fixed): nothing to decide
//   moot     a finding whose outcome's status is moot: nothing to decide
//   skip     a note the rater rated Skip (level 'low') and nobody has decided: it goes ahead as chosen, so nothing is left to decide (she can still decide it)

// A note rated Skip goes ahead on its provisional default without the reviewer.
export const isSkip = (n) => Boolean(n) && n.level === 'low';

// A tick counts only for the cases as they read when it was made; the server says when they have changed since (casesChanged).
export const reviewedNow = (a) => Boolean(a && a.cases === 'reviewed' && !a.casesChanged);

// A finding the agent acted on: an outcome written with --status fixed or
// moot finishes it. An outcome with status not-fixed, or none (written before
// there was one), leaves it to the reviewer; the text is never read for it.
// Dismissed or agreed, it is the reviewer's.
export function finishedFinding(a) {
  if (!a || !a.outcome || a.verdict) return null;
  return a.status === 'fixed' || a.status === 'moot' ? a.status : null;
}

// The state of target `id`. `answers`: target id -> entry. `needsCases`: an
// `on:` item whose cases are to be reviewed (a high requirement with cases);
// `listApproved`: a finding's list was approved.
export function stateOf(id, answers, { needsCases = false, listApproved = false, skip = false } = {}) {
  const a = answers[id] || null;
  const kind = id.slice(0, id.indexOf(':'));
  if (kind === 'note') return a && (a.verdict || a.answer || a.outcome) ? 'decided' : skip ? 'skip' : 'open';
  if (kind === 'finding') {
    const done = finishedFinding(a);
    if (done) return done;
    return (a && a.verdict) || listApproved ? 'decided' : 'open';
  }
  if (kind === 'on') return needsCases && !reviewedNow(a) ? 'open' : 'decided';
  return 'decided';
}

export const STATE_LABEL = { open: 'Open', decided: 'Decided', fixed: 'Fixed', moot: 'Moot', skip: 'Rated Skip' };

// How many things are left to decide in a review's state (the GraphQL
// review: notes, findings, walkthrough, answers), as the progress widget
// counts them: unapproved lists of findings (while any finding is open),
// open notes, and items whose cases are still to be reviewed. `caseTargets`:
// the `on:` ids whose cases are to be reviewed (the page marks them).
export function leftOf(state, caseTargets = []) {
  const answers = {};
  for (const e of state.answers || []) if (e && typeof e === 'object' && e.target) answers[e.target] = e;
  for (const e of state.answers || []) if (e && typeof e === 'object' && !e.target) answers[e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`] = e;
  const settled = (a) => Boolean(a && (a.verdict || a.answer || a.outcome));
  const notes = (state.notes || []).filter((n) => !isSkip(n) && !settled(answers[`note:${n.note}`])).length;
  const openFindings = (state.findings || []).some((f) => stateOf(`finding:${f.finding}`, answers) === 'open');
  const lists = openFindings ? (state.walkthrough || []).filter((w) => (w.accepts || []).indexOf('verdict') >= 0 && w.dom && !settled(answers[`at:${w.at}`])).length : 0;
  const cases = caseTargets.filter((id) => !reviewedNow(answers[id])).length;
  return lists + notes + cases;
}

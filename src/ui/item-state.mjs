// Where an item stands, from the reviewer's answers: what the progress
// widget counts as left to decide, the state icon on a card, and the rows of
// a list that names items (Look at these first) all read it from here.
//
//   open     something is left for the reviewer to decide
//   decided  decided, or nothing to decide
//   fixed    a finding someone fixed (its outcome says so): nothing to decide
//   moot     a finding its outcome says no longer applies: nothing to decide

// A tick counts only for the cases as they read when it was made; the server says when they have changed since (casesChanged).
export const reviewedNow = (a) => Boolean(a && a.cases === 'reviewed' && !a.casesChanged);

// A finding the agent acted on: its outcome finishes it, as "moot" when the
// outcome says so, else as fixed. Dismissed or agreed, it is the reviewer's.
export function finishedFinding(a) {
  if (!a || !a.outcome || a.verdict) return null;
  return /^\s*moot\b/i.test(String(a.outcome)) ? 'moot' : 'fixed';
}

// The state of target `id`. `answers`: target id -> entry. `needsCases`: an
// `on:` item whose cases are to be reviewed (a high requirement with cases);
// `listApproved`: a finding's list was approved.
export function stateOf(id, answers, { needsCases = false, listApproved = false } = {}) {
  const a = answers[id] || null;
  const kind = id.slice(0, id.indexOf(':'));
  if (kind === 'note') return a && (a.verdict || a.answer || a.outcome) ? 'decided' : 'open';
  if (kind === 'finding') {
    const done = finishedFinding(a);
    if (done) return done;
    return (a && a.verdict) || listApproved ? 'decided' : 'open';
  }
  if (kind === 'on') return needsCases && !reviewedNow(a) ? 'open' : 'decided';
  return 'decided';
}

export const STATE_LABEL = { open: 'Open', decided: 'Decided', fixed: 'Fixed', moot: 'Moot' };

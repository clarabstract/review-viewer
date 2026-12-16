// Where everything on a review page stands: the one place that says whether
// an item is open or decided and what is left to decide. The page's header,
// its lists and cards, the progress widget, the phone menu and the shared
// server's list of reviews all read it, so they can't disagree.
//
//   selectReview(document, review) -> selection
//
// `document`: what can be decided, in the shape of the GraphQL Review: notes
// ({ note, level }), items ({ on, level, casesCount }), findings ({ finding,
// level, listId }), walkthrough ({ at, name }) and cards ({ target, holds }: the
// items that hold others, or have no address). `review`: answers, and
// attention's ratings, whose level wins over the document's. In the browser
// and on the server one object is both. Pure: the same input gives the same
// selection.
//
// The selection:
//   targets   { [id]: { state, level, needsCases, listId, done } }, and
//             decidedBy, the specialist's name ('' when not on record), on a finding one decided
//   get(id)   the same, with "nothing to decide" for an id it doesn't know
//   count(ids) -> { open, total }, each target once, leaving out undecided notes
//             and findings rated Skip and ids the page doesn't have
//   rows      what is left to decide, in the order to take it: lists of
//             findings, what is rated Look, then the other notes. Each is
//             { kind: 'list' | 'finding' | 'note' | 'cases', id, ... }
//   left      how many rows
//   first     how many of them are rated Look
//   total     how many there are to decide in all, decided or not
//
// state:
//   open      something is left for the reviewer to decide
//   decided   decided, or nothing to decide
//   fixed     a finding whose outcome's status is fixed: nothing to decide
//   moot      a finding whose outcome's status is moot: nothing to decide
//   skip      a note or a finding rated Skip that nobody has decided: it goes
//             ahead as it is, so it isn't open (she can still decide it)
// done: neither it nor anything it holds is open, so a page that shows only
// what is open leaves it out.

const idOf = (e) => (e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`);
const isObject = (v) => Boolean(v) && typeof v === 'object';

// A tick counts only for the cases as they read when it was made; the server says when they have changed since (casesChanged).
export const reviewedNow = (a) => Boolean(a && a.cases === 'reviewed' && !a.casesChanged);

// A finding someone finished: an outcome whose status is fixed or moot. The
// text is never read for it. Dismissed or agreed, it is the reviewer's.
export function finishedFinding(a) {
  if (!a || !a.outcome || a.verdict) return null;
  return a.status === 'fixed' || a.status === 'moot' ? a.status : null;
}

// Whether a finding goes ahead without the reviewer, and why: 'specialist'
// (one decided it), 'skip' (it is rated Skip), or null: it waits. `rating`:
// its rating as attention has it, null when it has none; `a`: its answer. An
// unrated one waits, and so does one whose specialist's decision needs the
// reviewer's approval, one the reviewer corrected up, and one handed back to
// the reviewer by an outcome (not-fixed). Who works on findings asks the same
// here (the `findings` command).
export function aheadBy(rating, a) {
  if (!rating || (a && a.status === 'not-fixed')) return null;
  const specialist = rating.specialistState && rating.specialistState.state;
  const corrected = isObject(rating.corrections) && Object.keys(rating.corrections).length > 0;
  if (specialist === 'decided' && !corrected) return 'specialist';
  return rating.page === 'low' && specialist !== 'needs-approval' ? 'skip' : null;
}

export const STATE_LABEL = { open: 'Open', decided: 'Decided', fixed: 'Fixed', moot: 'Moot', skip: 'Rated Skip' };

const NOTHING = Object.freeze({ state: 'decided', level: null, needsCases: false, listId: null, done: true });
const RANK = { high: 0, normal: 1, low: 2 };
const rank = (level) => RANK[level] ?? RANK.normal;

// the ratings by target id; the server's state has them by id, GraphQL as a list
export function ratingsById(attention) {
  const items = (attention && attention.items) || [];
  const list = Array.isArray(items) ? items : Object.entries(items).map(([target, r]) => ({ ...r, target }));
  return new Map(list.filter((r) => r && r.page).map((r) => [r.target, r]));
}

// the first of each target a document declares: one declared twice is one
const distinct = (list, idFor) => {
  const seen = new Set();
  return list.filter((e) => !seen.has(idFor(e)) && seen.add(idFor(e)));
};

// A list or a review that is missing or null is empty.
export function selectReview(document, review) {
  const doc = document ?? {};
  const cards = doc.cards ?? [];
  const notes = distinct(doc.notes ?? [], (n) => `note:${n.note}`);
  const items = distinct(doc.items ?? [], (it) => `on:${it.on}`);
  const findings = distinct(doc.findings ?? [], (f) => `finding:${f.finding}`);
  const walkthrough = distinct(doc.walkthrough ?? [], (w) => `at:${w.at}`);
  review = review ?? {};
  const answers = new Map((review.answers || []).filter(isObject).map((a) => [a.target || idOf(a), a]));
  const ratings = ratingsById(review.attention);
  const rated = new Map([...ratings].map(([id, r]) => [id, r.page]));
  const targets = {};
  const add = (id, own, state, more) => {
    targets[id] = { ...NOTHING, state, level: rated.get(id) ?? own ?? null, ...more };
    return targets[id];
  };
  const isOpen = (id) => Boolean(targets[id]) && targets[id].state === 'open';

  const noteRows = [];
  for (const n of notes) {
    const id = `note:${n.note}`;
    const a = answers.get(id);
    const level = rated.get(id) ?? n.level ?? null;
    const decided = Boolean(a && (a.verdict || a.answer || a.outcome));
    if (add(id, level, decided ? 'decided' : level === 'low' ? 'skip' : 'open').state === 'open') noteRows.push({ kind: 'note', id, note: n, level });
  }
  noteRows.sort((a, b) => rank(a.level) - rank(b.level)); // stable: in page order within a level

  const caseRows = [];
  for (const it of items) {
    const id = `on:${it.on}`;
    const a = answers.get(id);
    const level = rated.get(id) ?? it.level ?? null;
    const needsCases = level === 'high' && it.casesCount > 0;
    const t = add(id, level, needsCases && !reviewedNow(a) ? 'open' : 'decided', { needsCases });
    if (t.state === 'open') caseRows.push({ kind: 'cases', id, item: it, again: Boolean(a && a.casesChanged) });
  }

  // a finding is settled by its own verdict, by being finished, by the approval (accept) of the list it is in, or by going ahead without the reviewer
  const lists = new Map(); // list id -> { open, waits }: findings still open, and those that are or were the reviewer's to settle
  const parts = new Set(walkthrough.map((w) => `at:${w.at}`));
  const loose = []; // open findings in no list
  let waitingLoose = 0;
  for (const f of findings) {
    const id = `finding:${f.finding}`;
    const a = answers.get(id);
    const listId = parts.has(f.listId) ? f.listId : null;
    const finished = finishedFinding(a);
    const approved = listId !== null && answers.get(listId)?.verdict === 'accept';
    const settled = Boolean(a && a.verdict) || approved;
    const ahead = finished || settled ? null : aheadBy(ratings.get(id), a);
    const t = add(id, f.level, finished ?? (settled || ahead === 'specialist' ? 'decided' : ahead ?? 'open'), { listId, ...(ahead === 'specialist' ? { decidedBy: ratings.get(id).specialistState.specialist ?? '' } : {}) });
    const waits = !finished && !ahead;
    if (listId === null) {
      if (waits) waitingLoose += 1;
      if (t.state === 'open') loose.push({ kind: 'finding', id, finding: f });
      continue;
    }
    const l = lists.get(listId) ?? { open: 0, waits: 0 };
    lists.set(listId, { open: l.open + (t.state === 'open' ? 1 : 0), waits: l.waits + (waits ? 1 : 0) });
  }
  const listRows = [];
  for (const w of walkthrough) {
    const id = `at:${w.at}`;
    const open = lists.get(id)?.open ?? 0;
    add(id, null, open ? 'open' : 'decided');
    if (open) listRows.push({ kind: 'list', id, list: w, findings: open });
  }

  // what each card holds decides, with its own state, whether it is done
  for (const id of Object.keys(targets)) targets[id].done = targets[id].state !== 'open';
  for (const c of cards) {
    const t = targets[c.target] ?? (targets[c.target] = { ...NOTHING });
    if (t.done && (c.holds ?? []).some(isOpen)) t.done = false;
  }

  const get = (id) => targets[id] ?? NOTHING;
  const high = noteRows.filter((r) => r.level === 'high');
  const rows = [...listRows, ...loose, ...high, ...caseRows, ...noteRows.slice(high.length)];
  const noteIds = notes.map((n) => `note:${n.note}`);
  return {
    targets,
    get,
    count(ids) {
      // each target once; one the page doesn't have is not counted
      const asked = [...new Set(ids)].filter((id) => targets[id]).map(get).filter((t) => t.state !== 'skip');
      return { open: asked.filter((t) => t.state === 'open').length, total: asked.length };
    },
    rows,
    left: rows.length,
    first: high.length + caseRows.length,
    total: noteIds.filter((id) => targets[id].state !== 'skip').length + items.filter((it) => targets[`on:${it.on}`].needsCases).length
      + walkthrough.filter((w) => lists.get(`at:${w.at}`)?.waits > 0).length + waitingLoose,
  };
}

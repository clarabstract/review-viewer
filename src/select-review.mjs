// Where everything on a review page stands: the one place that says whether
// an item is open or decided and what is left to decide. The page's header,
// its lists and cards, the progress widget, the phone menu and the shared
// server's list of reviews all read it, so they can't disagree.
//
//   selectReview(document, review) -> selection
//
// `document`: what can be decided, in the shape of the GraphQL Review: notes
// ({ note, level, asks }: asks false when it takes neither a verdict nor an
// answer, so there is nothing to decide), items ({ on, level, casesCount }), findings ({ finding,
// level, listId }), walkthrough ({ at, name }) and cards ({ target, holds }: the
// items that hold others, or have no address). `review`: answers, and
// attention's ratings, whose level wins over the document's. In the browser
// and on the server one object is both. Pure: the same input gives the same
// selection.
//
// The selection:
//   targets   { [id]: { state, level, needsCases, listId, done } }, and on a finding
//             because (why it stands so, see standing), specialist (who decided
//             it, or who it waits for), quiet (it needed nothing from the
//             reviewer, whatever an outcome says of it) and unanswered (what the
//             reviewer wrote there has no answer yet, in any state); on a list
//             of findings, specialists (how many of them wait for one)
//   get(id)   the same, with "nothing to decide" for an id it doesn't know
//   count(ids) -> { open, total }, each target once, leaving out undecided notes
//             and findings that go ahead (states skip and maybe), findings with a specialist or in need of an answer, and ids the page doesn't have
//   rows      what is left to decide, in the order to take it: lists of
//             findings, what is rated Look, then the other notes (not rated, or left to them
//             by a specialist). Each is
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
//   logged    a finding left as it is and written down (its outcome's status is logged): nothing to
//             decide. Only one rated Skip with low impact that no specialist and no decision is on; any other stands as if it weren't logged
//   specialist  a finding that waits for the specialist it is routed to: not the reviewer's
//             to decide, and not finished either
//   answer    a finding on which the reviewer wrote a comment or a question that has no
//             answer yet: nothing else is done on it until then, and it isn't finished
//             a note accepted before it was reworded is open again (because: 'reworded')
//             unless it is rated Maybe or Skip: such a rewording isn't put to them again
//   skip      a note or a finding rated Skip that nobody has decided: it goes
//             ahead as it is, so it isn't open (the reviewer can still decide it)
//   maybe     the same for one rated Maybe: only what is rated Look, or not rated, waits.
//             A Skip made of other words shows as Maybe (`outdated`), so it doesn't wait
//             either: rating it again is the agent's to do before anything is built on it
// done: neither it nor anything it holds is open, so a page that shows only
// what is open leaves it out.

const idOf = (e) => (e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`);
const isObject = (v) => Boolean(v) && typeof v === 'object';

// A tick counts only for the cases as they read when it was made; the server says when they have changed since (casesChanged).
export const reviewedNow = (a) => Boolean(a && a.cases === 'reviewed' && !a.casesChanged);

// Where a finding stands, and why: { state, because }. `a`: its answer.
// `rating`: its rating as attention has it, null when it has none. `list`: the
// answer on the list it is in. `asked`: the reviewer has an open question on
// it. `broken`: the list couldn't be read whole.
//
// Answers are kept by id, and an id may come back with other words, or after a
// fix that didn't hold: what the server marked as outdated (`outdated`,
// finding-records.mjs) doesn't count, nor what it hasn't looked at (no
// `outdated` at all). When in doubt it waits: a finding goes
// ahead without the reviewer only when it is rated Skip or Maybe, or a specialist that
// decides alone decided it, and they said nothing on it that is still unanswered.
//
//   because: 'dismissed', 'fixed', 'moot', 'logged', 'agreed', 'list' (approved with it),
//   'specialist' (waits for one), 'decided' (a specialist did), 'skip' or 'maybe' (its rating: it goes ahead), for one
//   in state answer 'comment' or 'question', and for an open one 'broken',
//   'handed-back', 'before' (dismissed in an earlier wording), 'unrated',
//   'approval' (of a specialist's decision), 'undecided' (a specialist
//   couldn't, and decided no part of it), 'doubt' (rating.holds), 'level' (rated Look)
// Whether a specialist that handed something back decided its own part of it:
// only the rest is the reviewer's, and that is what is rated, so it goes by its level.
export const decidedPart = (ss) => Boolean(ss) && ss.state === 'cant-decide' && Boolean(String(ss.decision ?? '').trim());
// Whether a rating leaves something to the reviewer whatever its level: a specialist's decision to approve, one it handed back whole, or doubt about the level.
const asksAnyway = (r) => Boolean(r) && (Boolean(r.holds) || r.specialistState?.state === 'needs-approval' || (r.specialistState?.state === 'cant-decide' && !decidedPart(r.specialistState)));
const canLog = (r) => Boolean(r) && r.page === 'low' && !r.holds && !r.specialist && !r.specialistState && !r.decision && (r.corrections?.impact ?? r.factors?.impact?.value) === 'low';
function standing(a, rating, { list, finding, asked, broken }) {
  const stale = (e, what) => !Array.isArray(e.outdated) || e.outdated.includes(what);
  const old = (what) => stale(a, what);
  const at = (state, because) => ({ state, because });
  const finishes = a.status === 'fixed' || a.status === 'moot';
  const ss = rating && rating.specialistState && rating.specialistState.state;
  if (a.verdict === 'overrule' && !old('verdict')) return at('decided', 'dismissed');
  if (a.outcome && finishes && !old('outcome')) return at(a.status, a.status);
  if (broken) return at('open', 'broken');
  if (a.comment && old('comment')) return at('answer', 'comment');
  if (asked) return at('answer', 'question');
  if (a.verdict === 'accept' && !old('verdict')) return at('decided', 'agreed');
  if (ss === 'waiting') return at('specialist', 'specialist');
  if (a.outcome && a.status === 'logged' && !old('outcome') && canLog(rating)) return at('logged', 'logged');
  const listed = Boolean(list) && list.verdict === 'accept' && !stale(list, finding);
  const handedBack = a.outcome && !finishes && a.status !== 'answered' && a.status !== 'logged';
  // what a specialist decided says what to do, so it shows through an approved list
  const decided = ss === 'decided' && !rating.holds && !Object.keys(rating.corrections || {}).length;
  if (decided && (listed || !(handedBack || a.verdict === 'overrule'))) return at('decided', 'decided');
  if (listed) return at('decided', 'list');
  if (handedBack) return at('open', 'handed-back');
  if (a.verdict === 'overrule') return at('open', 'before');
  if (!rating) return at('open', 'unrated');
  if (ss === 'needs-approval') return at('open', 'approval');
  if (ss === 'cant-decide' && !decidedPart(rating.specialistState)) return at('open', 'undecided');
  if (rating.holds) return at('open', 'doubt');
  return rating.page === 'low' ? at('skip', 'skip') : rating.page === 'normal' ? at('maybe', 'maybe') : at('open', 'level');
}
const AHEAD = ['decided', 'skip', 'maybe'];
// the states of what goes ahead on its rating, with nobody having decided it
export const goesAhead = (state) => state === 'skip' || state === 'maybe';

export const STATE_LABEL = { open: 'Open', decided: 'Decided', fixed: 'Fixed', moot: 'Moot', logged: 'Logged for later', skip: 'Rated Skip', maybe: 'Rated Maybe', specialist: 'With a specialist', answer: 'Needs an answer' };

// said of a record on a finding from before its sum was kept, which `outdated` names as unrecorded:<record>
export const UNRECORDED = 'recorded before findings\u2019 wording was kept, so it can\u2019t be matched';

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

// Whether a note that accepts these fields has anything to decide.
export const noteAsks = (accepts) => !accepts || accepts.includes('verdict') || accepts.includes('answer');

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
  const asked = new Set((review.questions || []).filter((q) => isObject(q) && q.status !== 'answered').map((q) => q.target || idOf(q)));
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
    const asks = n.asks ?? noteAsks(n.accepts);
    // a rating says it needn't wait; a level only the document gives says so for Skip alone, since it draws what nobody has rated as normal
    const ahead = level === 'low' ? 'skip' : level === 'normal' && rated.has(id) && !asksAnyway(ratings.get(id)) ? 'maybe' : null;
    // one still with a specialist waits for them, not for the reviewer
    const ss = ratings.get(id)?.specialistState;
    const withWhom = ss?.state === 'waiting' ? ss.specialist ?? '' : null;
    const reworded = Boolean(a && a.verdict === 'accept' && a.outdated?.includes('verdict')) && !ahead;
    const decided = Boolean(a && (a.answer || ((a.verdict || a.outcome) && !reworded)));
    if (add(id, level, decided ? 'decided' : !asks ? 'skip' : ahead ?? 'open', { ...(reworded && !decided ? { because: 'reworded' } : {}), ...(!decided && ahead && withWhom !== null ? { specialist: withWhom } : {}) }).state === 'open') noteRows.push({ kind: 'note', id, note: n, level });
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

  const lists = new Map(); // list id -> { open, waits }: findings still open, and those that are or were the reviewer's to settle
  const broken = new Set(walkthrough.filter((w) => w.broken).map((w) => `at:${w.at}`));
  const parts = new Set(walkthrough.map((w) => `at:${w.at}`));
  const loose = []; // open findings in no list
  let waitingLoose = 0;
  for (const f of findings) {
    const id = `finding:${f.finding}`;
    const a = answers.get(id);
    const listId = parts.has(f.listId) ? f.listId : null;
    const rating = ratings.get(id);
    const on = { list: listId === null ? null : answers.get(listId), finding: f.finding, asked: asked.has(id), broken: broken.has(listId) };
    const { state, because } = standing(a ?? {}, rating, on);
    // had nobody finished it: was it the reviewer's to agree to, and did they?
    const unfinished = standing({ ...a, outcome: null, comment: null }, rating, { ...on, asked: false }).because;
    const t = add(id, review.attention ? null : f.level, state, {
      listId, because, quiet: [...AHEAD, 'agreed', 'list'].includes(unfinished),
      unanswered: asked.has(id) || Boolean(a && a.comment && because !== 'dismissed' && (!Array.isArray(a.outdated) || a.outdated.includes('comment'))),
      specialist: because === 'specialist' || because === 'decided' ? rating.specialistState.specialist ?? '' : null,
    });
    const waits = !['fixed', 'moot', 'logged', 'specialist', 'comment', 'question', ...AHEAD].includes(because);
    if (listId === null) {
      if (waits) waitingLoose += 1;
      if (t.state === 'open') loose.push({ kind: 'finding', id, finding: f });
      continue;
    }
    const l = lists.get(listId) ?? { open: 0, waits: 0, specialists: 0 };
    lists.set(listId, { open: l.open + (t.state === 'open' ? 1 : 0), waits: l.waits + (waits ? 1 : 0), specialists: l.specialists + (state === 'specialist' ? 1 : 0) });
  }
  const listRows = [];
  for (const w of walkthrough) {
    const id = `at:${w.at}`;
    const open = lists.get(id)?.open ?? 0;
    const left = open || broken.has(id); // what can't be read may be anything
    add(id, null, left ? 'open' : 'decided', { specialists: lists.get(id)?.specialists ?? 0 });
    if (left) listRows.push({ kind: 'list', id, list: w, findings: open });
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
      const asked = [...new Set(ids)].filter((id) => targets[id]).map(get).filter((t) => !goesAhead(t.state) && !['specialist', 'answer'].includes(t.state));
      return { open: asked.filter((t) => t.state === 'open').length, total: asked.length };
    },
    rows,
    left: rows.length,
    first: high.length + caseRows.length,
    total: noteIds.filter((id) => !goesAhead(targets[id].state)).length + items.filter((it) => targets[`on:${it.on}`].needsCases).length
      + walkthrough.filter((w) => lists.get(`at:${w.at}`)?.waits > 0 || broken.has(`at:${w.at}`)).length + waitingLoose,
  };
}

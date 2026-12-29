// Attention ratings: the attention-rater skill's ratings file, read for the
// level pill and factor popup, and the reviewer's factor corrections (the
// `factors` field of an answer), re-rated with the rater's own rule.
//
// The viewer never holds a copy of the rule or the calibration-log format: a
// skill's adapter hands them over as `attention.rater()` (see loadRater).
// Format of the ratings file: attention-rater's references/ratings-format.md.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { Document, isMap, parse, parseDocument } from 'yaml';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { folderReader } from './readers.mjs';
import { updateFile } from './file-update.mjs';
import { UNRECORDED, decidedPart } from './select-review.mjs';
import { isObject, specialistKey, specialistName } from './util.mjs';

export const RATINGS_FILE = 'review/attention.json';
export const PROVENANCE_FILE = 'review/provenance.yaml';
export const FINDING_DECISIONS_FILE = 'review/findings-provenance.yaml';
// The rater's levels, and how today's pages draw them (data-attention).
export const PAGE_LEVEL = { review: 'high', maybe: 'normal', skip: 'low' };
export const LEVEL_LABEL = { review: 'Look', maybe: 'Maybe', skip: 'Skip' };
export const FACTOR_VALUES = { decided: ['yes', 'partly', 'no'], uncertainty: ['high', 'medium', 'low'], impact: ['high', 'medium', 'low'], leverage: ['high', 'medium', 'low'] };
// Used only when the rater's log module doesn't say (it exports CORRECTABLE).
const DEFAULT_CORRECTABLE = ['decided', 'impact', 'leverage'];

export class AttentionError extends Error {}

// The rater's rule and calibration-log modules, from the first folder in
// `dirs` that has scripts/rule.mjs. Empty entries (an unset env var) are
// skipped. Resolves to { rate, log } or null when no folder has them.
//   loadRater([process.env.ATTENTION_RATER_DIR, path.join(skillsDir, 'attention-rater')])
export async function loadRater(dirs) {
  for (const dir of dirs ?? []) {
    if (!dir) continue;
    const rule = path.join(dir, 'scripts', 'rule.mjs');
    const log = path.join(dir, 'scripts', 'calibration-log.mjs');
    if (!existsSync(rule) || !existsSync(log)) continue;
    const r = await import(pathToFileURL(rule).href);
    const l = await import(pathToFileURL(log).href);
    return { rate: r.rate, log: l };
  }
  return null;
}

// The adapter's attention config with its defaults filled in, or null.
export function attentionConfig(adapter) {
  const a = adapter?.attention;
  if (!a) return null;
  let rater;
  return {
    // one ratings file or several: each { file, of }, where `of` names the file whose text as it is now the ratings must have been made from
    files: [].concat(a.file ?? RATINGS_FILE).map((f) => (typeof f === 'string' ? { file: f, of: null } : { of: null, ...f })),
    // the skill's provenance record, where a decision confirmed on the page
    // is written as a `told` entry (attention-rater's provenance-format.md)
    provenance: a.provenance ?? PROVENANCE_FILE,
    // the decisions on findings that are still open: git never gets this one, since a decision can describe a weakness that is still there
    findingDecisions: a.findingDecisions ?? FINDING_DECISIONS_FILE,
    targetOf: a.targetOf ?? ((ref) => `on:${ref}`),
    // (model, ref) => whether the rating of that ref was made of other words than the item has now (docAdapter pages)
    outdated: a.outdated ?? null,
    // asked once per process; a failure counts as no rater
    rater: () => (rater ??= Promise.resolve(a.rater ? a.rater() : null).catch(() => null)),
  };
}

// What a ratings file made from another file says of it (its `of`): the
// SHA-256 of that file's text with \n line ends, in hex.
export const textSum = (text) => createHash('sha256').update(String(text).replace(/\r\n/g, '\n')).digest('hex');

// The ratings file, parsed, or null when there is none. `reader` is a
// readers.mjs reader over the folder (the folder itself unless given).
// `of`: the file it must have been made from: ratings that don't say so, or
// were made before it changed, are refused, so that what is in it now counts as unrated.
export function readRatings(dir, reader = folderReader(dir), file = RATINGS_FILE, of = null) {
  if (!reader.exists(file)) return null;
  let r;
  try {
    r = JSON.parse(reader.read(file));
  } catch (e) {
    throw new AttentionError(`${reader.describe(file)} is not JSON: ${e.message}`);
  }
  if (!isObject(r) || !isObject(r.items)) throw new AttentionError(`${reader.describe(file)} has no items`);
  if (of && (!reader.exists(of) || r.of !== textSum(reader.read(of)))) throw new AttentionError(`${reader.describe(file)} wasn't made from ${of} as it is now, so what is in it counts as unrated until it is rated again`);
  return r;
}

// Whether a rated ref is a finding's (one of its targets is `finding:<id>`).
const isFindingRef = (ref, targetOf) => [].concat(targetOf ? targetOf(ref) : ref).some((id) => String(id ?? '').startsWith('finding:'));

// The ratings of every file of an attentionConfig as one: { ratings, problems }.
// `ratings` is null when there are none; `problems`: what is wrong with a file that was left out.
// `reviewer`: who the review is for: a finding's ratings made for someone else are left out too.
// A finding's rating may let it go ahead without the reviewer, so it counts
// only from a file checked against what it was made from (one with an `of`)
// and, when `reviewer` is given, made for them: one in any other file is left
// out, and `problems` says so. `targetOf`: the adapter's, to tell a finding's ref.
export function readAllRatings(dir, reader, files, reviewer = null, targetOf = null) {
  const read = [];
  const problems = [];
  for (const { file, of } of files) {
    try {
      let r = readRatings(dir, reader, file, of);
      if (r && of && reviewer && String(r.reviewer).toLowerCase() !== reviewer.toLowerCase()) throw new AttentionError(`${file} was rated for ${r.reviewer ?? 'nobody'}, and the reviewer is ${reviewer}, so what is in it counts as unrated`);
      if (r && !of) {
        const stray = Object.keys(r.items).filter((ref) => isFindingRef(ref, targetOf));
        if (stray.length) {
          problems.push(`${file} rates ${stray.length === 1 ? 'a finding' : `${stray.length} findings`} (${stray.join(', ')}), which count only from the findings' own ratings file, checked against the findings as they are now, so ${stray.length === 1 ? 'that rating was' : 'those ratings were'} left out`);
          r = { ...r, items: Object.fromEntries(Object.entries(r.items).filter(([ref]) => !stray.includes(ref))) };
        }
      }
      if (r) read.push(r);
    } catch (e) {
      if (!(e instanceof AttentionError)) throw e;
      problems.push(e.message);
    }
  }
  return { ratings: read.length ? { ...read[0], items: Object.assign({}, ...read.map((r) => r.items)) } : null, problems };
}

const valueOf = (f) => (isObject(f) ? f.value : f);

// The rated items by target id: { [targetId]: { ref, item, primary } }.
// `targetOf` may give one id or several, for an item shown in more than one
// place (a spec-component export that is also a choice to tick): every id
// gets the same rating, and the first (`primary`) holds the corrections.
export function ratedTargets(ratings, targetOf = (ref) => `on:${ref}`) {
  const out = {};
  for (const [ref, item] of Object.entries(ratings?.items ?? {})) {
    if (!isObject(item)) continue;
    const ids = [].concat(targetOf(ref)).filter(Boolean);
    for (const id of ids) out[id] = { ref, item, primary: ids[0] };
  }
  return out;
}

// The provenance record as a plain mapping, or {} when there is none or it
// can't be read (writeTold says what is wrong with it when it matters).
export function readProvenance(dir, file = PROVENANCE_FILE) {
  try {
    const p = parse(readFileSync(path.resolve(dir, file), 'utf8'));
    return isObject(p) ? p : {};
  } catch {
    return {};
  }
}

// What is wrong with a provenance record that is there but can't be read, or
// null: a decision in it can't be seen, and none can be ruled out.
export function provenanceProblem(dir, file = PROVENANCE_FILE) {
  let text;
  try {
    text = readFileSync(path.resolve(dir, file), 'utf8');
  } catch (e) {
    return e.code === 'ENOENT' ? null : `${file} can\u2019t be read: ${e.message}`;
  }
  try {
    const p = parse(text);
    return p == null || isObject(p) ? null : `${file} can\u2019t be read: it isn\u2019t a mapping`;
  } catch (e) {
    return `${file} can\u2019t be read: ${String(e.message).split('\n')[0]}`;
  }
}

// Where an item stands with its specialist, or null when it has none:
//   waiting         it is routed to one, and no review by it is on record
//   needs-approval  the specialist decided, and the reviewer hasn't approved it
//   cant-decide     the specialist handed it back to the reviewer; with a
//                   `decision`, only the part it didn't decide (decidedPart)
//   decided/agreed  the specialist is done (decided: also its block on a told
//                   entry, kept when the reviewer recorded their own decision)
// `entry` is the item's provenance entry, which is written as soon as the
// specialist answers; the ratings file only catches up at the next rating.
// Formats: attention-rater's references/provenance-format.md.
export function specialistState(item, entry) {
  const who = (x) => x ?? item.specialist ?? null;
  const pick = (x) => Object.fromEntries(['decision', 'why', 'date'].filter((k) => x[k] != null).map((k) => [k, String(x[k])]));
  if (isObject(entry) && entry.origin === 'specialist') return { state: 'decided', specialist: who(entry.specialist), ...pick(entry) };
  const sr = isObject(entry) && isObject(entry['specialist-review']) ? entry['specialist-review'] : item.specialistReview;
  const state = isObject(sr) && { 'needs-approval': 'needs-approval', 'cant-decide': 'cant-decide', agrees: 'agreed', decided: 'decided' }[sr.outcome];
  if (state) return { state, specialist: who(sr.specialist), ...pick(sr) };
  if (item.factors?.decided?.origin === 'specialist') return { state: 'decided', specialist: who(null) };
  return item.specialist ? { state: 'waiting', specialist: item.specialist } : null;
}

// The options the rule takes for an item: the specialist, and whether it
// looked and couldn't decide (specialistReview).
export function rateOptions(item) {
  const cant = isObject(item.specialistReview);
  return { specialist: item.specialist ?? (cant ? item.specialistReview.specialist ?? null : null), specialistCantDecide: cant };
}

// The item's factor values with the reviewer's corrections applied.
export function correctedFactors(item, corrections) {
  const out = {};
  for (const k of Object.keys(FACTOR_VALUES)) out[k] = valueOf(item.factors?.[k]);
  return { ...out, ...(corrections ?? {}) };
}

// Re-rates an item with corrections, or returns its stored rating when there
// is nothing to correct or no rule. { level, route, step }.
export function rerate(item, corrections, rate) {
  if (!rate || !corrections || !Object.keys(corrections).length) return { level: item.level, route: item.route, step: item.step };
  return rate(correctedFactors(item, corrections), rateOptions(item));
}

// Checks one correction against the item. Returns the factors answer after
// it: net values only, so a factor set back to the rater's value goes.
export function applyCorrection(item, current, factor, value, correctable = DEFAULT_CORRECTABLE) {
  if (!correctable.includes(factor)) throw new AttentionError(`${factor} can't be corrected (only ${correctable.join(', ')})`);
  const allowed = FACTOR_VALUES[factor];
  if (!allowed.includes(value)) throw new AttentionError(`${factor} must be one of ${allowed.join(' / ')}`);
  const next = { ...(current ?? {}) };
  if (valueOf(item.factors?.[factor]) === value) delete next[factor];
  else next[factor] = value;
  return next;
}

// Checks a stored factors answer, as read back from answers.yaml.
export function checkFactors(raw, correctable = DEFAULT_CORRECTABLE) {
  if (!isObject(raw)) throw new AttentionError('factors must be a mapping, such as { impact: medium }');
  for (const [k, v] of Object.entries(raw)) {
    if (!correctable.includes(k)) throw new AttentionError(`factors.${k} can't be corrected (only ${correctable.join(', ')})`);
    if (!FACTOR_VALUES[k].includes(v)) throw new AttentionError(`factors.${k} must be one of ${FACTOR_VALUES[k].join(' / ')}`);
  }
  return raw;
}

export const correctableOf = (rater) => rater?.log?.CORRECTABLE ?? DEFAULT_CORRECTABLE;

// What the page is sent for each rated target on it: the rating as the
// reviewer's corrections leave it. { [targetId]: view }.
// `drawn`: the level the page's document gives each target ({ [targetId]: high,
// normal or low }). An adapter that knows a rating was made of other words than
// the item has now draws a Skip higher, and then the Skip doesn't count here
// either: the view has the document's level, and `outdated`.
// `judge`: what a finding's records are judged by (finding-records.mjs); without it findings are like any other item.
export function attentionView(ratings, answers, { targetOf, rate = null, onPage = () => true, provenance = {}, judge = null, drawn = {} } = {}) {
  const byId = new Map((answers ?? []).filter((a) => isObject(a) && isObject(a.factors)).map((a) => [answerId(a), a.factors]));
  const decisions = new Map((answers ?? []).filter((a) => isObject(a) && isObject(a.decision)).map((a) => [answerId(a), a.decision]));
  const out = {};
  for (const [id, { ref, item, primary }] of Object.entries(ratedTargets(ratings, targetOf))) {
    if (!onPage(id)) continue;
    if (judge && id.startsWith('finding:')) {
      const view = findingView(id, ref, item, { rate, judge, entry: provenance[ref], corrections: byId.get(id) ?? null, decision: decisions.get(id) ?? null });
      if (view) out[id] = view;
      continue;
    }
    const corrections = byId.get(primary) ?? byId.get(id) ?? null;
    let now;
    try {
      now = rerate(item, corrections, rate);
    } catch {
      now = { level: item.level, route: item.route, step: item.step };
    }
    const raised = PAGE_LEVEL[now.level] === 'low' ? Object.keys(PAGE_LEVEL).find((l) => l !== 'skip' && PAGE_LEVEL[l] === drawn[id]) : undefined;
    const level = raised ?? now.level;
    out[id] = {
      ref,
      level,
      page: PAGE_LEVEL[level] ?? null,
      outdated: raised !== undefined && item.level === 'skip', // not one the reviewer's correction made a Skip
      route: now.route ?? item.route ?? 'reviewer',
      step: now.step ?? null,
      rated: { level: item.level, route: item.route },
      factors: item.factors ?? {},
      corrections,
      decision: decisions.get(primary) ?? decisions.get(id) ?? null,
      specialist: item.specialist ?? null,
      specialistState: specialistState(item, provenance[ref]),
    };
  }
  return out;
}

// What the entry on record for finding `id` is worth: { by: the specialist it
// names, counts: whether it is a specialist's word on the finding as it reads
// now, alone: whether that specialist decides alone, why: why it isn't used,
// or null }. `routed`: the specialist the finding's rating sends it to.
// `ratedDecided`: the rating says a specialist decided it (its `decided`
// factor has origin specialist), which is how a rating made after the
// decision has it: it no longer routes the finding to anyone. A finding its
// rating neither routes to a specialist nor rates as a specialist's decision
// is the reviewer's: a specialist's entry on it doesn't let it go ahead. One
// that holds it (needs-approval, cant-decide) still does.
export function decisionOn(id, entry, judge, routed = null, ratedDecided = false) {
  if (!isObject(entry)) return { by: '', counts: false, alone: false, why: null };
  const sr = entry.origin === 'specialist' ? entry : entry['specialist-review'];
  // what the reviewer decided themselves is no specialist's
  if (!isObject(sr)) return { by: '', counts: false, alone: false, why: entry.origin === 'told' ? null : 'it isn\u2019t marked as a specialist\u2019s (origin: specialist)' };
  const by = typeof sr.specialist === 'string' ? specialistName(sr.specialist) : '';
  const blocks = sr.outcome === 'needs-approval' || sr.outcome === 'cant-decide';
  // a told entry's own `of` is what the reviewer decided on, so only a block that holds the finding may go by it
  const of = entry.origin === 'told' ? sr.of ?? (blocks ? entry.of : undefined) : entry.of ?? sr.of;
  if (blocks && !routed && of != null && of === judge.sum(id)) return { by, counts: true, alone: Boolean(by) && judge.alone(by), why: null };
  const wrong = !by ? 'it doesn\u2019t name the specialist'
    : of == null ? 'it doesn\u2019t say which wording it is about (no `of`)'
      : of !== judge.sum(id) ? 'it is about an earlier wording (another `of`)'
        : routed && specialistKey(by) !== specialistKey(routed) ? `it is by the ${by} specialist, and the finding is with the ${routed} specialist`
          : !routed && !ratedDecided ? 'the finding\u2019s rating sends it to no specialist, nor rates it as a specialist\u2019s decision: it is the reviewer\u2019s' : null;
  // the reviewer's own decision stands; a specialist's block beside it that doesn't count isn't worth a word
  if (wrong && entry.origin === 'told') return { by, counts: false, alone: false, why: null };
  const alone = Boolean(by) && judge.alone(by);
  const decides = entry.origin === 'specialist' || sr.outcome === 'decided';
  return { by, counts: !wrong, alone, why: wrong ?? (decides && !alone ? `the reviewer\u2019s profile doesn\u2019t say that the ${by} specialist decides alone, so it needs approval` : null) };
}

// The entries on record for findings, by their key: an open one's in its own
// file, a finished one's in the provenance record. With both, the one that is about the finding as it reads now.
export function findingDecisions(dir, att, judge) {
  const open = readProvenance(dir, att.findingDecisions);
  const out = { ...readProvenance(dir, att.provenance) };
  const ofOf = (e) => e?.of ?? e?.['specialist-review']?.of;
  for (const [key, entry] of Object.entries(open)) {
    const sum = judge.sum(key);
    if (!key.startsWith('finding:') || (isObject(out[key]) && ofOf(out[key]) === sum && ofOf(entry) !== sum)) continue;
    out[key] = entry;
  }
  return out;
}

// What the reviewer decided on a finding in their own words, or null: { quote,
// date, earlier }. It is kept on the answer (`decision`) and as the told entry
// on record (`entry`), each with the sum of the wording it was made on (`of`).
// `earlier`: whether that is another than `sum`, the wording now; null when it doesn't say.
export function decidedOn(decision, entry, sum) {
  const said = [decision, isObject(entry) && entry.origin === 'told' ? entry : null].filter((d) => isObject(d) && typeof d.quote === 'string' && d.quote.trim());
  const d = said.find((x) => x.of != null && x.of === sum) ?? said[0];
  return d ? { quote: d.quote, date: d.date ?? null, earlier: d.of == null ? null : d.of !== sum } : null;
}

// A finding's rating may let it go ahead without the reviewer, so nothing in
// it is taken on its word. Its level comes from its factors, never the one
// stored: without the rule, or with factors the rule can't take, it is
// unrated (null). Only the provenance record says that a specialist decided,
// in an entry for the finding as it reads now (its `of`), by one that decides
// alone; any other's decision needs the reviewer's approval. A Skip it has
// only because the rater says it was decided needs such an entry too, or the
// reviewer's own decision on this wording, whatever `origin` the rater gives.
// `holds`: why its level can't let it go ahead, or null.
function findingView(id, ref, item, { rate, judge, entry, corrections, decision }) {
  const stale = judge.staleFactors(id);
  if (stale) corrections = null;
  const specialist = typeof item.specialist === 'string' && specialistName(item.specialist) ? specialistName(item.specialist) : null;
  const { by, counts, alone } = decisionOn(id, entry, judge, specialist, item.factors?.decided?.origin === 'specialist');
  const own = decidedOn(decision, entry, judge.sum(id));
  const corrected = corrections?.decided === 'yes';
  // the reviewer decided it themselves after the specialist did, so there is nothing left to approve
  const settled = corrected && own?.earlier === false && entry?.origin === 'told';
  let specialistNow = specialistState({ specialist }, counts ? entry : null);
  if (specialistNow && counts) specialistNow.specialist = by;
  // the part a specialist decided goes ahead without the reviewer too, so it takes one that decides alone
  if ((specialistNow?.state === 'decided' || decidedPart(specialistNow)) && !alone && !settled) specialistNow = { ...specialistNow, state: 'needs-approval' };
  let now;
  // one rated Maybe goes ahead too, so a rule that makes do with a missing factor isn't enough
  if (Object.entries(correctedFactors(item, corrections)).some(([k, v]) => !FACTOR_VALUES[k].includes(v))) return null;
  try {
    now = rate(correctedFactors(item, corrections), { specialist, specialistCantDecide: Boolean(specialist) && specialistNow?.state === 'cant-decide' });
  } catch {
    return null;
  }
  const backed = own?.earlier === false || specialistNow?.state === 'decided';
  // Skip only for being decided, on the rater's word
  const claimed = !corrected && !backed && PAGE_LEVEL[now.level] === 'low' && PAGE_LEVEL[rate({ ...correctedFactors(item, corrections), decided: 'no' }).level] !== 'low';
  const decided = corrected || claimed ? own : null;
  const origin = item.factors?.decided?.origin;
  const lost = judge.lostDismissal(id);
  const holds = lost ? (lost.maybe ? 'review/dismissals.yaml was emptied or damaged, so it may have been dismissed on the review page before: approve the list, or dismiss it'
    : 'it was dismissed on the review page, and that answer has gone from review/answers.yaml without being taken back there')
    : decided && decided.earlier !== false ? `its rating rests on what the reviewer decided, and that was ${decided.earlier ? 'on an earlier wording' : UNRECORDED}`
    : stale ? (stale === 'unrecorded' ? `the rating was corrected, but that was ${UNRECORDED}` : 'the rating was corrected for an earlier wording')
    : origin === 'specialist' && !corrected && !backed ? 'its rating rests on a specialist\u2019s decision that isn\u2019t on record'
    : claimed ? `its rating rests on a decision (origin: ${origin ?? 'none'}) that isn\u2019t on record for this finding as it reads now` : null;
  return {
    ref, level: now.level, page: PAGE_LEVEL[now.level] ?? null, route: now.route ?? 'reviewer', step: now.step ?? null,
    rated: { level: item.level, route: item.route }, factors: item.factors ?? {}, corrections, decision: decision?.of === judge.sum(id) ? decision : null, specialist, specialistState: specialistNow, holds,
  };
}

// The ratings as the reviewer's factor corrections leave them: each corrected
// item's level re-rated with the rater's rule (`rate`), its rating as the
// rater gave it kept as `ratedLevel`. Unchanged without a rule or corrections.
export function correctRatings(ratings, answers, { targetOf = (ref) => `on:${ref}`, rate = null } = {}) {
  if (!rate || !isObject(ratings?.items)) return ratings;
  const byId = new Map((answers ?? []).filter((a) => isObject(a) && isObject(a.factors) && Object.keys(a.factors).length).map((a) => [answerId(a), a.factors]));
  if (!byId.size) return ratings;
  const items = {};
  for (const [ref, item] of Object.entries(ratings.items)) {
    const ids = isObject(item) ? [].concat(targetOf(ref)).filter(Boolean) : [];
    const corrections = ids.map((id) => byId.get(id)).find(Boolean);
    let level = null;
    if (corrections) {
      try {
        level = rerate(item, corrections, rate).level;
      } catch {} // a correction the rule can't take leaves the rating as it was
    }
    items[ref] = level && level !== item.level ? { ...item, level, ratedLevel: item.level } : item;
  }
  return { ...ratings, items };
}

// A reader (readers.mjs) whose ratings file (`file`, or each of several) reads as the
// corrections leave it (correctRatings with `opts`), so an adapter that
// draws levels from the ratings draws the corrected ones; `answers()` gives
// the answers now. Every other file reads as `base` has it.
export function correctedReader(base, file, answers, opts) {
  return {
    ...base,
    read(rel) {
      const text = base.read(rel);
      if (![].concat(file).includes(rel)) return text;
      let r;
      try {
        r = JSON.parse(text);
      } catch {
        return text; // readRatings says what is wrong with it
      }
      return JSON.stringify(correctRatings(r, answers(), opts));
    },
  };
}

const answerId = (e) => (e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`);

// ---- A told decision -------------------------------------------------------------

// The entry `ref` gets when the reviewer records a told decision on the page,
// given the entry on file (`old`, or undefined). A decision already on
// record is never dropped:
//   - a specialist's entry becomes the `specialist-review` block of the
//     told entry, with outcome `decided` and every field it had (decision,
//     why, checked, conditions, date...), so the specialist's record stays
//     beside the reviewer's
//   - a told entry with the same quote is left as it is; one with another
//     quote is refused, so the reviewer's earlier words aren't replaced. On a
//     finding, one on another wording (`of`) is replaced: it is no decision on this one
//   - a `specialist-review` block is kept, except a cant-decide one without a
//     decision, which the reviewer's decision settles. One with a decision (the
//     specialist decided its part, the reviewer now the rest) becomes `decided`,
//     as above, and so does a needs-approval one on a finding
//   - `own`, `built-on` and `from-solution` are the writing agent's account
//     of where the item came from; told replaces it (their on, added and
//     requirements go), and any other field is kept
//   - an origin this doesn't know is refused rather than guessed at
// `of`, on a finding: the sum of the wording they decided on. The one the entry
// had is what a specialist's block beside it is about, and goes into the block.
// Returns { entry, changed }. Format: attention-rater's references/provenance-format.md.
const AGENT_ORIGINS = { own: [], 'built-on': ['on', 'added'], 'from-solution': ['requirements'] };
export function toldEntry(old, { quote, date, of = null }, ref = 'the item') {
  const told = { origin: 'told', quote, date, ...(of != null ? { of } : {}) };
  if (old === undefined || old === null) return { entry: told, changed: true };
  if (!isObject(old)) throw new AttentionError(`the provenance entry for ${ref} isn't a mapping, so it was left as it is`);
  const { origin, quote: _q, date: _d, 'specialist-review': block, ...rest } = old;
  const settled = isObject(block) && (decidedPart(specialistState({}, { 'specialist-review': block })) || (of != null && block.outcome === 'needs-approval'));
  const sr = isObject(block) ? { ...block, ...(settled ? { outcome: 'decided' } : {}), ...(of != null && block.of == null && old.of != null ? { of: old.of } : {}) } : block;
  if (sr !== undefined && !isObject(sr)) throw new AttentionError(`the specialist-review block of ${ref} isn't a mapping, so it was left as it is`);
  if (origin === 'told') {
    if (of != null && old.of !== of) {
      delete rest.of;
      return { entry: { ...told, ...rest, ...(sr && sr.outcome !== 'cant-decide' ? { 'specialist-review': sr } : {}) }, changed: true };
    }
    if (String(old.quote ?? '').trim() === quote.trim()) return settled ? { entry: { ...old, 'specialist-review': sr }, changed: true } : { entry: old, changed: false };
    throw new AttentionError(`${ref} already records your decision ("${old.quote}"${old.date ? `, ${old.date}` : ''}). It was not replaced: change it in the provenance record itself`);
  }
  if (origin === 'specialist') {
    if (sr !== undefined) throw new AttentionError(`${ref} holds a specialist's decision and a specialist-review block, so it was left as it is`);
    // what a test specialist checked is about the item, not part of the first specialist's decision
    const { specialist, 'cases-checked': checked, ...fields } = { ...rest, ...(_d !== undefined ? { date: _d } : {}), ...(_q !== undefined ? { quote: _q } : {}) };
    return { entry: { ...told, 'specialist-review': { ...(specialist !== undefined ? { specialist } : {}), outcome: 'decided', ...fields }, ...(checked !== undefined ? { 'cases-checked': checked } : {}) }, changed: true };
  }
  if (!Object.hasOwn(AGENT_ORIGINS, origin)) throw new AttentionError(`${ref} has origin ${origin === undefined ? 'missing' : JSON.stringify(origin)}, which the review page doesn't know, so it was left as it is`);
  for (const k of AGENT_ORIGINS[origin]) delete rest[k];
  if (of != null) delete rest.of;
  const keep = sr && sr.outcome !== 'cant-decide' ? { 'specialist-review': sr } : {};
  return { entry: { ...told, ...rest, ...keep }, changed: true };
}

// Replaces (or adds) one top-level entry in a YAML mapping's text, leaving
// every other byte as it was: re-printing the whole file would re-wrap long
// quotes and re-space entries nobody touched. Null when the text isn't laid
// out so that can be done safely (the caller then re-prints the document).
function spliceEntry(text, doc, ref, entry) {
  const map = doc.contents;
  if (!isMap(map) || map.flow) return null;
  const rendered = new Document({ [ref]: entry }).toString({ lineWidth: 0 }).replace(/\n+$/, '');
  const pair = map.items.find((p) => String(p.key?.value ?? p.key) === ref);
  if (!pair) {
    return `${text}${text && !text.endsWith('\n') ? '\n' : ''}${rendered}\n`;
  }
  const start = pair.key?.range?.[0];
  const end = pair.value?.range?.[1];
  if (!Number.isInteger(start) || !Number.isInteger(end) || !(start === 0 || text[start - 1] === '\n')) return null;
  const tail = text.slice(start, end).endsWith('\n') ? '\n' : '';
  return text.slice(0, start) + rendered + tail + text.slice(end);
}

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const parsedOr = (text, fallback) => {
  try {
    return parse(text) ?? {};
  } catch {
    return fallback;
  }
};

// Writes `ref`'s entry in the provenance record (`file`, relative to `dir`) as
// `told`, with the reviewer's quote and the day (see toldEntry for what an
// entry already on file keeps): what the attention popup does when the
// reviewer confirms where they decided an item, or types the decision. Only
// that entry's text changes; the rest of the file, comments included, stays
// byte for byte, and the write is checked to have left every other entry as
// it was before it replaces the file, all under the file's lock
// (file-update.mjs). `was`: the entry it has in another file, when this one
// has none. Returns the entry as it now stands.
export function writeTold(dir, file, ref, { quote, date, of = null }, was = undefined) {
  if (typeof ref !== 'string' || !ref) throw new AttentionError('the item has no reference');
  const full = path.resolve(dir, file);
  const rel = path.relative(path.resolve(dir), full);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new AttentionError(`the provenance record ${file} is outside the folder under review`);
  let result;
  updateFile(full, (onDisk) => {
    const text = onDisk ?? '';
    const doc = parseDocument(text);
    if (doc.errors.length) throw new AttentionError(`${file} is not YAML: ${String(doc.errors[0].message).split('\n')[0]}`);
    if (doc.contents !== null && !isMap(doc.contents)) throw new AttentionError(`${file} should be a mapping of item references to entries`);
    const before = doc.toJSON() ?? {};
    const { entry, changed } = toldEntry(before[ref] ?? was, { quote, date, of }, ref);
    result = entry;
    if (!changed) return undefined;
    const want = { ...before, [ref]: entry };
    let out = spliceEntry(text, doc, ref, entry);
    if (out === null || !sameJson(parsedOr(out, null), want)) {
      if (doc.contents === null) doc.contents = doc.createNode({});
      doc.set(ref, doc.createNode(entry));
      out = doc.toString({ lineWidth: 0 });
    }
    if (!sameJson(parsedOr(out, null), want)) throw new AttentionError(`${file} could not be updated without changing other entries, so it was left as it is`);
    return out;
  });
  return result;
}

// ---- The calibrate command -----------------------------------------------------

// One correction line per corrected factor of each target in `answers`:
// `why` is the rater's reason for its value, `level` the item's level before
// and after all of its corrections. Returns the entries (not written).
export function correctionLines(ratings, answers, { targetOf, rate, log, date }) {
  const rated = ratedTargets(ratings, targetOf);
  const entries = [];
  for (const a of answers ?? []) {
    if (!isObject(a) || !isObject(a.factors) || !Object.keys(a.factors).length) continue;
    const r = rated[answerId(a)];
    if (!r) continue;
    const to = rerate(r.item, a.factors, rate).level;
    for (const [factor, value] of Object.entries(a.factors)) {
      const from = valueOf(r.item.factors?.[factor]);
      if (from === value) continue;
      entries.push(log.correctionEntry({
        ...(date ? { date } : {}), scope: ratings.scope, skill: ratings.skill, item: r.ref, factor, from, to: value,
        why: r.item.factors?.[factor]?.why ?? '', level: { from: r.item.level, to },
      }));
    }
  }
  return entries;
}

// ---- ReviewDoc ------------------------------------------------------------------

// For docAdapter: wraps the skill's load so the ratings are read with each
// model (into `ratingsOf`, by model). Unchanged without base.attention.
export function withRatings(base, ratingsOf) {
  const cfg = attentionConfig(base);
  if (!cfg || !base.load) return base;
  return {
    ...base,
    load(dir, reader) {
      const r = base.load(dir, reader);
      if (r && isObject(r.model)) {
        const { ratings } = readAllRatings(dir, reader ?? folderReader(dir), cfg.files, null, cfg.targetOf); // a bad ratings file: the server says so; the page is drawn without
        if (ratings) ratingsOf.set(r.model, { ratings, targetOf: cfg.targetOf, outdated: cfg.outdated && ((ref) => cfg.outdated(r.model, ref)) });
      }
      return r;
    },
  };
}

// A ReviewDoc whose rated items take their level from the ratings
// (review/maybe/skip drawn as high/normal/low); item.level stays the fallback.
// A Skip that `rated.outdated(ref)` says was made of other words is drawn normal.
export function rateDoc(doc, rated) {
  if (!rated) return doc;
  const byId = ratedTargets(rated.ratings, rated.targetOf);
  const idOf = (t) => (!t ? null : t.note != null ? `note:${t.note}` : t.finding != null ? `finding:${t.finding}` : t.on != null ? `on:${t.on}` : null);
  // items inside items (item.blocks) are rated too
  const rateBlocks = (blocks) => (blocks ?? []).map((b) => (b.block !== 'items' ? b : {
    ...b,
    items: (b.items ?? []).map((item) => {
      const r = byId[idOf(item.target)];
      const says = r && PAGE_LEVEL[r.item.level];
      const level = says === 'low' && rated.outdated?.(r.ref) ? 'normal' : says;
      const out = level ? { ...item, level } : item;
      return item.blocks ? { ...out, blocks: rateBlocks(item.blocks) } : out;
    }),
  }));
  return { ...doc, ...(doc.topBlocks ? { topBlocks: rateBlocks(doc.topBlocks) } : {}), sections: (doc.sections ?? []).map((s) => ({ ...s, blocks: rateBlocks(s.blocks) })) };
}

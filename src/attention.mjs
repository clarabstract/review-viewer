// Attention ratings: the attention-rater skill's ratings file, read for the
// level pill and factor popup, and the reviewer's factor corrections (the
// `factors` field of an answer), re-rated with the rater's own rule.
//
// The viewer never holds a copy of the rule or the calibration-log format: a
// skill's adapter hands them over as `attention.rater()` (see loadRater).
// Format of the ratings file: attention-rater's references/ratings-format.md.

import { existsSync, readFileSync } from 'node:fs';
import { Document, isMap, parse, parseDocument } from 'yaml';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { folderReader } from './readers.mjs';
import { atomicWrite } from './review-files.mjs';
import { isObject } from './util.mjs';

export const RATINGS_FILE = 'review/attention.json';
export const PROVENANCE_FILE = 'review/provenance.yaml';
// The rater's levels, and how today's pages draw them (data-attention).
export const PAGE_LEVEL = { review: 'high', maybe: 'normal', skip: 'low' };
export const LEVEL_LABEL = { review: 'Review', maybe: 'Maybe', skip: 'Skip' };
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
    file: a.file ?? RATINGS_FILE,
    // the skill's provenance record, where a decision confirmed on the page
    // is written as a `told` entry (attention-rater's provenance-format.md)
    provenance: a.provenance ?? PROVENANCE_FILE,
    targetOf: a.targetOf ?? ((ref) => `on:${ref}`),
    // asked once per process; a failure counts as no rater
    rater: () => (rater ??= Promise.resolve(a.rater ? a.rater() : null).catch(() => null)),
  };
}

// The ratings file, parsed, or null when there is none. `reader` is a
// readers.mjs reader over the folder (the folder itself unless given).
export function readRatings(dir, reader = folderReader(dir), file = RATINGS_FILE) {
  if (!reader.exists(file)) return null;
  let r;
  try {
    r = JSON.parse(reader.read(file));
  } catch (e) {
    throw new AttentionError(`${reader.describe(file)} is not JSON: ${e.message}`);
  }
  if (!isObject(r) || !isObject(r.items)) throw new AttentionError(`${reader.describe(file)} has no items`);
  return r;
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

// Where an item stands with its specialist, or null when it has none:
//   waiting         it is routed to one, and no review by it is on record
//   needs-approval  the specialist decided, and the reviewer hasn't approved it
//   cant-decide     the specialist handed it back to the reviewer
//   decided/agreed  the specialist is done
// `entry` is the item's provenance entry, which is written as soon as the
// specialist answers; the ratings file only catches up at the next rating.
// Formats: attention-rater's references/provenance-format.md.
export function specialistState(item, entry) {
  const who = (x) => x ?? item.specialist ?? null;
  const pick = (x) => Object.fromEntries(['decision', 'why', 'date'].filter((k) => x[k] != null).map((k) => [k, String(x[k])]));
  if (isObject(entry) && entry.origin === 'specialist') return { state: 'decided', specialist: who(entry.specialist), ...pick(entry) };
  const sr = isObject(entry) && isObject(entry['specialist-review']) ? entry['specialist-review'] : item.specialistReview;
  const state = isObject(sr) && { 'needs-approval': 'needs-approval', 'cant-decide': 'cant-decide', agrees: 'agreed' }[sr.outcome];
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
export function attentionView(ratings, answers, { targetOf, rate = null, onPage = () => true, provenance = {} } = {}) {
  const byId = new Map((answers ?? []).filter((a) => isObject(a) && isObject(a.factors)).map((a) => [answerId(a), a.factors]));
  const decisions = new Map((answers ?? []).filter((a) => isObject(a) && isObject(a.decision)).map((a) => [answerId(a), a.decision]));
  const out = {};
  for (const [id, { ref, item, primary }] of Object.entries(ratedTargets(ratings, targetOf))) {
    if (!onPage(id)) continue;
    const corrections = byId.get(primary) ?? byId.get(id) ?? null;
    let now;
    try {
      now = rerate(item, corrections, rate);
    } catch {
      now = { level: item.level, route: item.route, step: item.step };
    }
    out[id] = {
      ref,
      level: now.level,
      page: PAGE_LEVEL[now.level] ?? null,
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

const answerId = (e) => (e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`);

// ---- A told decision -------------------------------------------------------------

// Writes `ref`'s entry in the provenance record (`file`, relative to `dir`) as
// `told`, with the reviewer's quote and the day: what the attention popup
// does when the reviewer confirms where they decided an item, or types the
// decision. The rest of the file, comments included, is kept as it is. An
// entry's `specialist-review` block goes: a decision settles it. Returns the
// entry written.
export function writeTold(dir, file, ref, { quote, date }) {
  if (typeof ref !== 'string' || !ref) throw new AttentionError('the item has no reference');
  const full = path.resolve(dir, file);
  const rel = path.relative(path.resolve(dir), full);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new AttentionError(`the provenance record ${file} is outside the folder under review`);
  let doc;
  if (existsSync(full)) {
    doc = parseDocument(readFileSync(full, 'utf8'));
    if (doc.errors.length) throw new AttentionError(`${file} is not YAML: ${String(doc.errors[0].message).split('\n')[0]}`);
    if (doc.contents === null) doc.contents = doc.createNode({});
    if (!isMap(doc.contents)) throw new AttentionError(`${file} should be a mapping of item references to entries`);
  } else doc = new Document({});
  const entry = { origin: 'told', quote, date };
  doc.set(ref, doc.createNode(entry));
  atomicWrite(full, doc.toString({ lineWidth: 0 }));
  return entry;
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
        try {
          const ratings = readRatings(dir, reader ?? folderReader(dir), cfg.file);
          if (ratings) ratingsOf.set(r.model, { ratings, targetOf: cfg.targetOf });
        } catch {} // a bad ratings file: the server says so; the page is drawn without
      }
      return r;
    },
  };
}

// A ReviewDoc whose rated items take their level from the ratings
// (review/maybe/skip drawn as high/normal/low); item.level stays the fallback.
export function rateDoc(doc, rated) {
  if (!rated) return doc;
  const byId = ratedTargets(rated.ratings, rated.targetOf);
  const idOf = (t) => (!t ? null : t.note != null ? `note:${t.note}` : t.finding != null ? `finding:${t.finding}` : t.on != null ? `on:${t.on}` : null);
  // items inside items (item.blocks) are rated too
  const rateBlocks = (blocks) => (blocks ?? []).map((b) => (b.block !== 'items' ? b : {
    ...b,
    items: (b.items ?? []).map((item) => {
      const r = byId[idOf(item.target)];
      const level = r && PAGE_LEVEL[r.item.level];
      const out = level ? { ...item, level } : item;
      return item.blocks ? { ...out, blocks: rateBlocks(item.blocks) } : out;
    }),
  }));
  return { ...doc, sections: (doc.sections ?? []).map((s) => ({ ...s, blocks: rateBlocks(s.blocks) })) };
}

// What a choice trades: what the reviewer gets, what it costs them, and the
// closest alternative in the same terms. Every skill that puts a choice on a
// review page writes these fields, and this is the one place that reads,
// draws and checks them:
//
//   gets: what it buys them
//   costs: what it costs them, with how often and how much
//   alternative:
//     text: what would happen instead
//     gets: ...
//     costs: ...
//
// An older choice has none of them, or an alternative that is plain text.

import { isObject, text } from './util.mjs';

const said = (v) => (typeof v === 'string' ? text(v) : '');

// { gets, costs, alternative: { text, gets, costs } }, each '' when it isn't said.
export function readTradeoff(raw) {
  const r = isObject(raw) ? raw : {};
  const alt = isObject(r.alternative) ? r.alternative : { text: r.alternative };
  return { gets: said(r.gets), costs: said(r.costs), alternative: { text: said(alt.text), gets: said(alt.gets), costs: said(alt.costs) } };
}

const PARTS = [
  ['gets', 'You get', (t) => t.gets],
  ['costs', 'It costs you', (t) => t.costs],
  ['alternative', 'Closest alternative', (t) => t.alternative.text],
  ['alternative.gets', 'With that, you\u2019d get', (t) => t.alternative.gets],
  ['alternative.costs', 'It would cost you', (t) => t.alternative.costs],
];

// Whether it says any of what the older choices don't.
export const hasTradeoff = (t) => PARTS.some(([part, , of]) => part !== 'alternative' && of(t));

// The parts it doesn't say, by field name.
export const missingParts = (t) => PARTS.filter(([, , of]) => !of(t)).map(([part]) => part);

// As a card's fields. `prose` turns a text into what the page draws.
export const tradeoffFields = (t, prose = (s) => s) => PARTS.filter(([, , of]) => of(t)).map(([, label, of]) => ({ label, value: prose(of(t)) }));

// What accepting it accepts, for a target's `wording`.
export const tradeoffWording = (t) => PARTS.map(([, , of]) => of(t));

// ---- Checks ----------------------------------------------------------------

const LIMITS = { text: 45, gets: 35, costs: 40, alternative: 30, 'alternative.gets': 35, 'alternative.costs': 40 };

const NUM = '(?:\\d[\\d.,]*|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|ninety|half an?|(?:a )?few|a couple of)';
const UNIT = '(?:seconds?|minutes?|hours?|days?|nights?|weeks?|months?|quarters?|years?|times?|clicks?)';
const re = (...parts) => new RegExp(parts.join(''), 'i');

// Where a decision came from and what it does to the documents. True, and no
// help in deciding. Each asks for the words around it too, because a product
// can have findings, reviews, plans and contracts of its own.
const BOOKKEEPING = [
  re('\\bfinding #?(?:\\d+|', 'one|two|three|four|five|six|seven|eight|nine|ten)\\b'),
  /\bfindings #?\d+(?:,| and| to|-)/i,
  /\b(?:changed|raised|found|asked for|decided|refused|settled|required|flagged|suggested) (?:by|in|after) (?:the |an? )?(?:[\w-]+ )?review(?:er)?\b/i,
  /\bthe security review\b/i,
  /\b(?:needs?|requires?|means|with|without|makes?) (?:(?:no|an?|any|the) )?(?:[\w-]+ )?(?:plan|spec|contract) (?:change|revision)s?\b/i,
  /\bno changes? to the (?:plan|spec|contract)\b/i,
  /\breopens? the (?:[\w-]+ )*(?:plan|spec|contract|change)\b/i,
];
const VAGUE = /\b(?:sometimes|occasionally|regularly|periodically|frequently|often|eventually|for a while|from time to time|now and then|every so often|once in a while)\b/i;
const RUNS_OUT = /\b(?:expir(?:es?|ed|y|ing)|runs? out|times? out|timeouts?|lapses?|short-lived)\b/i;
// how long, how often or how much: a number with its unit, not any number ("3 roles")
const HOW_MUCH = re('\\b', NUM, '(?: (?:more|extra|other))? ?', UNIT, '\\b|\\b(?:once|twice|hourly|daily|nightly|weekly|monthly|yearly|never)\\b|\\b(?:every|each|per|an?) (?:[\\w-]+ )?(?:second|minute|hour|day|night|week|month|quarter|year|time|visit|request|call|save|click|sign-in)\\b|[$\u20ac\u00a3]\\d|\\d ?%');
const NOTHING = /^(?:none|nothing|no costs?|n\/a|-)(?: (?:really|much|at all))?\.?$/i;

const bare = (s) => s.replace(/`[^`]*`|\{[^{}]*\}/g, 'x'); // names in code or references aren't the writer's words
const words = (s) => bare(s).split(/\s+/).filter(Boolean).length;

// What is wrong with how a choice is said, as lines that say how to put it
// right. `body`: its own sentence. `bodyIs`: the field it is in, when that isn't
// `text`: a record of what was decided, which has to be complete, so its
// length isn't checked. It can't tell whether a cost was left out: that
// takes a reader (the attention rater).
export function tradeoffProblems(body, t, { bodyIs = 'text' } = {}) {
  const out = missingParts(t).map((part) => `${part} is missing`);
  const parts = [[bodyIs, said(body)], ...PARTS.map(([part, , of]) => [part, of(t)])].filter(([, s]) => s);
  for (const [part, s] of parts) {
    const own = bare(s);
    if (words(s) > LIMITS[part]) out.push(`${part} has ${words(s)} words, over ${LIMITS[part]}: keep what helps decide`);
    for (const pattern of BOOKKEEPING) {
      const m = pattern.exec(own);
      if (m) out.push(`${part} says "${m[0]}": where a choice came from, or what it does to the documents, doesn't help decide it`);
    }
    if (part.endsWith('costs')) {
      if (NOTHING.test(own)) out.push(`${part} says only "${s}": say why it costs nothing`);
      const m = VAGUE.exec(own);
      if (m && !HOW_MUCH.test(own)) out.push(`${part} says "${m[0]}": say how often, or how much`);
    }
  }
  // each side on its own: the alternative's hour says nothing about this choice's
  for (const [side, list] of [['it', parts.filter(([p]) => !p.startsWith('alternative'))], ['the alternative', parts.filter(([p]) => p.startsWith('alternative'))]]) {
    const all = list.map(([, s]) => bare(s)).join(' ');
    const m = RUNS_OUT.exec(all);
    if (m && !HOW_MUCH.test(all)) out.push(`${side} says "${m[0]}" and never after how long, or how often`);
  }
  return out;
}

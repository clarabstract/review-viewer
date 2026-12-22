// A stand-in for the attention-rater skill (its rule and calibration-log
// modules), so the package's tests don't depend on where that skill lives.
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

export const CORRECTABLE = ['decided', 'impact', 'leverage'];

// Not the real rule: decided yes skips, high impact reviews, low leverage skips, else maybe.
export function rate(factors, { specialist = null, specialistCantDecide = false } = {}) {
  const v = (k) => (factors[k] && typeof factors[k] === 'object' ? factors[k].value : factors[k]);
  const route = specialist && !specialistCantDecide ? `specialist:${specialist}` : 'reviewer';
  if (v('decided') === 'yes') return { level: 'skip', route, step: 1 };
  return { level: v('impact') === 'high' ? 'review' : v('leverage') === 'low' ? 'skip' : 'maybe', route, step: 4 };
}

export const correctionEntry = ({ date = '2026-12-04', scope, skill, item, factor, from, to, why, level }) => ({ date, scope, skill, item, kind: 'correction', factor, from, to, why, level });
export const logPath = ({ reviewersRoot, reviewer }) => path.join(reviewersRoot, reviewer, 'calibration.jsonl');
export function appendEntries(file, entries) {
  if (!entries.length) return 0;
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, entries.map((e) => JSON.stringify(e) + '\n').join(''));
  return entries.length;
}

export const fakeRater = { rate, log: { CORRECTABLE, correctionEntry, logPath, appendEntries } };

// A tiny ratings file for the stub's folder: the notes file ("doc") is rated,
// and so is something no longer on the page.
export const RATINGS = {
  version: 1, reviewer: 'stub-reviewer', skill: 'stub', scope: 'notes', rated: '2026-12-04',
  items: {
    doc: {
      factors: {
        decided: { value: 'no', origin: 'own', why: 'No decision recorded' },
        uncertainty: { value: 'low', why: 'Plain' },
        impact: { value: 'high', why: 'Everything reads it' },
        leverage: { value: 'high', why: 'The reviewer owns it' },
      },
      specialist: 'security',
      specialistReview: { specialist: 'security', outcome: 'cant-decide', why: 'Policy question', date: '2026-12-03' },
      level: 'review', route: 'reviewer', step: 4,
    },
    gone: {
      factors: { decided: { value: 'yes', why: 'x' }, uncertainty: { value: 'low', why: 'x' }, impact: { value: 'low', why: 'x' }, leverage: { value: 'low', why: 'x' } },
      specialist: null, level: 'skip', route: 'reviewer', step: 1,
    },
  },
};

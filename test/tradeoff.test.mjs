import test from 'node:test';
import assert from 'node:assert/strict';
import { hasTradeoff, missingParts, readTradeoff, tradeoffFields, tradeoffProblems, tradeoffWording } from '../src/tradeoff.mjs';

const GOOD = {
  gets: 'Anyone who breaks into the page holds your access for an hour at most.',
  costs: 'About one click an hour while you work. Nothing you typed is lost.',
  alternative: { text: 'The page renews your sign-in by itself.', gets: 'You sign in once a day.', costs: 'A break-in lasts until you sign out, on the page that holds every role.' },
};
const BODY = 'When your sign-in runs out, the page asks you to sign in again in a small window.';
const problems = (over = {}, body = BODY) => tradeoffProblems(body, readTradeoff({ ...GOOD, ...over })).join('\n');

test('a choice said in full has nothing wrong, and is drawn in order', () => {
  assert.equal(problems(), '');
  const t = readTradeoff(GOOD);
  assert.deepEqual(tradeoffFields(t).map((f) => f.label), ['You get', 'It costs you', 'Closest alternative', 'With that, you\u2019d get', 'It would cost you']);
  assert.equal(tradeoffWording(t).length, 5);
});

test('an older choice keeps its plain alternative, and has no tradeoff', () => {
  const t = readTradeoff({ alternative: 'Let the page renew by itself.' });
  assert.equal(hasTradeoff(t), false);
  assert.deepEqual(tradeoffFields(t), [{ label: 'Closest alternative', value: 'Let the page renew by itself.' }]);
  assert.deepEqual(missingParts(t), ['gets', 'costs', 'alternative.gets', 'alternative.costs']);
});

test('a choice made of bookkeeping is refused', () => {
  const body = 'When your sign-in runs out, the page offers "Sign in again" in a small window and stays loaded. This is finding 5, changed by the security review. It works with the other change as written, and needs no plan change. The finding asked for a token kept in the page, which was refused because it would last longer than the page does.';
  const p = problems({}, body);
  assert.match(p, /text has \d+ words/);
  assert.match(p, /"finding 5"/);
  assert.match(p, /security review"/);
  assert.match(p, /plan change"/);
});

test('something that runs out says how often; the alternative\u2019s number doesn\u2019t count for it', () => {
  assert.match(problems({ gets: 'A break-in is short.', costs: 'You have to sign in again.' }), /it says "runs out" and never after how long/);
  assert.equal(problems({ gets: 'A break-in is short.', costs: 'You sign in again every hour.' }), '');
});

test('a vague or empty cost is refused', () => {
  assert.match(problems({ costs: 'You are asked regularly.' }), /costs says "regularly"/);
  assert.match(problems({ costs: 'None.' }), /say why it costs nothing/);
  assert.match(problems({ costs: undefined }), /^costs is missing/);
});

test('names in code and references are not read as words of the choice', () => {
  assert.equal(problems({}, 'The page keeps `finding 5` and {requirements.reviews.security review}, once an hour.'), '');
});

test('a product\u2019s own reviews, plans, contracts and numbers are left alone', () => {
  for (const ok of [
    'The code review page groups changes by file.', 'People are emailed when their contract changes.', 'If the free plan changes, sign-ins stop.',
    'Upgrading updates the plan at once.', 'The page shows findings 20 at a time.', 'You wait for a code review before each release.',
    'The link expires after one hour.', 'The code expires after fifteen minutes.', 'The invite expires after one week.', 'The key expires after 90 days.',
  ]) assert.equal(problems({ gets: 'It is simple.', costs: 'You see one more screen.' }, ok), '', ok);
  assert.equal(problems({ costs: 'It sometimes needs a few minutes of work.' }), '');
});

test('the same said of this review is caught, and a number that measures nothing doesn\u2019t count', () => {
  for (const bad of ['As finding nine asked.', 'It needs no plan revision.', 'No change to the plan is needed.', 'It was changed by the UX review.', 'See findings 5 and 6.', 'It reopens the shared apps change.']) assert.match(problems({}, bad), /doesn't help decide it/, bad);
  assert.match(problems({ gets: 'One page for all 3 roles.', costs: 'You sign in again.' }, 'Your sign-in expires.'), /never after how long/);
  assert.match(problems({ gets: 'It is safer.', costs: 'You sign in again.' }, 'Your session is short-lived.'), /never after how long/);
  assert.match(problems({ costs: 'You are asked regularly on each of 2 pages.' }), /regularly/);
  assert.match(problems({ costs: 'None really.' }), /say why it costs nothing/);
});

test('a complete record of what was decided can be long, and is named for what it is', () => {
  const p = tradeoffProblems(`As finding 5 asked. ${'word '.repeat(80)}`, readTradeoff(GOOD), { bodyIs: 'added' });
  assert.equal(p.length, 1);
  assert.match(p[0], /^added says "finding 5"/);
});

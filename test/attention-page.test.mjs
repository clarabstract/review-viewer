// The level pill and factor popup on the page (src/ui/Attention.jsx, in the
// browser bundle), in jsdom against a stand-in GraphQL server (the real schema
// and resolvers over the test's own state and commands): its event stream
// sends each new state, and setFactor, findDecision and sayDecision go to the
// commands the test gives it.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { CommandError } from '../src/command-error.mjs';
import { renderDoc } from '../src/review-doc.mjs';
import { isGraphql, standInGraphql } from './stand-in-graphql.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';
import { markdown } from '../src/markdown.mjs';

const windows = [];
after(() => { for (const w of windows) w.close(); });

const f = (value, why) => ({ value, why });
const ITEM = {
  ref: 'parts.runner', level: 'review', page: 'high', route: 'reviewer', rated: { level: 'review', route: 'reviewer' }, corrections: null, decision: null,
  factors: { decided: f('no', 'Not settled'), uncertainty: f('medium', 'A guess'), impact: f('high', 'All use it'), leverage: f('high', 'Your call') },
};
const note = (key, about) => ({ id: `note:${key}`, kind: 'choice', title: 'Choice', dom: key, target: { note: key }, accepts: ['verdict'], levelMark: 'Look', ...(about ? { about } : {}) });
const DOC = {
  title: 'Parts',
  sections: [
    { key: 'parts', title: 'Parts', blocks: [{ block: 'items', items: [
      { id: 'parts.runner', kind: 'part', title: 'runner', dom: 'runner', target: { on: 'parts.runner' }, accepts: ['comment'], levelMark: 'Look' },
      note('about-runner', 'parts.runner'), note('about-other', 'parts.other'), note('on-nothing'),
    ] }] },
    // each shown again, and named in prose, which previews it
    { key: 'again', title: 'Again', blocks: [{ block: 'prose', text: '{parts.runner} and {note:about-runner}.' }, { block: 'items', items: [{ ref: 'parts.runner', compact: true }, { ref: 'note:about-runner' }] }] },
  ],
};
const QUESTION = { id: 'q1', kind: 'find-decision', on: 'parts.runner', text: 'Where did I say it?', status: 'open' };

// `commands`: what the server's setFactor, findDecision, sayDecision and actOnProposal do, over the page's state ({ attention }).
async function page(attention = { canCorrect: true, correctable: ['decided', 'impact', 'leverage'], items: { 'on:parts.runner': ITEM } }, commands = {}, shown = DOC) {
  const calls = [];
  const current = { attention: attention && structuredClone(attention), questions: [] };
  const state = () => ({ version: 'v1', attention: current.attention, questions: current.questions });
  const done = (name, fallback) => (...args) => {
    calls.push([name, ...args]);
    return (commands[name] || fallback)(current, ...args);
  };
  const gql = standInGraphql(state, {
    commands: {
      setFactor: done('setFactor', (_, { target, factor, value }) => ({ entry: { on: target.slice(3), factors: { [factor]: value } } })),
      findDecision: done('findDecision', (_, target) => ({ question: QUESTION, on: target })),
      sayDecision: done('sayDecision', (_, target) => ({ on: target.slice(3), decision: { quote: 'x' } })),
      actOnProposal: done('actOnProposal', () => ({ question: QUESTION })),
    },
    views: { answer: (e) => e, question: (q) => q },
  });
  const fetch = async (url, opts = {}) => {
    if (isGraphql(url)) return gql.answer(opts);
    throw new Error(`the page asked for ${new URL(url, 'http://127.0.0.1:1/').pathname}: everything goes through GraphQL`);
  };
  const { w: window, d: doc, errors } = loadPage(renderDoc(shown), { fetch, before: (w) => { w.REVIEW_SERVER = { error: false }; } });
  windows.push(window);
  await waitFor(() => doc.querySelector('.ia-panel'), { message: 'the first state was never drawn' });
  assert.deepEqual(errors, []);
  return {
    doc, calls, window, current,
    again: async () => { gql.push(); await settle(30); },
    at: (id) => doc.querySelector(`[data-target="${id}"]`),
    pop: () => doc.querySelector('.rv-att-pop'),
  };
}

test('a rated item: the pill opens the factors, and the page\'s own mark is not shown beside it', async () => {
  const p = await page();
  const a = p.at('on:parts.runner');
  assert.equal(a.querySelector('[data-level-mark]'), null);
  a.querySelector('.rv-att-pill').click();
  await settle();
  for (const { why } of Object.values(ITEM.factors)) assert.ok(p.pop().textContent.includes(why), why);
  assert.equal(p.pop().querySelectorAll('select').length, 3, 'uncertainty is shown, not editable');
  a.querySelector('.rv-att-pill').click();
  await settle();
  assert.equal(p.pop(), null);
});

test('the popup says whether the specialist has reviewed, needs approval, or is done', async () => {
  for (const [specialistState, text, chip] of [
    [{ state: 'waiting', specialist: 'security' }, /The security specialist hasn’t reviewed this yet/, 'Specialist: security'],
    [{ state: 'needs-approval', specialist: 'security', decision: 'No off switch', date: '2026-12-09' }, /has reviewed this \(2026-12-09\)\. Their decision is waiting for your approval\.Their decision: No off switch/, 'Needs your approval'],
    [{ state: 'cant-decide', specialist: 'security', why: 'Policy question' }, /couldn’t decide, so it’s yours to decide\.Policy question/, 'Specialist: security'],
    [{ state: 'decided', specialist: 'security' }, /reviewed and decided this\. Nothing to approve/, 'Specialist: security'],
    [{ state: 'agreed', specialist: 'security' }, /agrees with your decision/, 'Specialist: security'],
  ]) {
    const p = await page({ canCorrect: false, correctable: [], items: { 'on:parts.runner': { ...ITEM, route: 'specialist:security', specialistState } } });
    p.at('on:parts.runner').querySelector('.rv-att-pill').click();
  await settle();
    assert.match(p.pop().textContent, text);
    assert.equal(p.pop().querySelector('.rv-att-route').textContent, chip);
  }
});

test('a mixed item: the popup asks only what is left, and gives the specialist\'s part as decided', async () => {
  const specialistState = { state: 'cant-decide', specialist: 'security', decision: 'Only the owner may cancel', why: 'How late may people cancel?', date: '2026-12-09' };
  for (const [level, rest] of [['review', 'The rest is yours to decide:'], ['skip', 'The rest is rated Skip, so it goes ahead as it is:']]) {
    const p = await page({ canCorrect: false, correctable: [], items: { 'on:parts.runner': { ...ITEM, level, specialistState } } });
    p.at('on:parts.runner').querySelector('.rv-att-pill').click();
    await settle();
    assert.equal(p.pop().querySelector('[data-specialist-state]').textContent, rest);
    assert.equal(p.pop().querySelector('.rv-att-ask').textContent, 'How late may people cancel?');
    assert.match(p.pop().textContent, /Already decided by the security specialist \(2026-12-09\), nothing to approve: Only the owner may cancel/);
    assert.doesNotMatch(p.pop().textContent, /couldn’t decide|Their decision/);
  }
});

test('a Skip out of date is not labelled Skip: the pill and the popup say so', async () => {
  const p = await page({ canCorrect: false, correctable: [], items: { 'on:parts.runner': { ...ITEM, level: 'maybe', page: 'normal', rated: { level: 'skip', route: 'reviewer' }, outdated: true } } });
  const pill = p.at('on:parts.runner').querySelector('.rv-att-pill');
  assert.equal(pill.textContent, 'Maybe, rating out of date');
  assert.equal(p.at('on:parts.runner').getAttribute('data-attention'), 'normal');
  pill.click();
  await settle();
  assert.match(p.pop().querySelector('[data-rating-outdated]').textContent, /was Skip before its words changed/);
  assert.doesNotMatch(p.pop().textContent, /before your corrections/);
});

test('a rating that changes draws the maps again: the box, its mark and the key', async () => {
  const diagram = { kind: 'map', layers: [[{ id: 'parts.runner', shape: 'build', level: 'normal' }]], conns: [], legend: { build: 'new', high: 'rated Look', low: 'rated Skip' } };
  const map = { key: 'map', title: 'Map', blocks: [{ block: 'diagram', diagram }] };
  const p = await page(undefined, {}, { ...DOC, sections: [map, ...DOC.sections] });
  const box = () => p.doc.querySelector('.diagram a.box').getAttribute('class');
  const key = () => [...p.doc.querySelectorAll('.legend li')].map((li) => li.lastChild.textContent);
  for (const [level, cls, mark, words] of [['high', 'box lvl-high', '.high-flag', 'rated Look'], ['low', 'box lvl-low', '.skip-mark', 'rated Skip']]) {
    p.current.attention.items['on:parts.runner'].page = level;
    await p.again();
    await waitFor(() => box() === cls, { message: `the box was never drawn ${level}` });
    assert.equal(p.doc.querySelectorAll(`.diagram ${mark}`).length, 1);
    assert.deepEqual(key(), ['new', words]);
  }
});

test('a note marked Look: the mark is a button that opens, and corrects, the rating of the item it is about', async () => {
  const p = await page();
  const b = p.at('note:about-runner').querySelector('[data-level-mark]');
  assert.equal(b.tagName, 'BUTTON');
  assert.equal(b.textContent, 'Look');
  b.click();
  await settle();
  assert.match(p.pop().textContent, /the rater hasn’t rated it\. It is about runner, rated below/);
  assert.ok(p.pop().textContent.includes('All use it'));
  const impact = p.pop().querySelector('select[aria-label="Impact"]');
  impact.value = 'low';
  impact.dispatchEvent(new p.window.Event('change', { bubbles: true }));
  assert.deepEqual(p.calls, [['setFactor', { target: 'on:parts.runner', factor: 'impact', value: 'low', seen: 'v1' }]]);
});

test('a marked note with no rating behind it says so, with or without a ratings file, and survives new state', async () => {
  for (const p of [await page(), await page(null)]) {
    for (const id of ['note:about-other', 'note:on-nothing']) {
      p.at(id).querySelector('[data-level-mark]').click();
  await settle();
      await p.again();
      assert.match(p.pop().textContent, /no factors to show/, id);
      p.doc.body.click();
  await settle();
      assert.equal(p.pop(), null);
    }
  }
});

test('pills and marks where an item is shown again, and in a preview, work too', async () => {
  const p = await page();
  for (const [id, sel] of [['on:parts.runner', '.rv-att-pill'], ['note:about-runner', '[data-level-mark]']]) {
    const works = async (el, where) => {
      el.querySelector(sel).click();
  await settle();
      assert.ok(p.pop()?.textContent.includes('All use it'), `${id} in ${where}`);
      p.doc.body.click();
  await settle();
      assert.equal(p.pop(), null);
    };
    await works(p.doc.querySelector(`.doc-occurrence[data-target="${id}"]`), 'another list');
    const dom = p.at(id).id;
    p.doc.querySelector(`main p a.ref[href="#${dom}"]`).focus();
    await settle();
    await works(p.doc.querySelector(`[data-preview] [data-target="${id}"]`), 'the preview');
  }
});

test('a page reloaded without the rating shows its own mark again', async () => {
  const p = await page(null);
  assert.equal(p.at('on:parts.runner').querySelector('[data-level-mark]').textContent, 'Look');
  assert.equal(p.doc.querySelector('.rv-att-pill'), null);
});

test('a saved correction re-rates the pill and the popup; a refused one says why beside the factor', async () => {
  const p = await page(undefined, {
    setFactor: (now, { target, factor, value }) => {
      if (value !== 'low') throw new CommandError('CONFLICT', 'It changed');
      now.attention.items[target] = { ...ITEM, level: 'skip', page: 'low', route: 'reviewer', step: 4, corrections: { [factor]: value } };
      return { entry: { on: target.slice(3), factors: { [factor]: value } } };
    },
  });
  const pill = p.at('on:parts.runner').querySelector('.rv-att-pill');
  pill.click();
  await settle();
  const pick = async (label, value) => {
    const s = p.pop().querySelector(`select[aria-label="${label}"]`);
    s.value = value;
    s.dispatchEvent(new p.window.Event('change', { bubbles: true }));
    await until();
  };
  let until = () => waitFor(() => pill.textContent === 'Skip', { message: 'the pill never changed' });
  await pick('Impact', 'low');
  assert.equal(pill.textContent, 'Skip');
  assert.equal(pill.getAttribute('data-level'), 'skip');
  assert.equal(p.at('on:parts.runner').getAttribute('data-attention'), 'low');
  assert.match(p.pop().textContent, /^Skip Reviewer rated Look before your corrections/);
  assert.match(p.pop().textContent, /low corrected from high/);
  until = () => waitFor(() => p.pop().querySelectorAll('.rv-att-status')[3]?.textContent.startsWith(' Not saved'), { message: 'the refusal was never said' });
  await pick('Reviewer leverage', 'medium');
  assert.match(p.pop().querySelectorAll('.rv-att-status')[3].textContent, /^ Not saved: /);
});

test('already decided set to yes asks where it was said, and Never mind puts the panel away', async () => {
  const p = await page();
  p.at('on:parts.runner').querySelector('.rv-att-pill').click();
  await settle();
  const s = p.pop().querySelector('select[aria-label="Already decided"]');
  s.value = 'yes';
  s.dispatchEvent(new p.window.Event('change', { bubbles: true }));
  await waitFor(() => p.pop().querySelector('.rv-att-find'), { message: 'the question was never asked' });
  assert.equal(p.calls.length, 1);
  const [[name, target, hint, key]] = p.calls;
  assert.deepEqual([name, target, hint], ['findDecision', 'on:parts.runner', '']);
  assert.match(key, /^[\w-]{16,}$/, 'with a key, so a repeat of it asks once');
  const find = p.pop().querySelector('.rv-att-find');
  assert.equal(find.getAttribute('aria-label'), 'Where you decided it');
  assert.match(find.textContent, /You say you already decided this\.Asking where you said it…/);
  assert.equal(p.pop().querySelector('select[aria-label="Already decided"]').value, 'yes');
  [...find.querySelectorAll('button')].find((b) => /Never mind/.test(b.textContent)).click();
  await settle();
  await waitFor(() => !p.pop().querySelector('.rv-att-find'), { message: 'the panel never went' });
  assert.equal(p.pop().querySelector('.rv-att-find'), null);
  assert.equal(p.pop().querySelector('select[aria-label="Already decided"]').value, 'no');
});

const decide = async (p) => {
  p.at('on:parts.runner').querySelector('.rv-att-pill').click();
  await settle();
  const s = p.pop().querySelector('select[aria-label="Already decided"]');
  s.value = 'yes';
  s.dispatchEvent(new p.window.Event('change', { bubbles: true }));
  await waitFor(() => p.pop().querySelector('.rv-att-find'), { message: 'the panel never showed' });
};

test('"corrected from" shows only beside a value that is saved: not while already decided waits on finding where it was said', async () => {
  const corrected = { ...ITEM, factors: { ...ITEM.factors, decided: f('partly', 'Half of it') }, corrections: { decided: 'no' } };
  const p = await page({ canCorrect: true, correctable: ['decided', 'impact', 'leverage'], items: { 'on:parts.runner': corrected } });
  p.at('on:parts.runner').querySelector('.rv-att-pill').click();
  await settle();
  assert.match(p.pop().textContent, /no corrected from partly/);
  const s = p.pop().querySelector('select[aria-label="Already decided"]');
  s.value = 'yes';
  s.dispatchEvent(new p.window.Event('change', { bubbles: true }));
  await waitFor(() => p.pop().querySelector('.rv-att-find'), { message: 'the question was never asked' });
  assert.equal(p.pop().querySelector('select[aria-label="Already decided"]').value, 'yes');
  assert.doesNotMatch(p.pop().textContent, /corrected from/, 'nothing is saved yet');
});

test('the decision typed in the panel is saved, and the popup then shows it as decided', async () => {
  const p = await page(undefined, {
    sayDecision: (now, target, text) => {
      now.attention.items[target] = { ...ITEM, decision: { quote: text, how: 'typed', date: '2026-12-13' } };
      return { on: target.slice(3), decision: { quote: text } };
    },
  });
  await decide(p);
  const box = p.pop().querySelector('textarea[aria-label="The decision, in your words"]');
  // typed as a person types: React's setter, then an input event
  Object.getOwnPropertyDescriptor(p.window.HTMLTextAreaElement.prototype, 'value').set.call(box, 'Use the runner as is');
  box.dispatchEvent(new p.window.Event('input', { bubbles: true }));
  [...p.pop().querySelectorAll('button')].find((b) => b.textContent === 'Save as decided').click();
  await settle();
  await waitFor(() => !p.pop().querySelector('.rv-att-find'), { message: 'the panel never went' });
  assert.deepEqual(p.calls.filter(([n]) => n === 'sayDecision'), [['sayDecision', 'on:parts.runner', 'Use the runner as is', 'v1']]);
  assert.match(p.pop().textContent, /You decided it, in your words here, 2026-12-13:Use the runner as is/);
});

test('a found quote is taken with That\'s it, and a refused save says why in the panel', async () => {
  const p = await page(undefined, { actOnProposal: () => { throw new CommandError('CONFLICT', 'It changed'); } });
  p.current.questions.push({
    ...QUESTION, status: 'answered', replyTree: markdown('Found it'),
    proposalView: { fp: 'f1', kind: 'decision', status: 'open', target: 'on:parts.runner', fields: { quote: 'Keep the runner', date: '2026-12-01' }, recorded: {}, elsewhere: false },
  });
  await p.again();
  await decide(p);
  assert.match(p.pop().querySelector('.rv-att-find').textContent, /Found what may be your words, from 2026-12-01:Keep the runner/);
  [...p.pop().querySelectorAll('button')].find((b) => /That’s it/.test(b.textContent)).click();
  await settle();
  await waitFor(() => /Not saved: It changed/.test(p.pop().querySelector('.rv-att-find').textContent), { message: 'the refusal was never said' });
  assert.deepEqual(p.calls.filter(([n]) => n === 'actOnProposal'), [['actOnProposal', { question: 'q1', action: 'use', fp: 'f1', seen: 'v1' }]]);
});

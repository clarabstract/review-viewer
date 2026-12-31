// Where everything on a page stands (src/select-review.mjs): each rule of
// state, what is left to decide and in what order, the counts over any set of
// targets, and, for every kind of page, that the document renderDoc puts in the page
// (src/document-data.mjs) is enough to say it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { documentIn, partsOf, withDocument } from '../src/document-data.mjs';
import { docTargets, renderDoc } from '../src/review-doc.mjs';
import { reviewedNow, selectReview } from '../src/select-review.mjs';

const select = (document, answers = [], attention = null) => selectReview(document, { answers: current(answers), attention });
// as the server sends them when everything on record still holds (finding-records.mjs)
const current = (answers) => answers.map((a) => ({ outdated: [], ...a }));
const stateOf = (document, id, answers, attention) => select(document, answers, attention).get(id).state;
const rowsOf = (s) => s.rows.map((r) => r.id);

// ---- Notes ---------------------------------------------------------------

test('a note is decided by a verdict, an answer or an outcome; a comment leaves it open', () => {
  const d = { notes: [{ note: 'n' }] };
  assert.equal(stateOf(d, 'note:n'), 'open');
  assert.equal(stateOf(d, 'note:n', [{ note: 'n', comment: 'hm' }]), 'open');
  for (const a of [{ verdict: 'accept' }, { verdict: 'overrule' }, { answer: 'yes' }, { outcome: 'done' }]) assert.equal(stateOf(d, 'note:n', [{ note: 'n', ...a }]), 'decided');
});

test('a note that takes neither a verdict nor an answer is never left to decide, whatever its rating', () => {
  for (const n of [{ asks: false }, { accepts: ['comment'] }]) for (const level of ['high', 'normal', 'low']) {
    const s = select({ notes: [{ note: 'n', level, ...n }] });
    assert.deepEqual([s.get('note:n').state, s.left, s.count(['note:n']).total], ['skip', 0, 0]);
  }
  assert.equal(stateOf({ notes: [{ note: 'n', accepts: ['answer', 'comment'] }] }, 'note:n'), 'open');
});

test('an accept on a note reworded since is open again while it is rated Look or not rated, and stands when it is rated Maybe or Skip', () => {
  const at = (level, a) => { const t = select({ notes: [{ note: 'n', level }] }, [{ note: 'n', outdated: ['verdict'], ...a }]).get('note:n'); return [t.state, t.because]; };
  for (const level of ['high', 'normal']) assert.deepEqual(at(level, { verdict: 'accept' }), ['open', 'reworded']);
  assert.deepEqual(at('low', { verdict: 'accept' }), ['decided', undefined]);
  assert.deepEqual(at('high', { verdict: 'overrule' }), ['decided', undefined], 'an overrule asked for the change');
  assert.deepEqual(at('high', { verdict: 'accept', outcome: 'done as you said' }), ['open', 'reworded'], 'what was done went further than what was accepted');
  assert.deepEqual(at('high', { outcome: 'done', outdated: [] }), ['decided', undefined]);
  const rated = (page) => { const t = select({ notes: [{ note: 'n' }] }, [{ note: 'n', outdated: ['verdict'], verdict: 'accept' }], { items: [{ target: 'note:n', page }] }).get('note:n'); return [t.state, t.because]; };
  assert.deepEqual(['high', 'normal', 'low'].map(rated), [['open', 'reworded'], ['decided', undefined], ['decided', undefined]]);
});

test('a note rated Skip and undecided is neither open nor left, nor counted; decided, it counts as decided', () => {
  const d = { notes: [{ note: 'a', level: 'low' }, { note: 'b', level: 'normal' }] };
  const before = select(d);
  assert.deepEqual([before.get('note:a').state, before.get('note:a').done, before.left, before.total], ['skip', true, 1, 1]);
  assert.deepEqual(before.count(['note:a', 'note:b']), { open: 1, total: 1 });
  const after = select(d, [{ note: 'a', verdict: 'overrule' }]);
  assert.deepEqual([after.get('note:a').state, after.left, after.total], ['decided', 1, 2]);
  assert.deepEqual(after.count(['note:a', 'note:b']), { open: 1, total: 2 });
});

test('only a note rated Look, or not rated, is left to decide; one rated Maybe goes ahead like Skip, unless a specialist left it to the reviewer', () => {
  const d = { notes: ['look', 'maybe', 'skip', 'unrated'].map((note) => ({ note, level: 'normal' })), cards: [{ target: 'on:x', holds: ['note:maybe', 'note:skip'] }] };
  const att = (over = {}) => ({ items: [{ target: 'note:look', page: 'high' }, { target: 'note:maybe', page: 'normal', ...over }, { target: 'note:skip', page: 'low' }] });
  const s = select(d, [], att());
  assert.deepEqual(d.notes.map((n) => s.get(`note:${n.note}`).state), ['open', 'maybe', 'skip', 'open']);
  assert.deepEqual([rowsOf(s), s.total, s.count(d.notes.map((n) => `note:${n.note}`)), s.get('on:x').done], [['note:look', 'note:unrated'], 2, { open: 2, total: 2 }, true]);
  assert.equal(select(d, [], att({ outdated: true })).get('note:maybe').state, 'maybe', 'a Skip made of other words is for the agent to have rated again');
  assert.equal(stateOf(d, 'note:maybe', [{ note: 'maybe', verdict: 'overrule' }], att()), 'decided');
  const with_ = (specialistState, more) => stateOf(d, 'note:maybe', [], att({ specialistState, ...more }));
  assert.equal(with_({ state: 'needs-approval' }), 'open');
  assert.equal(with_({ state: 'cant-decide' }), 'open');
  assert.equal(with_({ state: 'cant-decide', decision: 'its part' }), 'maybe');
  assert.equal(with_({ state: 'decided' }), 'maybe');
  const waiting = select(d, [], att({ specialistState: { state: 'waiting', specialist: 'security' } }));
  assert.deepEqual([waiting.get('note:maybe').state, waiting.get('note:maybe').specialist, waiting.get('note:skip').specialist], ['maybe', 'security', undefined], 'it says who it waits for');
  assert.equal(with_(null, { holds: 'x' }), 'open');
});

test('a target counts once, however many rows of a list name it or times the document declares it', () => {
  const d = {
    notes: [{ note: 'a' }, { note: 'a' }, { note: 'b' }],
    items: [{ on: 'r', level: 'high', casesCount: 2 }, { on: 'r', level: 'high', casesCount: 2 }],
    findings: [{ finding: 'f' }, { finding: 'f' }],
  };
  const s = select(d);
  assert.deepEqual(s.count(['note:a', 'note:a', 'note:b']), { open: 2, total: 2 });
  assert.deepEqual(rowsOf(s).sort(), ['finding:f', 'note:a', 'note:b', 'on:r']);
  assert.equal(s.left, 4);
  assert.equal(s.total, 4);
});

test('a target the page doesn\'t have is left out of both counts', () => {
  const s = select({ notes: [{ note: 'a' }] });
  assert.deepEqual(s.count(['note:a', 'on:gone']), { open: 1, total: 1 });
});

// ---- Cases ---------------------------------------------------------------

test('cases wait for a tick only on an item rated Look that has some; a tick made before they changed counts as none', () => {
  const d = { items: [{ on: 'r', level: 'high', casesCount: 2 }, { on: 'none', level: 'high', casesCount: 0 }, { on: 'no-tick', level: 'high', casesCount: null }, { on: 'm', level: 'normal', casesCount: 2 }, { on: 'unrated', level: null, casesCount: 2 }] };
  const s = select(d);
  assert.deepEqual(rowsOf(s), ['on:r']);
  assert.deepEqual(s.get('on:r'), { state: 'open', level: 'high', needsCases: true, listId: null, done: false });
  for (const on of ['none', 'no-tick', 'm', 'unrated']) assert.deepEqual([s.get(`on:${on}`).needsCases, s.get(`on:${on}`).state, s.get(`on:${on}`).done], [false, 'decided', true], on);
  assert.equal(select(d, [{ on: 'r', cases: 'reviewed' }]).left, 0);
  for (const casesChanged of ['changed', 'unrecorded']) {
    const again = select(d, [{ on: 'r', cases: 'reviewed', casesChanged }]);
    assert.equal(again.left, 1);
    assert.equal(again.rows[0].again, true);
  }
  assert.equal(select(d, [{ on: 'r', comment: 'x', missing: ['y'] }]).left, 1);
  assert.equal(reviewedNow({ cases: 'reviewed' }), true);
  assert.equal(reviewedNow({ cases: 'reviewed', casesChanged: 'changed' }), false);
  assert.equal(reviewedNow(undefined), false);
});

// ---- Findings and their lists --------------------------------------------

const LISTS = {
  walkthrough: [{ at: 'one' }, { at: 'two' }, { at: 'story' }],
  findings: [{ finding: 'a', listId: 'at:one' }, { finding: 'b', listId: 'at:one' }, { finding: 'c', listId: 'at:two' }],
};

test('a finding is finished only by an outcome whose status is fixed or moot, never by its text', () => {
  const of = (a) => stateOf(LISTS, 'finding:a', [{ finding: 'a', ...a }]);
  assert.equal(of({ outcome: 'The option went.', status: 'moot' }), 'moot');
  for (const a of [{ outcome: 'Not fixed. You decide.', status: 'not-fixed' }, { outcome: 'Fixed: the constructors are declared.' }, { outcome: 'Moot: the option went.' }, { status: 'fixed' }, {}]) assert.equal(of(a), 'open');
  // dismissed, it is the reviewer's, whatever the outcome says
  assert.equal(of({ outcome: 'Fixed.', status: 'fixed', verdict: 'overrule' }), 'decided');
  assert.equal(stateOf(LISTS, 'finding:a', [{ finding: 'a', outcome: 'x', status: 'fixed' }]), 'fixed');
  assert.equal(stateOf(LISTS, 'finding:a', [{ finding: 'a', outcome: 'x', status: 'not-fixed' }]), 'open');
});

test('a record the server hasn\'t judged against the findings doesn\'t count', () => {
  for (const a of [[{ finding: 'a', verdict: 'overrule' }], [{ finding: 'a', verdict: 'accept' }], [{ finding: 'a', outcome: 'x', status: 'fixed' }], [{ at: 'one', verdict: 'accept' }]]) assert.equal(selectReview(LISTS, { answers: a }).get('finding:a').state, 'open');
});

test('approving a list settles its own findings alone, and only accept approves it', () => {
  const s = select(LISTS, [{ at: 'one', verdict: 'accept' }]);
  assert.deepEqual(['a', 'b', 'c'].map((f) => s.get(`finding:${f}`).state), ['decided', 'decided', 'open']);
  assert.equal(s.get('finding:c').listId, 'at:two');
  assert.deepEqual(rowsOf(s), ['at:two']);
  assert.deepEqual(s.count(['finding:a', 'finding:b', 'finding:c']), { open: 1, total: 3 });
  for (const a of [{ verdict: 'overrule' }, { outcome: 'Looked at.' }, { comment: 'ok' }]) assert.deepEqual(rowsOf(select(LISTS, [{ at: 'one', ...a }])), ['at:one', 'at:two'], JSON.stringify(a));
});

test('a list is left once, with how many of its findings are open, and not at all when each is settled', () => {
  const s = select(LISTS, [{ finding: 'a', verdict: 'overrule' }]);
  assert.deepEqual(s.rows.map((r) => [r.kind, r.id, r.findings]), [['list', 'at:one', 1], ['list', 'at:two', 1]]);
  assert.deepEqual([s.left, s.total, s.get('at:one').state, s.get('at:story').state], [2, 2, 'open', 'decided']);
  const none = select(LISTS, [{ finding: 'a', verdict: 'overrule' }, { finding: 'b', outcome: 'x', status: 'moot' }, { finding: 'c', verdict: 'accept' }]);
  assert.equal(none.left, 0);
  assert.equal(none.get('at:one').state, 'decided');
  const finished = select(LISTS, ['a', 'b', 'c'].map((finding) => ({ finding, outcome: 'x', status: 'fixed' })));
  assert.equal(finished.total, 0, 'nothing there is the reviewer\'s to decide');
});

test('a finding in no list is left by itself, so the count and its card agree', () => {
  for (const listId of [null, undefined, 'at:gone']) {
    const d = { walkthrough: [{ at: 'one' }], findings: [{ finding: 'x', listId }] };
    const s = select(d);
    assert.deepEqual([rowsOf(s), s.left, s.total, s.get('finding:x').listId], [['finding:x'], 1, 1, null]);
    assert.equal(select(d, [{ at: 'one', verdict: 'accept' }]).left, 1);
    assert.equal(select(d, [{ finding: 'x', verdict: 'overrule' }]).left, 0);
  }
});

// ---- Levels, order and counts --------------------------------------------

test('a rating\'s level wins over the document\'s, as a list (GraphQL) and by id (the server)', () => {
  const d = { notes: [{ note: 'n', level: 'high' }], items: [{ on: 'r', level: 'normal', casesCount: 1 }] };
  for (const items of [[{ target: 'note:n', page: 'low' }, { target: 'on:r', page: 'high' }], { 'note:n': { page: 'low' }, 'on:r': { page: 'high' } }]) {
    const s = select(d, [], { items });
    assert.deepEqual([s.get('note:n').level, s.get('note:n').state, s.get('on:r').state], ['low', 'skip', 'open']);
  }
  assert.equal(select(d, [], { items: [{ target: 'note:n', page: null }] }).get('note:n').level, 'high');
});

test('the rows: lists, what is rated Look (notes, then cases), then the other notes by level, each in page order', () => {
  const s = select({
    ...LISTS,
    notes: [{ note: 'n1', level: 'normal' }, { note: 'h1', level: 'high' }, { note: 'u' }, { note: 'h2', level: 'high' }],
    items: [{ on: 'r1', level: 'high', casesCount: 1 }, { on: 'r2', level: 'high', casesCount: 3 }],
  });
  assert.deepEqual(rowsOf(s), ['at:one', 'at:two', 'note:h1', 'note:h2', 'on:r1', 'on:r2', 'note:n1', 'note:u']);
  assert.deepEqual([s.left, s.first, s.total], [8, 4, 8]);
});

test('an id the page doesn\'t have has nothing to decide', () => {
  const s = select({});
  assert.deepEqual(s.get('on:gone'), { state: 'decided', level: null, needsCases: false, listId: null, done: true });
  assert.deepEqual([s.left, s.total, s.rows, s.count(['on:gone'])], [0, 0, [], { open: 0, total: 0 }]);
});

test('an item is done when neither it nor anything it holds is open; one with no address goes by its element', () => {
  const d = {
    notes: [{ note: 'n', level: 'normal' }, { note: 'k', level: 'low' }],
    items: [{ on: 'outer' }, { on: 'other' }],
    cards: [{ target: 'on:outer', holds: ['note:n', 'note:k'] }, { target: 'on:other', holds: ['note:k'] }, { target: '#bare', holds: [] }, { target: '#around', holds: ['note:n'] }],
  };
  const done = (answers) => {
    const s = select(d, answers);
    return ['on:outer', 'on:other', '#bare', '#around', 'note:n'].map((id) => s.get(id).done);
  };
  assert.deepEqual(done(), [false, true, true, false, false]);
  assert.deepEqual(done([{ note: 'n', verdict: 'accept' }]), [true, true, true, true, true]);
  assert.equal(select(d).get('on:outer').state, 'decided', 'holding something open doesn\'t make it open');
});

test('it changes neither the document nor the review', () => {
  const freeze = (o) => {
    for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v);
    return Object.freeze(o);
  };
  const d = freeze(structuredClone({ ...LISTS, notes: [{ note: 'n' }], cards: [{ target: 'on:x', holds: ['note:n'] }] }));
  const r = freeze({ answers: [{ note: 'n', verdict: 'accept' }], attention: { items: [] } });
  assert.deepEqual(selectReview(d, r).targets, selectReview(d, r).targets);
});

// ---- From a document, for every kind of page -------------------------------

const choice = (key, level) => ({ id: `choice:${key}`, kind: 'provisional', title: key, level, target: { note: key } });
const finding = (key) => ({ id: `finding:${key}`, kind: 'finding', title: key, target: { finding: key } });
const part = (kind, key, over = {}) => ({ id: key, kind, title: key, target: { on: key }, ...over });
// as spec-component draws any contract: a list of findings, the choices to tick, the parts (some with a choice inside), and one with no address
const contract = (kicker, kind) => ({
  title: kicker, kicker, status: { text: 'Draft', draft: true },
  summaryLive: { targets: ['tick', 'skipped'], one: '{n} choice', many: '{n} choices' },
  sections: [
    { key: 'findings', title: 'Findings', accepts: ['verdict', 'comment'], blocks: [{ block: 'items', items: [finding('f1'), finding('f2')] }] },
    { key: 'choices', title: 'Choices', blocks: [{ block: 'items', group: 'level', items: [choice('tick', 'high'), choice('skipped', 'low')] }] },
    { key: 'parts', title: 'Parts', blocks: [{ block: 'items', items: [
      part(kind, 'main', { level: 'high', blocks: [{ block: 'items', items: [choice('inside', 'normal')] }] }),
      part(kind, 'shows', { blocks: [{ block: 'items', items: [{ ref: 'choice:tick' }] }] }),
      { id: 'plain', kind, title: 'plain', dom: 'plain' },
    ] }] },
  ],
});
const TICKS = ['cases', 'missing', 'comment'];
const PAGES = {
  plan: {
    title: 'Plan', kicker: 'Solution plan', status: { text: 'Approved' },
    topBlocks: [{ block: 'list', callout: true, title: 'Look at these first', count: 3, rows: [{ text: 'r', target: 'on:r', lines: [{ text: 'a line' }] }, { text: 'c' }, { text: 'n', target: 'note:n' }] }],
    sections: [
      { key: 'reference', title: 'Reference', blocks: [{ block: 'items', group: 'level', items: [
        part('requirement', 'r', { level: 'high', accepts: TICKS, cases: { count: 3 } }),
        part('requirement', 'r2', { level: 'low', accepts: TICKS, cases: { body: { items: [{ kind: 'case', steps: [] }, { kind: 'rule', items: [{ kind: 'case', steps: [] }] }] } } }),
        part('component', 'c', { level: 'high', blocks: [{ block: 'items', items: [{ ref: 'r', compact: true }, { id: 'note:n', kind: 'note', title: 'n', level: 'high', target: { note: 'n' } }] }] }),
      ] }] },
    ],
  },
  library: contract('Library contract', 'export'),
  service: contract('Service contract', 'operation'),
  script: contract('Script contract', 'command'),
  skill: contract('Skill contract', 'output'),
};
const documentFrom = (doc) => documentIn(renderDoc(doc, { bundle: '' })); // as the page carries it

for (const [kind, doc] of Object.entries(PAGES)) {
  test(`a ${kind} page carries what the selector needs, and the server's targets with it say the same`, () => {
    const document = documentFrom(doc);
    const parts = partsOf(document);
    assert.equal(document.kicker, doc.kicker);
    const own = select(parts);
    assert.deepEqual(select(withDocument(docTargets(doc), document)).targets, own.targets);
    // an adapter whose targets say less (the planner's items have no level or cases) is filled in from the page
    const bare = docTargets(doc);
    bare.items = bare.items.map(({ level, casesCount, ...i }) => i);
    assert.deepEqual(withDocument(bare, document).items.map((i) => [i.on, i.level, i.casesCount]), parts.items.map((i) => [i.on, i.level, i.casesCount]));
    if (kind === 'plan') {
      assert.deepEqual(rowsOf(own), ['note:n', 'on:r']);
      assert.deepEqual(parts.lists, [{ key: 'list-1', targets: ['on:r', 'note:n'] }]);
      assert.deepEqual(parts.items.map((i) => i.casesCount), [3, 2, null]);
      assert.deepEqual(document.status, { text: 'Approved' });
      assert.equal(own.get('on:c').done, false);
      const accepted = { note: 'n', verdict: 'accept' };
      assert.equal(select(parts, [accepted]).get('on:c').done, false, 'it shows a requirement again, which is still open');
      assert.equal(select(parts, [accepted, { on: 'r', cases: 'reviewed' }]).get('on:c').done, true);
    } else {
      assert.deepEqual(rowsOf(own), ['at:findings', 'note:tick', 'note:inside']);
      assert.deepEqual(parts.findings.map((f) => f.listId), ['at:findings', 'at:findings']);
      assert.deepEqual(own.count(parts.summaryLive.targets), { open: 1, total: 1 });
      assert.deepEqual(['on:main', 'on:shows', '#plain'].map((id) => own.get(id).done), [false, false, true]);
      assert.deepEqual(document.status, { text: 'Draft', draft: true });
    }
  });
}

test('a finding\'s list is the nearest part around it that takes a verdict: a block of its own, else the section', () => {
  const items = (key) => ({ block: 'items', items: [finding(key)] });
  const parts = partsOf(documentFrom({ title: 'x', sections: [
    { key: 's', title: 's', accepts: ['verdict'], blocks: [items('in-section'), { ...items('in-block'), target: 's.late', accepts: ['verdict', 'comment'] }] },
    { key: 'plain', title: 'plain', blocks: [items('in-none')] },
  ] }));
  assert.deepEqual(parts.findings.map((f) => [f.finding, f.listId]), [['in-section', 'at:s'], ['in-block', 'at:s.late'], ['in-none', null]]);
});

test('items that show each other again don\'t go round for ever, and text in the document can\'t end its data', () => {
  const document = documentFrom({ title: 'x', kicker: '</script><b>', sections: [{ key: 's', title: 's', blocks: [{ block: 'items', items: [
    part('part', 'a', { blocks: [{ block: 'items', items: [{ ref: 'b', compact: true }] }] }),
    part('part', 'b', { blocks: [{ block: 'items', items: [{ ref: 'a', compact: true }, choice('n', 'high')] }] }),
  ] }] }] });
  assert.equal(document.kicker, '</script><b>');
  assert.deepEqual(partsOf(document).cards, [{ target: 'on:a', holds: ['on:b', 'note:n'] }, { target: 'on:b', holds: ['on:a', 'note:n'] }]);
});

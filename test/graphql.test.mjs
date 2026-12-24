// The GraphQL API at /graphql, against the stub adapter: the review as the
// REST state has it, the commands writing what the REST routes write, error
// codes, and the defences the REST routes have (host, origin, content type,
// body size; there is no token) plus Yoga's defaults turned off.
import assert from 'node:assert/strict';
import { treeHtml } from './tree-html.mjs';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { GRAPHQL_MAX_BODY, reply, startServer } from '../src/review-server.mjs';
import { RATINGS } from './fake-rater.mjs';
import { query, subscribe } from './gql.mjs';
import stub from './stub-adapter.mjs';

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture');
const NO_SETTINGS = { REVIEW_VIEWER_SETTINGS: path.join(os.tmpdir(), 'review-viewer-gql-no-settings.json') };
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

function copyFixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-gql-'));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}

async function serve({ dir = copyFixture(), adapter = stub, ...opts } = {}) {
  const out = [];
  const log = [];
  const s = await startServer(dir, { adapter, watchFiles: false, reviewerEnv: NO_SETTINGS, out: (l) => out.push(l), log: (l) => log.push(l), ...opts });
  return { ...s, dir, out, log };
}

const yamlIn = (s, name) => parse(readFileSync(path.join(s.dir, 'review', name), 'utf8'));

// A raw request, so nothing fills in the Host or the content type.
function raw({ port, method = 'GET', path: p = '/graphql', headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: `127.0.0.1:${port}`, ...headers }, setHost: false }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

const REVIEW = `{ review {
  version build solution
  reviewer { id name seen { id value } }
  notes { note kind level on name dom }
  items { on type dom }
  walkthrough
  answers { target note verdict comment outcome outcomeTree }
  questions { id target text status answering wakeFailed }
  stale { answers { entry reason } questions { id reason } }
  attention { canCorrect }
  problems
} }`;

test('graphql: the review query has the notes, items, walkthrough and an empty reviewer', async () => {
  const s = await serve();
  try {
    const r = await query(s, REVIEW);
    assert.equal(r.status, 200);
    assert.equal(r.errors, null);
    const { review } = r.data;
    assert.deepEqual(review.notes.map((n) => n.note), ['first', 'second']);
    assert.deepEqual(review.walkthrough.map((w) => w.at), ['summary', 'all']);
    assert.ok(review.version && review.build);
    assert.deepEqual(review.reviewer, { id: '_', name: null, seen: [] });
    assert.deepEqual(review.answers, []);
    assert.deepEqual(review.stale, { answers: [], questions: [] });
  } finally {
    await s.close();
  }
});

test('graphql: answer writes answers.yaml, and the review shows it', async () => {
  const s = await serve();
  try {
    const r = await query(s, `mutation($input: AnswerInput!) { answer(input: $input) { target note verdict comment } }`, { input: { target: 'note:first', verdict: 'accept', comment: 'Fine' } });
    assert.equal(r.errors, null);
    assert.deepEqual(r.data.answer, { target: 'note:first', note: 'first', verdict: 'accept', comment: 'Fine' });
    assert.deepEqual(yamlIn(s, 'answers.yaml').answers, [{ note: 'first', verdict: 'accept', 'verdict-of': 'ZKTWaG-Fyb0pw-0S', comment: 'Fine' }]);
    const again = await query(s, '{ review { answers { target verdict } } }');
    assert.deepEqual(again.data.review.answers, [{ target: 'note:first', verdict: 'accept' }]);
    // an empty answer removes the entry
    const cleared = await query(s, `mutation { answer(input: { target: "note:first" }) { target verdict } }`);
    assert.deepEqual(cleared.data.answer, { target: 'note:first', verdict: null });
    assert.deepEqual(yamlIn(s, 'answers.yaml').answers, []);
  } finally {
    await s.close();
  }
});

test('graphql: a refused command says why, with BAD_INPUT or CONFLICT, and writes nothing', async () => {
  const s = await serve();
  try {
    const gone = await query(s, `mutation { answer(input: { target: "note:nope", verdict: "accept" }) { target } }`);
    assert.equal(gone.data, null);
    assert.equal(gone.errors[0].extensions.code, 'BAD_INPUT');
    assert.match(gone.errors[0].message, /nope/);
    const field = await query(s, `mutation { answer(input: { target: "note:first", answer: "x" }) { target } }`);
    assert.equal(field.errors[0].extensions.code, 'BAD_INPUT');
    assert.match(field.errors[0].message, /answer is not something/);
    const badTarget = await query(s, `mutation { answer(input: { target: "first", verdict: "accept" }) { target } }`);
    assert.equal(badTarget.errors[0].extensions.code, 'BAD_INPUT');
    const nobody = await query(s, `mutation { chooseReviewer(name: "sam") { reviewer } }`);
    assert.equal(nobody.errors[0].extensions.code, 'CONFLICT');
    assert.match(nobody.errors[0].message, /No reviewers folder/);
    assert.equal(existsSync(path.join(s.dir, 'review', 'answers.yaml')), false);
  } finally {
    await s.close();
  }
});

test('graphql: ask files the question, prints its QUESTION line, and returns it as the page has it', async () => {
  const s = await serve();
  try {
    const r = await query(s, `mutation { ask(target: "note:second", text: "Why?") { id target text status answering wakeFailed } }`);
    assert.equal(r.errors, null);
    assert.deepEqual(r.data.ask, { id: 'q1', target: 'note:second', text: 'Why?', status: 'open', answering: null, wakeFailed: false });
    assert.equal(yamlIn(s, 'questions.yaml').questions[0].text, 'Why?');
    assert.ok(s.out.some((l) => l.startsWith('QUESTION ') && l.includes('"id":"q1"')));
  } finally {
    await s.close();
  }
});

test('graphql: markSeen adds read marks to the reviewer and returns them all', async () => {
  const s = await serve();
  try {
    await query(s, `mutation { markSeen(marks: [{ id: "q1", value: "a" }]) { id } }`);
    const r = await query(s, `mutation { markSeen(marks: [{ id: "q2", value: "b" }]) { id name seen { id value } } }`);
    assert.equal(r.errors, null);
    assert.deepEqual(r.data.markSeen, { id: '_', name: null, seen: [{ id: 'q1', value: 'a' }, { id: 'q2', value: 'b' }] });
    const bad = await query(s, `mutation { markSeen(marks: [{ id: "no spaces", value: "a" }]) { id } }`);
    assert.equal(bad.errors[0].extensions.code, 'BAD_INPUT');
  } finally {
    await s.close();
  }
});

test('graphql: reviewerSettings, changeSources and commits answer as their REST routes do', async () => {
  const s = await serve();
  try {
    const r = await query(s, `{ reviewerSettings { reviewers canEdit settingsFile } changeSources { repo custom sources { id label } note } commits(refs: ["HEAD"]) { ref sha } }`);
    assert.equal(r.errors, null);
    assert.deepEqual(r.data.reviewerSettings.reviewers, []);
    assert.equal(r.data.reviewerSettings.settingsFile, NO_SETTINGS.REVIEW_VIEWER_SETTINGS);
    assert.equal(typeof r.data.changeSources.repo, 'boolean');
    assert.ok(Array.isArray(r.data.commits));
    const many = await query(s, `query($refs: [String!]!) { commits(refs: $refs) { ref } }`, { refs: Array.from({ length: 51 }, (_, i) => `r${i}`) });
    assert.equal(many.errors[0].extensions.code, 'BAD_INPUT');
  } finally {
    await s.close();
  }
});

test('graphql: changeSources leaves out a commit comparison when the folder\'s files are not in those commits', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-gql-git-'));
  temps.push(dir);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8' });
  git('init', '-q');
  writeFileSync(path.join(dir, 'README.md'), 'one\n');
  git('add', '.');
  git('commit', '-q', '-m', 'one');
  writeFileSync(path.join(dir, 'README.md'), 'two\n');
  git('commit', '-q', '-am', 'two');
  git('update-ref', 'ORIG_HEAD', 'HEAD~1');
  cpSync(FIXTURE, dir, { recursive: true }); // doc/ only in the working tree, as a spec/ never committed
  const s = await serve({ dir });
  try {
    const r = await query(s, '{ changeSources { repo sources { id label } note } }');
    assert.equal(r.errors, null);
    const ids = r.data.changeSources.sources.map((x) => x.id);
    assert.ok(!ids.includes('last-commit'), ids.join());
    assert.ok(!ids.includes('since-pull'), ids.join());
    assert.deepEqual(ids, [], 'not HEAD to the working tree either: everything would show as new');
    assert.equal(r.data.changeSources.note, 'No commit has a version of these files to compare with.');
    assert.deepEqual((await query(s, '{ changeSources { custom } versions { sha } }')).data, { changeSources: { custom: false }, versions: [] });
  } finally {
    await s.close();
  }
});

test('graphql: a plan that cannot be read is UNAVAILABLE', async () => {
  const s = await serve();
  try {
    writeFileSync(path.join(s.dir, 'doc', 'notes.txt'), 'not a note line\n');
    const fresh = await serve({ dir: s.dir });
    try {
      const r = await query(fresh, '{ review { version } }');
      assert.equal(r.errors[0].extensions.code, 'UNAVAILABLE');
      assert.match(r.errors[0].message, /can't be read/);
    } finally {
      await fresh.close();
    }
  } finally {
    await s.close();
  }
});

test('graphql: a plan that fails to render for an unexpected reason says only its message, on the page and in UNAVAILABLE; the log has the stack', async () => {
  const s = await serve({ adapter: { ...stub, render: () => { throw new TypeError('the render broke'); } } });
  try {
    const r = await query(s, '{ review { version } }');
    assert.equal(r.errors[0].extensions.code, 'UNAVAILABLE');
    assert.match(r.errors[0].message, /the render broke/);
    assert.doesNotMatch(r.errors[0].message, /\bat |\.mjs/);
    const page = await raw({ port: s.port, path: '/' });
    assert.equal(page.status, 500);
    assert.match(page.body, /the render broke/);
    assert.doesNotMatch(page.body, /\bat [^<]*\.mjs/);
    assert.ok(s.log.some((l) => /the render broke/.test(l) && /\.mjs/.test(l)), 'the stack is in the log');
  } finally {
    await s.close();
  }
});

test('graphql: an unexpected error reaches the client as "Unexpected error." with no stack; the log has it', async () => {
  const s = await serve({ adapter: { ...stub, title: () => { throw new Error('secret detail at /home/someone'); } } });
  try {
    const r = await query(s, '{ review { solution } }');
    assert.equal(r.errors[0].message, 'Unexpected error.');
    const text = JSON.stringify(r.body);
    assert.doesNotMatch(text, /secret detail|stack|\.mjs/);
    assert.ok(s.log.some((l) => l.includes('secret detail')));
  } finally {
    await s.close();
  }
});

test('graphql: a proposed answer shows on its question and actOnProposal records it', async () => {
  const first = await serve();
  const { dir } = first;
  try {
    await query(first, `mutation { ask(target: "note:first", text: "Accept it?") { id } }`);
  } finally {
    await first.close();
  }
  reply(dir, 'q1', 'Yes, accept it.', { adapter: stub, proposal: { verdict: 'accept', comment: 'As proposed' } });
  const s = await serve({ dir });
  try {
    const r = await query(s, '{ review { questions { id reply replyTree proposalView { fp kind status target targetName elsewhere fields { verdict comment } recorded { verdict } replace } } } }');
    assert.equal(r.errors, null);
    const [q] = r.data.review.questions;
    assert.equal(q.reply, 'Yes, accept it.');
    assert.match(treeHtml(q.replyTree), /Yes, accept it/);
    assert.deepEqual({ ...q.proposalView, fp: typeof q.proposalView.fp }, {
      fp: 'string', kind: null, status: 'open', target: 'note:first', targetName: 'the note “The first note, about the shape of thing”', elsewhere: false,
      fields: { verdict: 'accept', comment: 'As proposed' }, recorded: { verdict: null }, replace: false,
    });
    const stale = await query(s, `mutation { actOnProposal(question: "q1", action: use, fp: "old") { question { id } } }`);
    assert.equal(stale.errors[0].extensions.code, 'CONFLICT');
    const used = await query(s, `mutation($fp: String!) { actOnProposal(question: "q1", action: use, fp: $fp) { question { id proposalView { status } } answer { target verdict comment proposedBy } } }`, { fp: q.proposalView.fp });
    assert.equal(used.errors, null);
    assert.deepEqual(used.data.actOnProposal, { question: { id: 'q1', proposalView: { status: 'used' } }, answer: { target: 'note:first', verdict: 'accept', comment: 'As proposed', proposedBy: 'q1' } });
  } finally {
    await s.close();
  }
});

test('graphql: ask and findDecision sent again with the same key return what was filed, and ask nothing twice', async () => {
  const dir = copyFixture();
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  writeFileSync(path.join(dir, 'review', 'attention.json'), JSON.stringify(RATINGS));
  const s = await serve({ dir });
  try {
    const ask = (k, text = 'Why?') => query(s, 'mutation($k: String, $x: String!) { ask(target: "note:second", text: $x, key: $k) { id text } }', { k, x: text });
    const one = await ask('k1');
    assert.equal(one.errors, null);
    assert.deepEqual((await ask('k1')).data.ask, one.data.ask);
    assert.equal(yamlIn(s, 'questions.yaml').questions.length, 1);
    assert.equal(s.out.filter((l) => l.startsWith('QUESTION ')).length, 1, 'announced once');
    // another key, or none, is another question
    assert.equal((await ask('k2')).data.ask.id, 'q2');
    assert.equal((await ask(null)).data.ask.id, 'q3');
    const find = () => query(s, 'mutation { findDecision(target: "on:doc", key: "f1") { on question { id kind } } }');
    const found = await find();
    assert.equal(found.errors, null);
    assert.deepEqual((await find()).data.findDecision, found.data.findDecision);
    assert.equal(yamlIn(s, 'questions.yaml').questions.length, 4);
    assert.equal(s.out.filter((l) => l.startsWith('QUESTION ')).length, 4);
    const bad = await ask('x'.repeat(200));
    assert.equal(bad.errors[0].extensions.code, 'BAD_INPUT');
  } finally {
    await s.close();
  }
});

test('graphql: the attention commands correct a factor, ask where a decision was made, and record one typed', async () => {
  const dir = copyFixture();
  mkdirSync(path.join(dir, 'review'), { recursive: true });
  writeFileSync(path.join(dir, 'review', 'attention.json'), JSON.stringify(RATINGS));
  const s = await serve({ dir });
  try {
    const before = await query(s, '{ review { attention { canCorrect correctable items { target level page route step factors corrections } } } }');
    assert.equal(before.errors, null);
    const doc = before.data.review.attention.items.find((x) => x.target === 'on:doc');
    assert.equal(doc.level, 'review');
    assert.equal(doc.corrections, null);
    const set = await query(s, `mutation { setFactor(target: "on:doc", factor: "impact", value: "medium") { answer { target factors } rating { target level corrections } } }`);
    assert.equal(set.errors, null);
    assert.deepEqual(set.data.setFactor.answer, { target: 'on:doc', factors: { impact: 'medium' } });
    assert.deepEqual(set.data.setFactor.rating, { target: 'on:doc', level: 'maybe', corrections: { impact: 'medium' } });
    const bad = await query(s, `mutation { setFactor(target: "on:doc", factor: "impact", value: "huge") { answer { target } } }`);
    assert.equal(bad.errors[0].extensions.code, 'BAD_INPUT');
    const asked = await query(s, `mutation { findDecision(target: "on:doc", hint: "the chat") { on question { id kind text } } }`);
    assert.equal(asked.errors, null);
    assert.equal(asked.data.findDecision.on, 'on:doc');
    assert.equal(asked.data.findDecision.question.kind, 'find-decision');
    assert.match(asked.data.findDecision.question.text, /Where I think I said it: the chat/);
    const said = await query(s, `mutation { sayDecision(target: "on:doc", text: "Only the owner edits it") { answer { target decision { quote how } } rating { level decision { quote } } } }`);
    assert.equal(said.errors, null);
    assert.deepEqual(said.data.sayDecision, { answer: { target: 'on:doc', decision: { quote: 'Only the owner edits it', how: 'typed' } }, rating: { level: 'skip', decision: { quote: 'Only the owner edits it' } } });
  } finally {
    await s.close();
  }
});

// ---- Security ----

test('graphql security: no token is needed, at /<name>/graphql and on a server of its own at /graphql; a foreign Host is refused before GraphQL runs', async () => {
  const s = await serve();
  try {
    const body = JSON.stringify({ query: '{ review { version } }' });
    const json = { 'Content-Type': 'application/json' };
    assert.equal((await raw({ port: s.port, method: 'POST', headers: json, body })).status, 200);
    assert.equal((await raw({ port: s.port, method: 'POST', path: `/${s.name}/graphql`, headers: json, body })).status, 200);
    const foreign = await raw({ port: s.port, method: 'POST', headers: { ...json, Host: `evil.example:${s.port}` }, body });
    assert.equal(foreign.status, 421);
  } finally {
    await s.close();
  }
});

test('graphql security: no GraphiQL and no landing page', async () => {
  const s = await serve();
  try {
    for (const p of ['/graphql', '/graphql?query=%7B__typename%7D']) {
      const r = await raw({ port: s.port, path: p, headers: { Accept: 'text/html' } });
      assert.doesNotMatch(String(r.headers['content-type']), /html/, p);
      assert.doesNotMatch(r.body, /<html|graphiql/i, p);
    }
    // only /graphql itself goes to GraphQL
    assert.equal((await raw({ port: s.port, path: '/graphql/', headers: { Accept: 'text/html' } })).status, 404);
  } finally {
    await s.close();
  }
});

test('graphql security: no CORS headers, a preflight is refused, and a POST from another origin is refused', async () => {
  const s = await serve();
  try {
    const ok = await query(s, '{ review { version } }', undefined, { headers: { Origin: `http://127.0.0.1:${s.port}` } });
    assert.equal(ok.status, 200);
    for (const k of ok.headers.keys()) assert.doesNotMatch(k, /^access-control-/i);
    const preflight = await raw({ port: s.port, method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } });
    assert.equal(preflight.status, 405);
    for (const k of Object.keys(preflight.headers)) assert.doesNotMatch(k, /^access-control-/i);
    for (const origin of ['https://evil.example', 'null', `http://127.0.0.1:${s.port + 1}`]) {
      const r = await query(s, `mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }`, undefined, { headers: { Origin: origin } });
      assert.equal(r.status, 403, origin);
      const q = await query(s, '{ review { version } }', undefined, { headers: { Origin: origin } });
      assert.equal(q.status, 403, `a query too: ${origin}`);
    }
    assert.equal(existsSync(path.join(s.dir, 'review', 'answers.yaml')), false);
  } finally {
    await s.close();
  }
});

test('graphql security: GET is refused, a query as much as a mutation, and writes nothing', async () => {
  const s = await serve();
  try {
    const m = encodeURIComponent('mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }');
    const r = await raw({ port: s.port, path: `/graphql?query=${m}`, headers: { Accept: 'application/json' } });
    assert.equal(r.status, 405);
    assert.equal(r.headers.allow, 'POST');
    assert.equal(existsSync(path.join(s.dir, 'review', 'answers.yaml')), false);
    // the page only POSTs, so a query over GET is refused too
    const q = await raw({ port: s.port, path: `/graphql?query=${encodeURIComponent('{ review { version } }')}`, headers: { Accept: 'application/json' } });
    assert.equal(q.status, 405);
    assert.equal((await raw({ port: s.port, path: '/graphql', headers: { Accept: 'text/event-stream' } })).status, 405, 'nor an event stream');
  } finally {
    await s.close();
  }
});

test('graphql security: a POST that is not application/json is refused, whatever GraphQL would accept', async () => {
  const s = await serve();
  try {
    const mutation = 'mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }';
    const bodies = {
      'application/graphql': mutation,
      'application/graphql+json': JSON.stringify({ query: mutation }),
      'text/plain': JSON.stringify({ query: mutation }),
      'application/x-www-form-urlencoded': `query=${encodeURIComponent(mutation)}`,
      'multipart/form-data; boundary=x': `--x\r\nContent-Disposition: form-data; name="operations"\r\n\r\n${JSON.stringify({ query: mutation })}\r\n--x--\r\n`,
    };
    for (const [type, body] of Object.entries(bodies)) {
      const r = await raw({ port: s.port, method: 'POST', headers: { 'Content-Type': type }, body });
      assert.equal(r.status, 415, type);
    }
    const none = await raw({ port: s.port, method: 'POST', headers: {}, body: JSON.stringify({ query: mutation }) });
    assert.equal(none.status, 415);
    assert.equal(existsSync(path.join(s.dir, 'review', 'answers.yaml')), false);
  } finally {
    await s.close();
  }
});

test('graphql security: batching is off', async () => {
  const s = await serve();
  try {
    const r = await raw({ port: s.port, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ query: '{ review { version } }' }, { query: '{ review { build } }' }]) });
    assert.notEqual(r.status, 200);
    assert.doesNotMatch(r.body, /"version"/);
  } finally {
    await s.close();
  }
});

test('graphql security: a body over the limit is refused with 413', async () => {
  const s = await serve();
  try {
    const big = JSON.stringify({ query: '{ review { version } }', variables: { pad: 'x'.repeat(GRAPHQL_MAX_BODY) } });
    const declared = await raw({ port: s.port, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(big) }, body: big });
    assert.equal(declared.status, 413);
    const chunked = await raw({ port: s.port, method: 'POST', headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' }, body: big }).catch((e) => ({ status: e.code }));
    assert.ok([413, 'ECONNRESET', 'EPIPE'].includes(chunked.status), String(chunked.status));
  } finally {
    await s.close();
  }
});

test('graphql security: every answer carries the security headers, errors included', async () => {
  const s = await serve();
  try {
    const answers = [
      (await query(s, '{ review { version } }')).headers,
      (await query(s, '{ nope }')).headers,
      (await query(s, `mutation { answer(input: { target: "note:nope" }) { target } }`)).headers,
    ];
    for (const h of answers) {
      assert.match(h.get('content-security-policy'), /default-src 'none'/);
      assert.equal(h.get('x-content-type-options'), 'nosniff');
      assert.equal(h.get('cache-control'), 'no-store');
      assert.equal(h.get('x-frame-options'), 'DENY');
      assert.equal(h.get('referrer-policy'), 'no-referrer');
    }
  } finally {
    await s.close();
  }
});

test('graphql: through the shared server, a folder\'s path reaches only its own folder', async () => {
  const { startHub } = await import('../src/review-hub.mjs');
  const hubFile = path.join(mkdtempSync(path.join(os.tmpdir(), 'review-viewer-gql-hub-')), 'hub.json');
  temps.push(path.dirname(hubFile));
  const hub = await startHub({ file: hubFile, start: startServer, log: () => {} });
  try {
    const a = await serve({ host: hub.api });
    const b = await serve({ host: hub.api });
    try {
      await query(a, `mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }`);
      assert.deepEqual((await query(a, '{ review { answers { target } } }')).data.review.answers, [{ target: 'note:first' }]);
      assert.deepEqual((await query(b, '{ review { answers { target } } }')).data.review.answers, []);
      assert.match(a.url, new RegExp(`:${hub.port}/${a.name}/$`));
      // the hub has no GraphQL of its own
      assert.equal((await query({ url: hub.url }, '{ review { version } }')).status, 404);
    } finally {
      await a.close();
      await b.close();
    }
  } finally {
    await hub.close();
  }
});

test('graphql: through the shared server, a Tailscale name on its https port is accepted by Host and Origin, and another port refused', async () => {
  const { startHub } = await import('../src/review-hub.mjs');
  const hubFile = path.join(mkdtempSync(path.join(os.tmpdir(), 'review-viewer-gql-hub-')), 'hub.json');
  temps.push(path.dirname(hubFile));
  const hub = await startHub({ file: hubFile, start: startServer, log: () => {} });
  try {
    const a = await serve({ host: hub.api, allowHosts: ['name.tailnet.ts.net'] });
    try {
      const post = (origin) => raw({
        port: hub.port,
        method: 'POST',
        path: `/${a.name}/graphql`,
        headers: { Host: 'name.tailnet.ts.net:8443', Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: 'mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }' }),
      });
      const refused = await post('https://name.tailnet.ts.net:8444');
      assert.equal(refused.status, 403);
      assert.equal(existsSync(path.join(a.dir, 'review', 'answers.yaml')), false, 'nothing written');
      const ok = await post('https://name.tailnet.ts.net:8443');
      assert.equal(ok.status, 200, ok.body);
      assert.deepEqual(JSON.parse(ok.body).data, { answer: { target: 'note:first' } });
      assert.deepEqual(yamlIn(a, 'answers.yaml').answers, [{ note: 'first', verdict: 'accept', 'verdict-of': 'ZKTWaG-Fyb0pw-0S' }]);
    } finally {
      await a.close();
    }
  } finally {
    await hub.close();
  }
});

// ---- The events subscription ----

const EVENTS = `subscription { events {
  __typename
  ... on StateChanged { review { version answers { target verdict } questions { id } } }
  ... on FilesChanged { unreadable }
  ... on Heartbeat { at }
} }`;
const kind = (k) => (v) => v.data?.events?.__typename === k;

test('graphql events: the review as it is first, then each change', async () => {
  const s = await serve();
  const sub = subscribe(s, EVENTS);
  try {
    const first = await sub.next();
    assert.equal(first.data.events.__typename, 'StateChanged');
    assert.deepEqual(first.data.events.review.answers, []);
    await query(s, `mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }`);
    const changed = await sub.next(kind('StateChanged'));
    assert.deepEqual(changed.data.events.review.answers, [{ target: 'note:first', verdict: 'accept' }]);
    await query(s, `mutation { ask(target: "note:second", text: "Why?") { id } }`);
    assert.deepEqual((await sub.next(kind('StateChanged'))).data.events.review.questions, [{ id: 'q1' }]);
  } finally {
    sub.close();
    await s.close();
  }
});

test('graphql events: a heartbeat comes on time', async () => {
  const s = await serve({ heartbeatMs: 100 });
  const sub = subscribe(s, EVENTS);
  try {
    const beat = await sub.next(kind('Heartbeat'), 3000);
    assert.match(beat.data.events.at, /^\d{4}-\d{2}-\d{2}T/);
  } finally {
    sub.close();
    await s.close();
  }
});

test('graphql events: a change to the files is FilesChanged, and a review that cannot be drawn says why', async () => {
  const s = await serve({ watchFiles: true });
  const sub = subscribe(s, EVENTS);
  try {
    await sub.next(kind('StateChanged'));
    writeFileSync(path.join(s.dir, 'doc', 'notes.txt'), 'first: The first note, reworded.\nsecond: The second note.\n');
    assert.deepEqual((await sub.next(kind('FilesChanged'))).data.events, { __typename: 'FilesChanged', unreadable: null });
    writeFileSync(path.join(s.dir, 'doc', 'notes.txt'), 'not a note line\n');
    await sub.next(kind('FilesChanged'));
    const late = subscribe(s, EVENTS);
    try {
      const first = await late.next();
      assert.equal(first.data.events.__typename, 'FilesChanged');
      assert.match(first.data.events.unreadable, /can't be read/);
    } finally {
      late.close();
    }
  } finally {
    sub.close();
    await s.close();
  }
});

test('graphql events: the server closing ends the subscription', async () => {
  const s = await serve();
  const sub = subscribe(s, EVENTS);
  await sub.next();
  await s.close();
  const end = await Promise.race([sub.done, new Promise((resolve) => setTimeout(() => resolve('still open'), 3000))]);
  assert.notEqual(end, 'still open');
  sub.close();
});

test('graphql security: the event stream needs a same-origin, JSON POST (never a GET), and carries the security headers', async () => {
  const s = await serve();
  try {
    const body = JSON.stringify({ query: EVENTS });
    const sse = { Accept: 'text/event-stream', 'Content-Type': 'application/json' };
    assert.equal((await raw({ port: s.port, method: 'POST', headers: { ...sse, Origin: 'https://evil.example' }, body })).status, 403);
    assert.equal((await raw({ port: s.port, method: 'POST', headers: { Accept: 'text/event-stream', 'Content-Type': 'text/plain' }, body })).status, 415);
    assert.equal((await raw({ port: s.port, path: `/graphql?query=${encodeURIComponent(EVENTS)}`, headers: { Accept: 'text/event-stream' } })).status, 405);
    // a stream that is let in: the headers, before any event
    const headers = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: s.port, method: 'POST', path: '/graphql', headers: { ...sse} }, (res) => {
        resolve({ status: res.statusCode, ...res.headers });
        req.destroy();
      });
      req.on('error', reject);
      req.end(body);
    });
    assert.equal(headers.status, 200);
    assert.match(headers['content-type'], /text\/event-stream/);
    assert.match(headers['content-security-policy'], /default-src 'none'/);
    assert.equal(headers['x-content-type-options'], 'nosniff');
    assert.equal(headers['cache-control'], 'no-store');
    for (const k of Object.keys(headers)) assert.doesNotMatch(k, /^access-control-/i);
  } finally {
    await s.close();
  }
});

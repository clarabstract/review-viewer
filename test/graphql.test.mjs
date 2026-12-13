// The GraphQL API at /graphql, against the stub adapter: the review as the
// REST state has it, the commands writing what the REST routes write, error
// codes, and the defences the REST routes have (host, token, origin, content
// type, body size) plus Yoga's defaults turned off.
import assert from 'node:assert/strict';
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
  answers { target note verdict comment outcome outcomeHtml }
  questions { id target text status answering wakeFailed }
  stale { answers { entry reason } questions { id reason } }
  attention { canCorrect }
  problems
} }`;

test('graphql: the review query has what GET /api/state has', async () => {
  const s = await serve();
  try {
    const r = await query(s, REVIEW);
    assert.equal(r.status, 200);
    assert.equal(r.errors, null);
    const state = await (await fetch(`http://127.0.0.1:${s.port}/api/state`, { headers: { 'X-Review-Token': s.token } })).json();
    const { review } = r.data;
    assert.equal(review.version, state.version);
    assert.equal(review.build, state.build);
    assert.deepEqual(review.notes, state.notes);
    assert.deepEqual(review.items, state.items);
    assert.deepEqual(review.walkthrough, state.walkthrough);
    assert.deepEqual(review.reviewer, { id: '_', name: null, seen: [] });
    assert.deepEqual(review.answers, []);
    assert.deepEqual(review.stale, { answers: [], questions: [] });
  } finally {
    await s.close();
  }
});

test('graphql: answer writes answers.yaml as POST /api/answer does, and the review shows it', async () => {
  const s = await serve();
  try {
    const r = await query(s, `mutation($input: AnswerInput!) { answer(input: $input) { target note verdict comment } }`, { input: { target: 'note:first', verdict: 'accept', comment: 'Fine' } });
    assert.equal(r.errors, null);
    assert.deepEqual(r.data.answer, { target: 'note:first', note: 'first', verdict: 'accept', comment: 'Fine' });
    assert.deepEqual(yamlIn(s, 'answers.yaml').answers, [{ note: 'first', verdict: 'accept', comment: 'Fine' }]);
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
    assert.deepEqual(r.data.ask, { id: 'q1', target: 'note:second', text: 'Why?', status: 'open', answering: false, wakeFailed: false });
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
    const r = await query(s, '{ review { questions { id reply replyHtml proposalView { fp kind status target targetName elsewhere fields { verdict comment } recorded { verdict } replace } } } }');
    assert.equal(r.errors, null);
    const [q] = r.data.review.questions;
    assert.equal(q.reply, 'Yes, accept it.');
    assert.match(q.replyHtml, /Yes, accept it/);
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

test('graphql security: no token, a wrong token or a foreign Host is refused before GraphQL runs', async () => {
  const s = await serve();
  try {
    const body = JSON.stringify({ query: '{ review { version } }' });
    const json = { 'Content-Type': 'application/json' };
    assert.equal((await raw({ port: s.port, method: 'POST', headers: json, body })).status, 403);
    assert.equal((await raw({ port: s.port, method: 'POST', headers: { ...json, 'X-Review-Token': 'nope' }, body })).status, 403);
    assert.equal((await raw({ port: s.port, path: `/graphql?token=${s.token}&query=${encodeURIComponent('{review{version}}')}` })).status, 403, 'the token in the URL is only for the page');
    const foreign = await raw({ port: s.port, method: 'POST', headers: { ...json, 'X-Review-Token': s.token, Host: `evil.example:${s.port}` }, body });
    assert.equal(foreign.status, 421);
  } finally {
    await s.close();
  }
});

test('graphql security: no GraphiQL and no landing page', async () => {
  const s = await serve();
  try {
    for (const p of ['/graphql', '/graphql?query=%7B__typename%7D']) {
      const r = await raw({ port: s.port, path: p, headers: { 'X-Review-Token': s.token, Accept: 'text/html' } });
      assert.doesNotMatch(String(r.headers['content-type']), /html/, p);
      assert.doesNotMatch(r.body, /<html|graphiql/i, p);
    }
    // only /graphql itself goes to GraphQL
    assert.equal((await raw({ port: s.port, path: '/graphql/', headers: { 'X-Review-Token': s.token, Accept: 'text/html' } })).status, 404);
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
    const preflight = await raw({ port: s.port, method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'x-review-token,content-type' } });
    assert.equal(preflight.status, 403);
    for (const k of Object.keys(preflight.headers)) assert.doesNotMatch(k, /^access-control-/i);
    const withToken = await raw({ port: s.port, method: 'OPTIONS', headers: { 'X-Review-Token': s.token, Origin: 'https://evil.example' } });
    assert.equal(withToken.status, 405);
    for (const k of Object.keys(withToken.headers)) assert.doesNotMatch(k, /^access-control-/i);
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

test('graphql security: a mutation over GET is refused and writes nothing', async () => {
  const s = await serve();
  try {
    const m = encodeURIComponent('mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }');
    const r = await raw({ port: s.port, path: `/graphql?query=${m}`, headers: { 'X-Review-Token': s.token, Accept: 'application/json' } });
    assert.equal(r.status, 405);
    assert.equal(existsSync(path.join(s.dir, 'review', 'answers.yaml')), false);
    // a query over GET is fine
    const q = await raw({ port: s.port, path: `/graphql?query=${encodeURIComponent('{ review { version } }')}`, headers: { 'X-Review-Token': s.token, Accept: 'application/json' } });
    assert.equal(q.status, 200);
    assert.ok(JSON.parse(q.body).data.review.version);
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
      const r = await raw({ port: s.port, method: 'POST', headers: { 'X-Review-Token': s.token, 'Content-Type': type }, body });
      assert.equal(r.status, 415, type);
    }
    const none = await raw({ port: s.port, method: 'POST', headers: { 'X-Review-Token': s.token }, body: JSON.stringify({ query: mutation }) });
    assert.equal(none.status, 415);
    assert.equal(existsSync(path.join(s.dir, 'review', 'answers.yaml')), false);
  } finally {
    await s.close();
  }
});

test('graphql security: batching is off', async () => {
  const s = await serve();
  try {
    const r = await raw({ port: s.port, method: 'POST', headers: { 'X-Review-Token': s.token, 'Content-Type': 'application/json' }, body: JSON.stringify([{ query: '{ review { version } }' }, { query: '{ review { build } }' }]) });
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
    const declared = await raw({ port: s.port, method: 'POST', headers: { 'X-Review-Token': s.token, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(big) }, body: big });
    assert.equal(declared.status, 413);
    const chunked = await raw({ port: s.port, method: 'POST', headers: { 'X-Review-Token': s.token, 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' }, body: big }).catch((e) => ({ status: e.code }));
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

test('graphql: through the shared server, a folder token reaches only its own folder', async () => {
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
      // the hub's own token is not a folder's: the hub has no GraphQL of its own
      assert.equal((await query({ port: hub.port, token: hub.token }, '{ review { version } }')).status, 404);
    } finally {
      await a.close();
      await b.close();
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

test('graphql events: the review as it is first, then each change, while GET /api/events gets the same change', async () => {
  const s = await serve();
  const sub = subscribe(s, EVENTS);
  const rest = new AbortController();
  try {
    const first = await sub.next();
    assert.equal(first.data.events.__typename, 'StateChanged');
    assert.deepEqual(first.data.events.review.answers, []);
    const r = await fetch(`http://127.0.0.1:${s.port}/api/events`, { headers: { 'X-Review-Token': s.token }, signal: rest.signal });
    const reader = r.body.getReader();
    let text = '';
    const restSaw = (async () => {
      while (!/event: state\ndata: .*note:first|event: state\ndata: .*"note":"first"/.test(text)) {
        const { value, done } = await reader.read();
        if (done) break;
        text += Buffer.from(value).toString('utf8');
      }
      return text;
    })();
    await new Promise((resolve) => setTimeout(resolve, 50)); // the REST stream is listening
    await query(s, `mutation { answer(input: { target: "note:first", verdict: "accept" }) { target } }`);
    const changed = await sub.next(kind('StateChanged'));
    assert.deepEqual(changed.data.events.review.answers, [{ target: 'note:first', verdict: 'accept' }]);
    assert.match(await restSaw, /event: state\ndata: \{.*"verdict":"accept"/);
    await query(s, `mutation { ask(target: "note:second", text: "Why?") { id } }`);
    assert.deepEqual((await sub.next(kind('StateChanged'))).data.events.review.questions, [{ id: 'q1' }]);
  } finally {
    rest.abort();
    sub.close();
    await s.close();
  }
});

test('graphql events: a heartbeat comes on time, and the REST stream gets it as a comment', async () => {
  const s = await serve({ heartbeatMs: 100 });
  const sub = subscribe(s, EVENTS);
  try {
    const beat = await sub.next(kind('Heartbeat'), 3000);
    assert.match(beat.data.events.at, /^\d{4}-\d{2}-\d{2}T/);
    const r = await fetch(`http://127.0.0.1:${s.port}/api/events`, { headers: { 'X-Review-Token': s.token } });
    const reader = r.body.getReader();
    let text = '';
    while (!text.includes(': keep-alive')) text += Buffer.from((await reader.read()).value).toString('utf8');
    await reader.cancel();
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

test('graphql security: the event stream needs the token and a same-origin POST, and carries the security headers', async () => {
  const s = await serve();
  try {
    const body = JSON.stringify({ query: EVENTS });
    const sse = { Accept: 'text/event-stream', 'Content-Type': 'application/json' };
    assert.equal((await raw({ port: s.port, method: 'POST', headers: sse, body })).status, 403);
    assert.equal((await raw({ port: s.port, method: 'POST', headers: { ...sse, 'X-Review-Token': 'nope' }, body })).status, 403);
    assert.equal((await raw({ port: s.port, path: `/graphql?query=${encodeURIComponent(EVENTS)}`, headers: { Accept: 'text/event-stream' } })).status, 403);
    assert.equal((await raw({ port: s.port, method: 'POST', headers: { ...sse, 'X-Review-Token': s.token, Origin: 'https://evil.example' }, body })).status, 403);
    const denied = subscribe(s, EVENTS, undefined, { token: 'nope' });
    assert.ok(await denied.done, 'refused');
    denied.close();
    // a stream that is let in: the headers, before any event
    const headers = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: s.port, method: 'POST', path: '/graphql', headers: { ...sse, 'X-Review-Token': s.token } }, (res) => {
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

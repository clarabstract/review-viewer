// A served page in jsdom, running the browser bundle against a stand-in
// review server, for the tests of the controls it draws. Its GraphQL
// endpoint is stand-in-graphql.mjs over its state: push() sends the review.
import { renderDoc } from '../src/review-doc.mjs';
import { standInGraphql } from './stand-in-graphql.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';
import { docOf } from './state-doc.mjs';

const windows = [];
export const closeReviewPages = () => { for (const w of windows.splice(0)) w.close(); };
const sameTarget = (a, b) => JSON.stringify([a.note, a.on, a.at, a.finding]) === JSON.stringify([b.note, b.on, b.at, b.finding]);

// A stand-in server that keeps answers, questions and read marks as the real
// one does (its commands, under the real GraphQL schema and resolvers), and
// a page on it running the browser bundle. Every command the page sends is
// in `server.posts` as [command, what the resolver handed it]: answer (the
// entry, with `seen` for a cases tick), ask, markSeen ({ marks }) and
// actOnProposal. Each one pushes the state, as the real server does.
// `server.offline`: saves fail at the network; `server.proposal(data)`: what
// a proposal click gets ({ entry, question }), or throws a CommandError;
// `server.refuseSeen`: a CommandError every markSeen is refused with;
// `server.stall`: an operation name whose requests get no answer at all (they
// end only when the page gives up on them). `server.requests`: every
// non-stream request the page made, stalled ones too, as { operation,
// variables }. `abortAfter`: the page gives up
// on a request after this many ms instead of its own limit. `doc`: the
// ReviewDoc the page is drawn from, instead of one made from the state.
export async function reviewPage({ state, doc = docOf(state), before, abortAfter, REVIEW_SERVER = {} }) {
  const server = { state: structuredClone(state), posts: [], requests: [], offline: false, proposal: null, refuseSeen: null, stall: null };
  const pushSoon = () => setTimeout(() => gql.push());
  const commands = {
    answer(data) {
      server.posts.push(['answer', data]);
      const { seen, ...entry } = data;
      const others = server.state.answers.filter((e) => !sameTarget(e, entry));
      server.state.answers = Object.keys(entry).some((k) => !['note', 'on', 'at', 'finding'].includes(k)) ? others.concat([entry.finding != null || entry.at != null ? { outdated: [], ...entry } : entry]) : others;
      pushSoon();
      return entry;
    },
    ask(data) {
      server.posts.push(['ask', data]);
      const q = { id: `q${server.state.questions.length + 1}`, ...data, asked: new Date().toISOString(), status: 'open' };
      server.state.questions.push(q);
      pushSoon();
      return q;
    },
    markSeen(data) {
      server.posts.push(['markSeen', data]);
      if (server.refuseSeen) throw server.refuseSeen;
      server.state.seen = { ...(server.state.seen || {}), ...data.marks };
      pushSoon();
      return server.state.seen;
    },
    actOnProposal(data) {
      server.posts.push(['actOnProposal', data]);
      const r = server.proposal(data);
      if (r.entry) server.state.answers = server.state.answers.filter((e) => !sameTarget(e, r.entry)).concat([r.entry]);
      if (r.question) server.state.questions = server.state.questions.map((q) => (q.id === r.question.id ? r.question : q));
      pushSoon();
      return r;
    },
  };
  const views = {
    answer: (e) => e,
    question: (q) => q,
    reviewer: () => ({ id: server.state.reviewer ?? '_', name: server.state.reviewer ?? null, seen: server.state.seen || {} }),
  };
  const gql = standInGraphql(() => server.state, { commands, views });
  // the newest event stream's controller: stream.error(e) drops it
  Object.defineProperty(server, 'stream', { get: () => gql.stream });
  const fetch = async (url, opts = {}) => {
    const p = new URL(url, 'http://127.0.0.1:1/').pathname;
    if (p !== '/graphql') return new Promise(() => {});
    const sse = /event-stream/.test(new Headers(opts.headers || {}).get('accept') || '');
    if (!sse && server.offline) throw new TypeError('Failed to fetch');
    let operation = null;
    let variables = null;
    try { ({ operationName: operation, variables = null } = JSON.parse(opts.body)); } catch {}
    if (!sse) server.requests.push({ operation, variables });
    if (!sse && server.stall && operation === server.stall) {
      return new Promise((_, reject) => {
        const s = opts.signal;
        if (!s) return;
        if (s.aborted) reject(s.reason);
        s.addEventListener('abort', () => reject(s.reason));
      });
    }
    return gql.answer(opts);
  };
  const { w, d, errors } = loadPage(renderDoc(doc), {
    fetch,
    before(win) {
      win.REVIEW_SERVER = { error: false, words: { agent: 'planner', work: 'plan' }, ...REVIEW_SERVER };
      if (abortAfter) win.AbortSignal = class extends AbortSignal { static timeout() { return AbortSignal.timeout(abortAfter); } };
      if (before) before(win);
    },
  });
  windows.push(w);
  // the panel is there once the first review is in, and the controls with it
  await waitFor(() => d.querySelector('.ia-panel'), { message: 'the first state was never drawn' });
  const q = (sel) => d.querySelector(sel);
  return {
    w, d, errors, server, q,
    acts: (target) => [...d.querySelectorAll('.ia-acts')].find((a) => a.getAttribute('data-target') === target),
    panel: () => q('.ia-panel'),
    // the panel on a target, with one of its boxes open: 'ask' or 'comment'
    openOn: (target, mode) => {
      [...d.querySelectorAll('.ia-acts')].find((a) => a.getAttribute('data-target') === target).querySelector('button').click();
      if (mode) q(`.ia-p-acts [data-mode="${mode}"]`).click();
    },
    waitFor: (f, message) => waitFor(f, { message }),
    // `until`: what the page shows once it has the state; without it, a short wait
    push: async (s = server.state, until) => { server.state = structuredClone(s); gql.push(); if (until) await waitFor(until, { message: 'the pushed state never showed' }); else await settle(40); },
    type: (box, text) => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value').set.call(box, text);
      box.dispatchEvent(new w.Event('input', { bubbles: true }));
    },
    key: (n, key, more = {}) => n.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more })),
  };
}

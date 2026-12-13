// A served page in jsdom, running the browser bundle against a stand-in
// review server, for the tests of the controls it draws. Its GraphQL
// endpoint is stand-in-graphql.mjs over its state: push() sends the review.
import { clientBundleTag } from '../src/client-tag.mjs';
import { standInGraphql } from './stand-in-graphql.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';

const windows = [];
export const closeReviewPages = () => { for (const w of windows.splice(0)) w.close(); };
export const ok = (json) => ({ ok: true, status: 200, json: async () => json });

// A stand-in server that keeps answers and questions as the real one does,
// and a page on it running the browser bundle. `server.offline`: saves fail
// at the network; `server.proposal(body)`: the answer to a proposal click.
export async function reviewPage({ state, body, before }) {
  let ready = false;
  const server = { state: structuredClone(state), posts: [], offline: false, proposal: null };
  const gql = standInGraphql(() => server.state);
  // the newest event stream's controller: stream.error(e) drops it
  Object.defineProperty(server, 'stream', { get: () => gql.stream });
  const fetch = async (url, opts = {}) => {
    const p = new URL(url, 'http://127.0.0.1:1/').pathname;
    if (p === '/graphql') return gql.answer(opts);
    if (p === '/api/state') return ok(structuredClone(server.state));
    if (opts.method !== 'POST') return new Promise(() => {});
    const b = JSON.parse(opts.body);
    server.posts.push([p, b]);
    if (server.offline) throw new TypeError('Failed to fetch');
    if (p === '/api/question') {
      const q = { id: `q${server.state.questions.length + 1}`, ...b, asked: new Date().toISOString(), status: 'open' };
      server.state.questions.push(q);
      return ok({ question: q });
    }
    if (p === '/api/answer') {
      server.state.answers = server.state.answers.filter((e) => JSON.stringify([e.note, e.on, e.at, e.finding]) !== JSON.stringify([b.note, b.on, b.at, b.finding])).concat([b]);
      return ok({ entry: b });
    }
    if (p === '/api/seen') return ok({ seen: b.marks });
    if (p === '/api/proposal') return server.proposal(b);
    return ok({});
  };
  const { w, d, errors } = loadPage(`<!doctype html><body>${body}${clientBundleTag()}</body>`, {
    fetch,
    before(win) {
      win.REVIEW_SERVER = { error: false, words: { agent: 'planner', work: 'plan' } };
      if (before) before(win);
      // the bundle puts the reader's place back once the first state is applied and drawn: the page is ready then
      const rp = win.reviewPage || (win.reviewPage = { savePlace() {}, jumpTo() {} });
      const restore = rp.restoreScroll;
      rp.restoreScroll = (...a) => { ready = true; if (restore) return restore.apply(rp, a); };
    },
  });
  windows.push(w);
  await waitFor(() => ready, { message: 'the first state was never drawn' });
  const q = (sel) => d.querySelector(sel);
  return {
    w, d, errors, server, q,
    acts: (target) => [...d.querySelectorAll('.ia-acts')].find((a) => a.getAttribute('data-target') === target),
    panel: () => q('.ia-panel'),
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

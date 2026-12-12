// A served page in jsdom, running the browser bundle against a stand-in
// review server, for the tests of the controls it draws.
import { clientBundleTag } from '../src/client-tag.mjs';
import { loadPage, settle } from './jsdom-page.mjs';

const windows = [];
export const closeReviewPages = () => { for (const w of windows.splice(0)) w.close(); };
const enc = new TextEncoder();
export const ok = (json) => ({ ok: true, status: 200, json: async () => json });

// A stand-in server that keeps answers and questions as the real one does,
// and a page on it running the browser bundle. `server.offline`: saves fail
// at the network; `server.proposal(body)`: the answer to a proposal click.
export async function reviewPage({ state, body, before }) {
  const server = { state: structuredClone(state), posts: [], offline: false, proposal: null, stream: null };
  const fetch = async (url, opts = {}) => {
    const p = new URL(url, 'http://127.0.0.1:1/').pathname;
    if (p === '/api/events') return { ok: true, status: 200, body: new ReadableStream({ start(c) { server.stream = c; } }) };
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
    },
  });
  windows.push(w);
  await settle(60);
  const q = (sel) => d.querySelector(sel);
  return {
    w, d, errors, server, q,
    acts: (target) => [...d.querySelectorAll('.ia-acts')].find((a) => a.getAttribute('data-target') === target),
    panel: () => q('.ia-panel'),
    push: async (s = server.state) => { server.stream.enqueue(enc.encode(`event: state\ndata: ${JSON.stringify(s)}\n\n`)); await settle(40); },
    type: (box, text) => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value').set.call(box, text);
      box.dispatchEvent(new w.Event('input', { bubbles: true }));
    },
    key: (n, key, more = {}) => n.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more })),
  };
}

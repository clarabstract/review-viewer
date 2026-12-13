// The GraphQL endpoint of a stand-in review server, for page tests that don't
// run a real one: its answers come from the real schema and resolvers
// (src/review-graphql.mjs) over the stand-in's state. A subscription is an
// SSE stream as graphql-sse's distinct connections mode has it, starting with
// the review; push() sends the review again (the state as it is then), and
// `stream` is the newest stream's controller (stream.error(e) drops it).
//
//   const gql = standInGraphql(() => state);
//   fetch = (url, opts) => (isGraphql(url) ? gql.answer(opts) : ...)
//
// Options: changeSources() answers that query; `queries`, `commands` and
// `views` are the review's own functions the resolvers call (src/review-server.mjs
// builds the real ones), for the operations a test sends, e.g.
//   standInGraphql(state, { queries: { commits: async (refs) => ({ HEAD: commit }) } })
import { graphql, parse, subscribe } from 'graphql';
import { Repeater } from 'graphql-yoga';
import { schema } from '../src/review-graphql.mjs';

const enc = new TextEncoder();
export const isGraphql = (url) => new URL(url, 'http://127.0.0.1/').pathname.endsWith('/graphql');

// the state as the resolvers read it: what the schema requires and a stand-in state may leave out
export const fullState = (s = {}) => ({ version: 'v1', build: 'stand-in', walkthrough: [], notes: [], items: [], findings: [], answers: [], questions: [], problems: [], seen: {}, ...s, stale: { answers: [], questions: [], ...(s.stale || {}) } });

export function standInGraphql(state, { changeSources = () => ({ repo: false, custom: false, sources: [] }), queries: more = {}, commands = {}, views = {} } = {}) {
  const g = { stream: null, subscriptions: 0, send: () => {} };
  const queries = { state: () => fullState(state()), changeSources, ...more };
  g.push = () => g.send();
  g.answer = async (opts) => {
    const body = JSON.parse(opts.body);
    const accept = new Headers(opts.headers || {}).get('accept') || '';
    if (!/event-stream/.test(accept)) {
      const result = await graphql({ schema, source: body.query, variableValues: body.variables, contextValue: { review: { queries, commands, views } } });
      return new Response(JSON.stringify(result), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    g.subscriptions++;
    const events = () => new Repeater(async (push, stop) => {
      g.send = () => push({ kind: 'state', review: queries.state() });
      g.send();
      await stop;
    });
    const results = await subscribe({ schema, document: parse(body.query), variableValues: body.variables, contextValue: { review: { queries, events } } });
    const stream = new ReadableStream({
      async start(c) {
        g.stream = c;
        try {
          for await (const r of results) c.enqueue(enc.encode(`event: next\ndata: ${JSON.stringify(r)}\n\n`));
        } catch {}
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  return g;
}

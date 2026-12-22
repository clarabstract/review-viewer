// The page's Apollo Client: its link to the folder's GraphQL API and the
// normalized cache that holds the review. Only a page the review server
// serves has one (a static copy has no server).
//
// The endpoint is the folder's, resolved against the page: a page at /<name>/
// talks to /<name>/graphql, a page at / on a server of the folder's own to
// /graphql. There is no token: the server answers only on this machine and
// to Tailscale names.
//
// Links, outermost first:
//   retry    MarkSeen only (marks accumulate, so a repeat is harmless); every
//            other failure goes straight to the control that sent it
//   commits  the Commits queries of one drawing as one request: each text with
//            refs in it asks for its own
//   status   keeps how the connection is, by how each attempt went, in the
//            reactive variable `connection` (connection.mjs's state), and
//            counts the mutations sent in `writes` (a save from an
//            out-of-date page brings back a dismissed notice). A GraphQL
//            error in a 200 answer is the operation's own problem, not the
//            connection's: ok.
//   split    subscriptions over SSE (graphql-sse, distinct connections: a POST
//            with Accept: text/event-stream), the rest over HTTP POST, each
//            given up after `timeout` ms (REQUEST_TIMEOUT_MS): a request that
//            never gets an answer (a sleeping phone, a dropped connection)
//            fails as the network does, so the control that sent it says so
//            and the sends queued behind it go
//
// The cache: the review is one entity (Review:{}), which the events
// subscription writes and useReview() reads (Query.review points at it).
// Answers are keyed by target, questions by id, ratings by target, the
// reviewer by id with read marks merged by id (marks only accumulate), the
// reviewer settings as one entity (what a save sends back replaces it). Every
// list on the review is replaced as a whole, so an answer or question the
// server dropped never comes back from the cache. Commits are kept by the ref
// they were asked for by, with null for a ref that is none, so each ref is
// asked once.

import { ApolloClient, ApolloLink, HttpLink, InMemoryCache, gql, makeVar } from '@apollo/client';
import { BatchLink } from '@apollo/client/link/batch';
import { RetryLink } from '@apollo/client/link/retry';
import { print } from 'graphql';
import { createClient } from 'graphql-sse';
import { Observable, combineLatest, map, tap } from 'rxjs';
import { initial, reduce } from '../live/connection.mjs';

export const graphqlUrl = () => new URL('graphql', location.href).href;
// the window's fetch when the request goes, not when the client was made
const fetchNow = (...args) => fetch(...args);
export const REQUEST_TIMEOUT_MS = 20000;
// `fetchFn` (fetchNow), given up after `ms` and still cancelled by Apollo's
// own signal. A browser without AbortSignal.any (Safari before 17.4) or
// AbortSignal.timeout gets a controller of its own that a timer aborts and
// that follows Apollo's signal.
export const fetchWithin = (ms, fetchFn = fetchNow) => (uri, init = {}) => {
  const outer = init.signal;
  if (typeof AbortSignal.timeout === 'function' && (!outer || typeof AbortSignal.any === 'function')) {
    const limit = AbortSignal.timeout(ms);
    return fetchFn(uri, { ...init, signal: outer ? AbortSignal.any([outer, limit]) : limit });
  }
  const own = new AbortController();
  const stop = (reason) => {
    clearTimeout(timer);
    if (outer) outer.removeEventListener('abort', follow);
    own.abort(reason);
  };
  const follow = () => stop(outer.reason);
  const timer = setTimeout(() => stop(new DOMException('The request timed out.', 'TimeoutError')), ms);
  if (outer) {
    if (outer.aborted) follow();
    // eslint-disable-next-line no-restricted-syntax -- a signal, not the page
    else outer.addEventListener('abort', follow, { once: true });
  }
  return fetchFn(uri, { ...init, signal: own.signal });
};

// graphql-sse's Apollo link recipe; retrying is the page's (LiveRoot), not the link's
export class SSELink extends ApolloLink {
  constructor(options) {
    super();
    this.client = createClient(options);
  }

  request(operation) {
    const { query, variables, operationName, extensions } = operation;
    return new Observable((sink) => this.client.subscribe({ query: print(query), variables, operationName, extensions }, {
      next: (v) => sink.next(v),
      complete: () => sink.complete(),
      error: (e) => sink.error(e),
    }));
  }
}

// a failed attempt as connection.mjs counts it: an HTTP status when the server answered, else the network
export function failureOf(error) {
  const status = error && (error.statusCode ?? error.response?.status);
  return status ? { type: 'fail', status } : { type: 'fail', network: true };
}

const REFS_AT_ONCE = 40; // the server's own limit is 50
// Commits queries together, as few requests as the limit allows
export function batchCommits(operations, forwards) {
  const groups = [];
  operations.forEach((operation, i) => {
    const { refs } = operation.variables;
    const last = groups.at(-1);
    const all = new Set([...(last?.refs ?? []), ...refs]);
    const member = { i, refs: new Set(refs) };
    if (last && all.size <= REFS_AT_ONCE) {
      last.refs = all;
      last.members.push(member);
    } else groups.push({ operation, forward: forwards[i], refs: new Set(refs), members: [member] });
  });
  return combineLatest(groups.map(({ operation, forward, refs, members }) => {
    operation.variables = { refs: [...refs] };
    return forward(operation).pipe(map((result) => members.map((m) => [m.i, { ...result, data: result.data && { commits: result.data.commits.filter((c) => m.refs.has(c.ref)) } }])));
  })).pipe(map((answers) => answers.flat().sort(([a], [b]) => a - b).map(([, result]) => result)));
}

const replace = { merge: false };
const byRef = {
  keyArgs: false,
  merge: (existing = {}, incoming, { args, readField }) => ({
    ...existing,
    ...Object.fromEntries(args.refs.map((ref) => [ref, null])),
    ...Object.fromEntries(incoming.map((c) => [readField('ref', c), c])),
  }),
  read: (existing = {}, { args }) => (args.refs.every((ref) => ref in existing) ? args.refs.map((ref) => existing[ref]).filter(Boolean) : undefined),
};
const byId = {
  merge(existing = [], incoming, { readField }) {
    const marks = new Map();
    for (const m of existing) marks.set(readField('id', m), m);
    for (const m of incoming) marks.set(readField('id', m), m);
    return [...marks.values()];
  },
};

export const typePolicies = {
  Subscription: { fields: { events: { merge: false } } }, // each event stands alone
  Query: { fields: { review: { read: (_, { toReference }) => toReference({ __typename: 'Review' }) }, commits: byRef } },
  Commit: { keyFields: false },
  Review: {
    keyFields: [],
    fields: { revision: replace, notes: replace, items: replace, findings: replace, cards: replace, lists: replace, summaryLive: replace, answers: replace, questions: replace, stale: replace, attention: replace, problems: replace },
  },
  Reviewer: { keyFields: ['id'], fields: { seen: byId } },
  SeenMark: { keyFields: false },
  StaleQuestion: { keyFields: false },
  Answer: { keyFields: ['target'] },
  Question: { keyFields: ['id'] },
  Rating: { keyFields: ['target'] },
  ReviewerSettings: { keyFields: [], fields: { profile: replace } },
  Attention: { fields: { items: replace } },
};
export const possibleTypes = { ReviewEvent: ['StateChanged', 'FilesChanged', 'Heartbeat'] };

// { client, connection, writes }: the client, and its two reactive variables (the status link, above)
export function createApollo({ url = graphqlUrl, timeout = REQUEST_TIMEOUT_MS } = {}) {
  const connection = makeVar(initial);
  const writes = makeVar(0);
  const went = (ev) => connection(reduce(connection(), ev, Date.now()));

  const status = new ApolloLink((operation, forward) => {
    if (operation.operationType === 'mutation' && operation.operationName !== 'Visit') writes(writes() + 1); // a visit saves nothing of the reader's
    return forward(operation).pipe(tap({ next: () => went({ type: 'ok' }), error: (e) => went(failureOf(e)) }));
  });
  const retry = new RetryLink({
    attempts: { max: 8, retryIf: (_error, operation) => operation.operationName === 'MarkSeen' },
    delay: { initial: 1000, max: 30000, jitter: true },
  });
  const transport = ApolloLink.split(
    (operation) => operation.operationType === 'subscription',
    new SSELink({ url: () => url(), retryAttempts: 0, fetchFn: fetchNow }),
    new HttpLink({ uri: () => url(), fetch: fetchWithin(timeout) }),
  );

  const commits = ApolloLink.split((operation) => operation.operationName === 'Commits', new BatchLink({ batchMax: 0, batchHandler: batchCommits }));

  const client = new ApolloClient({
    link: ApolloLink.from([retry, commits, status, transport]),
    cache: new InMemoryCache({ typePolicies, possibleTypes }),
  });
  return { client, connection, writes };
}

// the operations in src/client/documents.mjs, parsed once
const parsed = new Map();
export const doc = (source) => {
  if (!parsed.has(source)) parsed.set(source, gql(source));
  return parsed.get(source);
};

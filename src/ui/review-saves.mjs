// The review controls' saves, as Apollo mutations (src/client/documents.mjs)
// over the folder's GraphQL API. The review's lists in the cache are the
// last StateChanged's; a save puts what it sent back into them at once, so
// every control on the target shows it before the next StateChanged
// replaces them.
//
// Each of these is the same function for as long as the page is open: what is
// saved now is read from the cache when it is called.
//
//   useSaveAnswer()   save(id, change, { seenVersion }) -> Promise of the answer saved;
//                     optimistic: the entry with `change` shows at once, and goes
//                     back to what is really saved if the save fails. `change`:
//                     the fields that change, or a function of the entry as it
//                     is when the save goes that returns them
//   useMarkSeen()     markSeen({ <id>: <what was read> }), optimistic; MarkSeen is
//                     the one operation the client retries (src/client/apollo.mjs)
//   useAsk()          ask(id, text, key) -> Promise of the question stored
//   useSendKeys()     { keyFor(what), done(what) }: the key a send of `what` (a
//                     target, a mode and the text) goes with, the same until it
//                     succeeds. A send the page gave up waiting for may still
//                     have been filed; sent again with its key, the server
//                     returns what it filed instead of asking twice.
//   useActOnProposal()  act(question, action, fp) -> Promise of { question, answer }
//   useCompleteReview()  [send, { loading, error, reset }]: tells the thread that asked for the review that it is
//                     complete, as this page shows it. `send` never rejects: the reason is in `error`

import { useCallback, useContext, useMemo, useState } from 'react';
import { useApolloClient, useMutation } from '@apollo/client/react';
import { doc } from '../client/apollo.mjs';
import { ACT_ON_PROPOSAL, ANSWER, ASK, COMPLETE_REVIEW, MARK_SEEN, REVIEW as REVIEW_QUERY } from '../client/documents.mjs';
import { ActionsContext } from '../doc/context.mjs';
import { useLive } from '../live/live-context.mjs';
import { entryWith, targetOf } from './review-index.mjs';

const REVIEW = { __typename: 'Review' };
const EDITABLE = ['verdict', 'answer', 'comment', 'cases', 'missing'];
const KEPT = ['outcome', 'outcomeTree', 'resolved', 'status', 'proposedBy', 'casesChanged', 'outdated', 'factors', 'decision', 'verdictAt'];

// whether the server keeps an entry: anything but its address
const hasContent = (a) => [...EDITABLE, 'outcome', 'factors', 'decision'].some((k) => (Array.isArray(a[k]) ? a[k].length : a[k] != null && a[k] !== ''));

// What AnswerInput carries of an entry: the target and the fields the reviewer edits.
// A verdict on findings goes only when it is what changes: the server keeps the one it has.
export function answerInput(id, entry, change = entry) {
  const input = { target: id };
  for (const k of EDITABLE) if (entry[k] != null) input[k] = entry[k];
  if (/^(finding|at):/.test(id)) {
    if ('verdict' in change) input.verdict = entry.verdict || null;
    else delete input.verdict;
  }
  return input;
}

// The answer as the server will send it back, for the optimistic cache.
function answerShape(id, entry) {
  const a = { __typename: 'Answer', target: id, note: null, on: null, at: null, finding: null, ...targetOf(id) };
  for (const k of [...EDITABLE, ...KEPT]) a[k] = entry[k] ?? null;
  a.outdated ??= []; // none of it, as the server sends it
  return a;
}

// The review's answers with `answer` in its place (or gone, when it is empty).
function putAnswer(cache, answer) {
  if (!answer) return;
  const keep = hasContent(answer);
  const ref = cache.identify(answer);
  cache.modify({
    id: cache.identify(REVIEW),
    fields: {
      answers(list = [], { readField, toReference }) {
        const i = list.findIndex((r) => readField('target', r) === answer.target);
        if (!keep) return i < 0 ? list : list.filter((_, j) => j !== i);
        const next = list.slice();
        if (i >= 0) next[i] = toReference(ref);
        else next.push(toReference(ref));
        return next;
      },
    },
  });
}
function putQuestion(cache, question) {
  if (!question) return;
  const ref = cache.identify(question);
  cache.modify({
    id: cache.identify(REVIEW),
    fields: {
      questions(list = [], { readField, toReference }) {
        return list.some((r) => readField('id', r) === question.id) ? list : [...list, toReference(ref)];
      },
    },
  });
}

// the review as the cache has it, what is still on its way included
const reviewIn = (client) => client.readQuery({ query: doc(REVIEW_QUERY) }, true)?.review ?? null;

export function useSaveAnswer() {
  const client = useApolloClient();
  const [mutate] = useMutation(doc(ANSWER));
  return useCallback((id, change, { seenVersion } = {}) => {
    const saved = reviewIn(client)?.answers.find((a) => a.target === id);
    const changed = typeof change === 'function' ? change(saved || {}) : change;
    const entry = entryWith(saved || targetOf(id), changed);
    return mutate({
      variables: { input: answerInput(id, entry, changed), ...(seenVersion != null ? { seenVersion } : {}) },
      optimisticResponse: { answer: answerShape(id, entry) },
      update: (cache, { data }) => putAnswer(cache, data && data.answer),
    }).then((r) => r.data.answer);
  }, [client, mutate]);
}

export function useMarkSeen() {
  const client = useApolloClient();
  const [mutate] = useMutation(doc(MARK_SEEN));
  return useCallback((marks) => {
    const reviewer = reviewIn(client)?.reviewer;
    const list = Object.entries(marks).map(([id, value]) => ({ id, value }));
    if (!list.length || !reviewer) return Promise.resolve(null);
    return mutate({
      variables: { marks: list },
      optimisticResponse: { markSeen: { __typename: 'Reviewer', id: reviewer.id, name: reviewer.name ?? null, seen: list.map((m) => ({ __typename: 'SeenMark', ...m })) } },
    }).catch(() => null); // tried again by the client; given up, the marks go back to unread
  }, [client, mutate]);
}

export function newSendKey() {
  if (globalThis.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

export function useSendKeys() {
  const [keys, setKeys] = useState({}); // what -> key, for sends not yet known to have arrived
  return useMemo(() => ({
    keyFor(what) {
      if (keys[what]) return keys[what];
      const key = newSendKey();
      setKeys((k) => (k[what] ? k : { ...k, [what]: key }));
      return key;
    },
    done(what) {
      setKeys((k) => {
        if (!(what in k)) return k;
        const { [what]: _gone, ...rest } = k;
        return rest;
      });
    },
  }), [keys]);
}

export function useAsk() {
  const [mutate] = useMutation(doc(ASK));
  return (id, text, key = null) => mutate({ variables: { target: id, text, key }, update: (cache, { data }) => putQuestion(cache, data && data.ask) }).then((r) => r.data.ask);
}

export function useActOnProposal() {
  const [mutate] = useMutation(doc(ACT_ON_PROPOSAL));
  const seenVersion = useContext(ActionsContext)?.verdictVersion ?? null; // what is recorded is on what this page shows
  return (question, action, fp) => mutate({
    variables: { question, action, fp, seenVersion },
    update: (cache, { data }) => putAnswer(cache, data && data.actOnProposal.answer),
  }).then((r) => r.data.actOnProposal);
}

export function useCompleteReview() {
  const { pageVersion } = useLive();
  const [mutate, { loading, error, reset }] = useMutation(doc(COMPLETE_REVIEW), {
    update: (cache, { data }) => {
      if (data) cache.modify({ id: cache.identify(REVIEW), fields: { completion: () => data.completeReview } });
    },
  });
  return [() => mutate({ variables: { seenVersion: pageVersion } }).catch(() => null), { loading, error, reset }];
}

// The browser side of the shared server's index page, bundled into
// src/build/hub.js and inlined into the page (src/review-hub.mjs).
//
// React takes over the list the server drew in #root, from the same cards:
// the page carries them as JSON, and they go into the Apollo cache first.
// Then the page keeps them up to date from the hub's API
// (src/hub-graphql.mjs): the subscription sends the whole list on each change
// and every 20 seconds, and each one replaces the cached list. A page shown
// again from the back-forward cache, or brought back into view, or back
// online, asks for the list at once and starts the subscription again: its
// stream may have died meanwhile. While the stream is down the page says so,
// and tries again every few seconds.

import { ApolloClient, ApolloLink, HttpLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider, useQuery, useSubscription } from '@apollo/client/react';
import { useEffect, useState } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { SSELink, doc, fetchWithin } from '../apollo.mjs';
import { REVIEWS, REVIEWS_LIVE } from './documents.mjs';
import { ReviewList } from './ReviewList.jsx';

export const HUB_DATA_ID = 'hub-data';
const RETRY_MS = 5000;
const url = () => new URL('/hub/graphql', location.href).href;

function createClient() {
  const transport = ApolloLink.split(
    (operation) => operation.operationType === 'subscription',
    new SSELink({ url, retryAttempts: 0 }),
    new HttpLink({ uri: url, fetch: fetchWithin(20000) }),
  );
  return new ApolloClient({
    link: transport,
    cache: new InMemoryCache({
      typePolicies: {
        Query: { fields: { reviews: { merge: false } } },
        ReviewCard: { keyFields: ['name'] },
        ReviewStatus: { keyFields: false },
      },
    }),
  });
}

function Live() {
  const { data, refetch } = useQuery(doc(REVIEWS), { fetchPolicy: 'cache-first' });
  const [lost, setLost] = useState(false);
  const { restart } = useSubscription(doc(REVIEWS_LIVE), {
    onData: ({ client, data: got }) => {
      setLost(false);
      if (got.data) client.writeQuery({ query: doc(REVIEWS), data: { reviews: got.data.reviews } });
    },
    onError: () => setLost(true),
    onComplete: () => setLost(true),
  });
  // a lost stream is tried again every few seconds
  useEffect(() => {
    if (!lost) return undefined;
    const t = setTimeout(restart, RETRY_MS);
    return () => clearTimeout(t);
  }, [lost, restart]);
  // shown again from the back-forward cache, in view again, back online: the list at once, and the stream again
  useEffect(() => {
    const again = () => {
      refetch().catch(() => setLost(true));
      restart();
    };
    const shown = (e) => { if (e.persisted) again(); };
    const visible = () => { if (document.visibilityState === 'visible') again(); };
    window.addEventListener('pageshow', shown);
    window.addEventListener('visibilitychange', visible);
    window.addEventListener('online', again);
    return () => {
      window.removeEventListener('pageshow', shown);
      window.removeEventListener('visibilitychange', visible);
      window.removeEventListener('online', again);
    };
  }, [refetch, restart]);
  return <ReviewList cards={data?.reviews ?? []} live={lost ? 'Not connected to the review server: this list may be out of date. Trying again…' : null} />;
}

function start() {
  // eslint-disable-next-line no-restricted-properties -- the server's JSON, outside what React draws
  const el = document.getElementById(HUB_DATA_ID);
  const root = document.getElementById('root'); // eslint-disable-line no-restricted-properties -- where React takes over
  if (!el || !root) return;
  const client = createClient();
  const cards = JSON.parse(el.textContent).map((c) => ({ __typename: 'ReviewCard', ...c, status: c.status && { __typename: 'ReviewStatus', ...c.status } }));
  client.writeQuery({ query: doc(REVIEWS), data: { reviews: cards } });
  hydrateRoot(root, (
    <ApolloProvider client={client}>
      <Live />
    </ApolloProvider>
  ));
}

start();

// A served page's live link to its server, around every part that needs it
// (inside the ApolloProvider): the one events subscription, the connection
// and the out-of-date notice, given to the parts under it through
// LiveContext (src/live/live-context.mjs: useLive()).
//
// The subscription's first event is the review as it is now, then each
// change; the Apollo cache takes every StateChanged (useReview() reads it).
// The connection is an Apollo reactive variable holding connection.mjs's
// state, moved on by the client's status link (how every operation went) and
// here by the subscription ending, failing or going silent. A phone that sleeps or changes network can leave the stream dead
// without an error, so the server sends a Heartbeat every 15 s and a stream
// with no event for `silentMs` (40 s) is dropped. A dropped stream is opened
// again after 1 s, 2 s, 4 s ... up to 30 s, and at once when the page comes
// back online or into view; never once the server has refused the page
// (expired: 403 or 421). Every new subscription starts with the review as it
// is, so nothing missed while away is assumed.
//
// Events: StateChanged (the review, which the cache takes), FilesChanged (the files the page is drawn from
// changed: the review is read again with the Review query; with
// `unreadable`, the server can't read them now), Heartbeat (only for the
// watchdog).
//
// The page is never reloaded by itself, except the error page, which reloads
// as soon as the review can be drawn: a newer version of the review (its
// version differs from the first one the page had) or newer code (a build
// other than the page's) only shows the notice, and so does a change the
// server can't read (FilesChanged with unreadable, or the Review query
// refused as UNAVAILABLE).
//
// Props:
//   connection, writes  the Apollo client's reactive variables (src/client/apollo.mjs)
//   config()        { error, build, silentMs? }: the page's settings, read when needed
//   text            { unreadable(reason) }: the notice's detail when the new version can't be read
//   contentDetail(review)  a sentence the notice adds about the new version, or null
//
// A change the reader made here that the document is drawn by (a rating they
// corrected) makes a new version too, of the reader's own making. ownChange(),
// called before it is sent, holds the notice back and gives { redraw, none }:
// redraw() reads the document and the review again, together, and the page is
// of that version from then on (it resolves to the review); none() when there
// was no change. A page that was out of date already stays so.

import { useApolloClient, useQuery, useReactiveVar } from '@apollo/client/react';
import { useCallback, useEffect, useReducer, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'react-router';
import { doc } from '../client/apollo.mjs';
import { REDRAW, REVIEW, REVIEW_EVENTS } from '../client/documents.mjs';
import { noticeInitial, noticeReduce, reduce } from '../live/connection.mjs';
import { LiveContext } from '../live/live-context.mjs';

export const SILENT_MS = 40000;

// The review as the last event (or query) left it in the cache, or null before the first.
export function useReview() {
  const { data } = useQuery(doc(REVIEW), { fetchPolicy: 'cache-only' });
  return (data && data.review) || null;
}

// the document's part of Review.version: what comes back to the reviewer on a finding shows without a reload
const drawnVersion = (v) => v.split('.')[0];

export function LiveRoot({ connection: connectionVar, writes, config, text, contentDetail = () => null, children }) {
  const client = useApolloClient();
  const cfg = () => config() || {};
  const connection = useReactiveVar(connectionVar);
  const feed = useCallback((ev) => connectionVar(reduce(connectionVar(), ev, Date.now())), [connectionVar]);
  const written = useReactiveVar(writes);
  const { search } = useLocation();
  const [notice, dispatchNotice] = useReducer(noticeReduce, noticeInitial);
  const [unreadable, setUnreadable] = useState(null); // why the server can't read the new version
  const [generation, setGeneration] = useState(0); // the subscription's; a new one restarts it
  const [ended, setEnded] = useState(false); // the subscription ended and waits to start again
  const [failures, setFailures] = useState(0); // in a row, for the wait before the next try
  const review = useReview();
  const [pageVersion, setPageVersion] = useState(null);
  const [redrawing, setRedrawing] = useState(false);
  const reviewVersion = review ? drawnVersion(review.version) : null;
  if (review && pageVersion === null) setPageVersion(reviewVersion);
  const expired = connection.status === 'expired';

  function reload(params) {
    if (!params || typeof params !== 'object') return window.location.reload();
    const p = new URLSearchParams(search);
    for (const [k, v] of Object.entries(params)) p.set(k, v);
    return window.location.assign(`?${p.toString()}`); // the page itself again, not an entry of the router's
  }
  // before the change is sent: the version it makes is the page's own
  function ownChange() {
    if (!review || reviewVersion !== pageVersion) return { redraw: () => Promise.resolve(null), none: () => {} };
    setRedrawing(true);
    const none = () => setRedrawing(false);
    return {
      none,
      redraw: () => client.query({ query: doc(REDRAW), fetchPolicy: 'network-only' }).then(({ data }) => {
        flushSync(() => {
          setPageVersion(drawnVersion(data.review.version));
          none();
        });
        return data.review;
      }, () => {
        none(); // the notice says there is a newer version
        return null;
      }),
    };
  }
  const restart = () => {
    setEnded(false);
    setGeneration((g) => g + 1);
  };

  // a save from an out-of-date page brings back its notice
  useEffect(() => {
    if (written) dispatchNotice({ type: 'write' });
  }, [written]);
  // "Reconnected" shows briefly, then the state goes back to plain connected
  useEffect(() => {
    if (connection.status !== 'connected' || !connection.recovered) return undefined;
    const t = setTimeout(() => feed({ type: 'ok' }), 3000);
    return () => clearTimeout(t);
  }, [connection, feed]);

  // the subscription, with its watchdog
  useEffect(() => {
    if (expired) return undefined; // the server refuses this page: trying again is pointless
    let done = false;
    let watchdog = 0;
    let sub = null;
    const end = () => {
      if (done) return;
      done = true;
      clearTimeout(watchdog);
      if (sub) sub.unsubscribe();
      feed({ type: 'drop' });
      setFailures((n) => n + 1);
      setEnded(true);
    };
    const alive = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(end, cfg().silentMs || SILENT_MS);
    };
    // the review read again, after FilesChanged: the cache takes it
    const reread = () => client.query({ query: doc(REVIEW), fetchPolicy: 'network-only' }).then(() => {
      if (cfg().error) return reload(); // the review can be drawn again
      setUnreadable(null);
      return undefined;
    }, (e) => {
      // the server can't read the new version, so it isn't holding a copy of the old one either
      const refused = e && e.errors && e.errors.find((x) => x.extensions && x.extensions.code === 'UNAVAILABLE');
      if (refused && !cfg().error) setUnreadable(String(refused.message).split('\n')[0].slice(0, 300));
    });
    const receive = (event) => {
      if (event.__typename === 'StateChanged') {
        if (cfg().error) return reload(); // the review can be drawn again
        setUnreadable(null);
      } else if (event.__typename === 'FilesChanged') {
        // the files changed: read the review again (a new version shows the notice); or the server already knows it can't
        if (!event.unreadable) reread();
        else if (!cfg().error) setUnreadable(String(event.unreadable).split('\n')[0].slice(0, 300));
      }
      return undefined;
    };
    alive();
    // a GraphQL error in an event is the review's problem, not the stream's: what came is used
    sub = client.subscribe({ query: doc(REVIEW_EVENTS), errorPolicy: 'all' }).subscribe({
      next: (result) => {
        if (done) return;
        if (!result.data || !result.data.events) return end();
        alive();
        setFailures(0);
        receive(result.data.events);
      },
      error: end,
      complete: end,
    });
    if (done) sub.unsubscribe();
    return () => {
      done = true;
      clearTimeout(watchdog);
      sub.unsubscribe();
    };
  }, [client, generation, expired]); // eslint-disable-line react-hooks/exhaustive-deps -- for a change of these alone, with the rest as it is then

  // a subscription that ended starts again: 1 s, 2 s, 4 s ... up to 30 s
  useEffect(() => {
    if (!ended || expired) return undefined;
    const t = setTimeout(restart, Math.min(30000, 1000 * 2 ** Math.max(0, failures - 1)));
    return () => clearTimeout(t);
  }, [ended, expired, failures]);

  // a page back online or in view again starts it again at once: a sleeping phone's stream may be dead
  useEffect(() => {
    if (expired) return undefined;
    const again = () => {
      setFailures(0);
      restart();
    };
    const visible = () => { if (document.visibilityState === 'visible') again(); };
    const shown = (e) => { if (e.persisted) again(); };
    const focused = () => { if (ended) again(); };
    window.addEventListener('visibilitychange', visible);
    window.addEventListener('online', again);
    window.addEventListener('pageshow', shown);
    window.addEventListener('focus', focused);
    return () => {
      window.removeEventListener('visibilitychange', visible);
      window.removeEventListener('online', again);
      window.removeEventListener('pageshow', shown);
      window.removeEventListener('focus', focused);
    };
  }, [expired, ended]);

  // the notice: a version other than the first, code other than the page's, a version that can't be read
  useEffect(() => {
    if (review && pageVersion !== null && !redrawing && reviewVersion !== pageVersion) dispatchNotice({ type: 'content', target: reviewVersion, detail: contentDetail(review) });
  }, [review, pageVersion, redrawing]); // eslint-disable-line react-hooks/exhaustive-deps -- for a change of these alone, with the rest as it is then
  useEffect(() => {
    const build = cfg().build;
    if (review && build && review.build && review.build !== build) dispatchNotice({ type: 'build', target: review.build });
  }, [review]); // eslint-disable-line react-hooks/exhaustive-deps -- for a change of these alone, with the rest as it is then
  useEffect(() => {
    if (unreadable) dispatchNotice({ type: 'content', target: 'unreadable', detail: text.unreadable(unreadable) });
  }, [unreadable]); // eslint-disable-line react-hooks/exhaustive-deps -- for a change of these alone, with the rest as it is then

  const value = { connection, notice, unreadable: Boolean(unreadable), pageVersion, dismiss: () => dispatchNotice({ type: 'dismiss' }), reload, ownChange };
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

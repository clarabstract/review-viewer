// The browser side of every page the review server serves, and of a
// ReviewDoc page anywhere: bundled with React into build/client.js and
// inlined once (src/client-tag.mjs), before the page's other scripts.
//
// When it loads, it draws the contents sidebar again as a live React
// component (the server drew it once, for a page without scripts),
// synchronously, and the phone menu around it (src/ui/Menu.jsx), so the
// scripts after it find both in place, and gives the page what the client
// scripts ask of it and the reader's place (window.reviewPage, page.jsx). Once
// the page is all there, and only on a page the review server serves
// (window.REVIEW_SERVER), it makes the Apollo Client for the folder's GraphQL
// API (apollo.mjs) and draws, inside its provider, the page's LiveRoot
// (src/ui/LiveRoot.jsx: the events subscription, the connection and the
// out-of-date notice), and under it, on any page but the error page, the
// banner and the notice (src/ui/Banner.jsx), the attention pills, the
// progress widget and the reviewer settings, the ask and comment actions, and
// the note controls, all reading the review from the client's cache and
// saving through it, the review controls with what they share
// (src/ui/ReviewShared.jsx) held around them.

import { ApolloProvider } from '@apollo/client/react';
import { useEffect, useMemo, useState } from 'react';
import { pageIndex } from '../doc-index.mjs';
import { Sidebar } from '../doc/Sidebar.jsx';
import { selectReview } from '../select-review.mjs';
import { ReviewBars } from '../ui/Banner.jsx';
import { LiveRoot, useReview } from '../ui/LiveRoot.jsx';
import { Attention } from '../ui/Attention.jsx';
import { mountChanges } from '../ui/Changes.jsx';
import { mountMenu } from '../ui/Menu.jsx';
import { CommitsContext, GitRefs } from '../ui/GitRefs.jsx';
import { ItemActions } from '../ui/ItemActions.jsx';
import { NoteControls } from '../ui/NoteControls.jsx';
import { usePageShared } from '../ui/PageShared.jsx';
import { ReviewShared } from '../ui/ReviewShared.jsx';
import { CSS } from '../ui/css.mjs';
import { createCommits } from '../ui/git-refs.mjs';
import { ItemStates, ProgressWidget } from '../ui/ProgressWidget.jsx';
import { ReviewerSettings } from '../ui/ReviewerSettings.jsx';
import { revisionDetail, STORE_TEXT, wordsOf } from '../ui/words.mjs';
import { createApollo, doc } from './apollo.mjs';
import { COMMITS } from './documents.mjs';
import { createMounts, whenReady } from './mounts.jsx';
import { installFill, installLegendKeys } from './fill.mjs';
import { claimPage, mountPage } from './page.jsx';

// before anything else touches window.reviewPage: null when the page has its own
const page = claimPage();

// the widget draws its foot, then the settings button goes in it
function ReviewTools() {
  const [foot, setFoot] = useState(null);
  // a page with a header place for tools gets the settings there, as a gear
  const [head] = useState(() => document.querySelector('[data-head-tools]'));
  return (
    <>
      <ProgressWidget footRef={setFoot} />
      <ItemStates />
      <ReviewerSettings foot={foot} head={head} />
    </>
  );
}

// the commits query as createCommits asks it: { ref: commit } for the refs that are commits
const commitsFrom = (client) => (refs) => client
  .query({ query: doc(COMMITS), variables: { refs }, fetchPolicy: 'network-only' })
  .then((r) => Object.fromEntries(r.data.commits.map((c) => [c.ref, c])));

const style = document.createElement('style');
style.textContent = CSS;
document.head.appendChild(style);

const mounts = createMounts();

// the sidebar, live: it replaces what the server drew in the island
const island = document.querySelector('[data-island="sidebar"]');
const data = document.getElementById('review-doc-nav');
if (island && data) {
  const nav = JSON.parse(data.textContent);
  island.textContent = '';
  // the server's settings come in a script after this one, so the link to the shared server's index waits for them
  whenReady(() => mounts.add('sidebar', <Sidebar nav={nav} live indexHref={window.REVIEW_SERVER?.hub ? '/' : null} />, island, { sync: true }));
}
// the phone menu around the contents, unless the page's own menu script has it
mountMenu(mounts);

// The reader's place from before a reload goes back once, after the first
// review is in and drawn (the actions and controls it adds move what is
// below them).
function RestorePlace() {
  const review = useReview();
  const [placed, setPlaced] = useState(false);
  useEffect(() => {
    if (!review || placed) return;
    setPlaced(true);
    setTimeout(() => { if (window.reviewPage && window.reviewPage.restoreScroll) window.reviewPage.restoreScroll(); });
  }, [review, placed]);
  return null;
}

// A static copy has no review: what there is to decide comes from the page's own index, with no answers.
function StaticReview({ index }) {
  const { setFirst } = usePageShared();
  const selection = useMemo(() => selectReview(index), [index]);
  useEffect(() => setFirst(selection.first), [setFirst, selection]);
  return null;
}

// copies of an item's parts fill from the item when opened
whenReady(() => installFill());
// diagram keys fold on narrow screens
whenReady(() => installLegendKeys());
// the reader's place and the page's other behaviours, unless the page has its own
whenReady(() => mountPage(mounts, page));

whenReady(() => {
  const served = Boolean(window.REVIEW_SERVER); // else a static copy of the page
  // the page's link to the folder's GraphQL API and its live connection, around every part that needs the server
  const apollo = served ? createApollo() : null;
  const commits = served && !window.REVIEW_SERVER.error ? createCommits(commitsFrom(apollo.client)) : null;
  // what changed, when the page carries a ReviewDoc's comparison (static copies too)
  mountChanges(mounts, { commits });
  if (!served) {
    const index = pageIndex();
    if (index) mounts.add('static-review', <StaticReview index={index} />, document.body);
    return;
  }
  const liveProps = {
    status: apollo.status,
    config: () => window.REVIEW_SERVER,
    text: STORE_TEXT,
    contentDetail: (r) => revisionDetail(r.revision, wordsOf(window.REVIEW_SERVER)),
    beforeReload: () => { if (window.reviewPage && window.reviewPage.savePlace) window.reviewPage.savePlace(); },
  };
  mounts.serve((children) => <ApolloProvider client={apollo.client}><LiveRoot {...liveProps}><ReviewShared>{children}</ReviewShared></LiveRoot></ApolloProvider>);
  // the banner and the out-of-date notice, pinned over the top; the error page only waits for a reload
  if (window.REVIEW_SERVER.error) return;
  mounts.add('bars', <ReviewBars />, document.body, { served: true });
  mounts.add('place', <RestorePlace />, document.body, { served: true });
  // commits named on the page show their message on hover or tap
  mounts.add('git-refs', <GitRefs commits={commits} />, document.body, { served: true });
  // the attention pills on rated targets and the popup that says why
  mounts.add('attention', <CommitsContext.Provider value={commits}><Attention /></CommitsContext.Provider>, document.body, { served: true });
  // the progress widget, and the reviewer settings: a button in the widget's foot
  const host = document.createElement('div');
  host.setAttribute('data-rv-mount', '');
  document.body.appendChild(host);
  mounts.add('progress', <CommitsContext.Provider value={commits}><ReviewTools /></CommitsContext.Provider>, host, { served: true });
  // Ask and Comment on every target, the panel they open, and the outcomes under notes
  mounts.add('actions', <CommitsContext.Provider value={commits}><ItemActions /></CommitsContext.Provider>, document.body, { served: true });
  // verdicts, answers, findings, and cases, in the page itself
  mounts.add('controls', <NoteControls />, document.body, { served: true });
});

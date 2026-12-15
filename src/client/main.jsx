// The browser side of every page the review server serves, and of a
// ReviewDoc page anywhere: bundled with React into build/client.js and
// inlined once (src/client-tag.mjs).
//
// Once the page is all there, React takes over the tree the server drew in
// #root (src/doc/App.jsx), from the same document: the page carries it as
// JSON (src/document-data.mjs). On a page the review server serves
// (window.REVIEW_SERVER) it goes into the Apollo cache first and is read from
// there; a static copy has no server, so no client, and hands it on directly.
//
// Around the tree, on a served page: the Apollo Client for the folder's
// GraphQL API (apollo.mjs), the page's LiveRoot (src/ui/LiveRoot.jsx: the
// events subscription, the connection and the out-of-date notice) and what
// the review controls share (src/ui/ReviewShared.jsx). At its end, what
// floats over the page or draws nothing (Overlays), once React has the page.
//
// A served page without a document (one its adapter drew itself, and the
// error page, which only waits for a reload) gets the same around nothing,
// in an element of its own: the overlays, and no controls on the page.

import { ApolloProvider, useQuery } from '@apollo/client/react';
import { useContext, useEffect, useMemo, useState } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { App } from '../doc/App.jsx';
import { ReviewContext } from '../doc/context.mjs';
import { useHydrated } from '../doc/hooks.mjs';
import { pageDocument, partsOf } from '../document-data.mjs';
import { selectReview } from '../select-review.mjs';
import { Attention } from '../ui/Attention.jsx';
import { ReviewBars } from '../ui/Banner.jsx';
import { Changes, changesConfig } from '../ui/Changes.jsx';
import { GitRefs } from '../ui/GitRefs.jsx';
import { LiveRoot, useReview } from '../ui/LiveRoot.jsx';
import { PageShared, usePageShared } from '../ui/PageShared.jsx';
import { Panel } from '../ui/Panel.jsx';
import { ProgressWidget } from '../ui/ProgressWidget.jsx';
import { CommitsContext } from '../ui/Refs.jsx';
import { ReviewShared } from '../ui/ReviewShared.jsx';
import { ReviewerSettings } from '../ui/ReviewerSettings.jsx';
import { CSS } from '../ui/css.mjs';
import { createCommits } from '../ui/git-refs.mjs';
import { revisionDetail, STORE_TEXT, wordsOf } from '../ui/words.mjs';
import { createApollo, doc } from './apollo.mjs';
import { DiagramViewer } from './DiagramViewer.jsx';
import { COMMITS, DOCUMENT } from './documents.mjs';
import { PAGE_CSS } from './page-css.mjs';
import { OpenFolded } from './OpenFolded.jsx';
import { Peek } from './Peek.jsx';
import { ReaderPlace } from './ReaderPlace.jsx';

// what the parts of the page ask of each other by name: jumpTo, savePlace, restoreScroll (ReaderPlace.jsx), hidePeek, closeViewer.
// A page that set its own before the bundle ran keeps the reader's place itself.
const keepsPlace = Boolean(window.reviewPage?.savePlace);
const page = (window.reviewPage ??= {});

const style = document.createElement('style');
style.textContent = CSS + PAGE_CSS;
document.head.appendChild(style);

// the commits query as createCommits asks it: { ref: commit } for the refs that are commits
const commitsFrom = (client) => (refs) => client
  .query({ query: doc(COMMITS), variables: { refs }, fetchPolicy: 'network-only' })
  .then((r) => Object.fromEntries(r.data.commits.map((c) => [c.ref, c])));

// The reader's place from before a reload goes back once, after the first
// review is in and drawn (the controls it adds move what is below them).
function RestorePlace() {
  const review = useReview();
  const [placed, setPlaced] = useState(false);
  useEffect(() => {
    if (!review || placed) return;
    setPlaced(true);
    setTimeout(() => page.restoreScroll?.());
  }, [review, placed]);
  return null;
}

// A static copy has no review: what there is to decide comes from the document, with no answers.
function StaticFirst({ document }) {
  const { setFirst } = usePageShared();
  const first = useMemo(() => selectReview(partsOf(document)).first, [document]);
  useEffect(() => setFirst(first), [setFirst, first]);
  return null;
}

// What every ReviewDoc page has: the reader's place, previews, diagrams full-screen.
const PageOverlays = () => (
  <>
    {!keepsPlace && <ReaderPlace page={page} />}
    <OpenFolded />
    <DiagramViewer page={page} />
    <Peek page={page} />
  </>
);

// What a served page has.
function ServedOverlays({ commits, settingsInWidget = false }) {
  const ready = useContext(ReviewContext) !== null;
  return (
    <>
      <ReviewBars />
      <RestorePlace />
      <GitRefs commits={commits} />
      <Attention />
      <ProgressWidget foot={settingsInWidget ? <ReviewerSettings /> : null} />
      {ready && <Panel />}
    </>
  );
}

// nothing until React has the page: the server drew none of it
const OnceHydrated = ({ children }) => (useHydrated() ? children : null);

const closePreview = () => page.hidePeek?.();
const SETTINGS = <OnceHydrated><ReviewerSettings gear /></OnceHydrated>;

function ServedPage({ commits, changes }) {
  const { data } = useQuery(doc(DOCUMENT), { fetchPolicy: 'cache-only' });
  return (
    <App document={data.document} indexHref={window.REVIEW_SERVER.hub ? '/' : null} tools={SETTINGS} onMenu={closePreview}>
      <OnceHydrated>
        <PageOverlays />
        <ServedOverlays commits={commits} />
        {changes && <Changes cfg={changes} />}
      </OnceHydrated>
    </App>
  );
}

function StaticPage({ document, changes }) {
  return (
    <App document={document} onMenu={closePreview}>
      <OnceHydrated>
        <PageOverlays />
        <StaticFirst document={document} />
        {changes && <Changes cfg={changes} />}
      </OnceHydrated>
    </App>
  );
}

function start() {
  const server = window.REVIEW_SERVER; // none on a static copy
  const shown = pageDocument();
  if (!server && !shown) return;
  const changes = changesConfig();
  let tree;
  if (server) {
    const { client, status } = createApollo();
    if (shown) client.writeQuery({ query: doc(DOCUMENT), data: { document: shown } });
    const commits = server.error ? null : createCommits(commitsFrom(client));
    const live = {
      status,
      config: () => window.REVIEW_SERVER,
      text: STORE_TEXT,
      contentDetail: (r) => revisionDetail(r.revision, wordsOf(window.REVIEW_SERVER)),
      beforeReload: () => page.savePlace?.(),
    };
    tree = (
      <ApolloProvider client={client}>
        <LiveRoot {...live}>
          <ReviewShared>
            <CommitsContext.Provider value={commits}>
              {shown ? <ServedPage commits={commits} changes={changes} /> : server.error ? null : <>{!keepsPlace && <ReaderPlace page={page} />}<ServedOverlays commits={commits} settingsInWidget /></>}
            </CommitsContext.Provider>
          </ReviewShared>
        </LiveRoot>
      </ApolloProvider>
    );
  } else tree = <StaticPage document={shown} changes={changes} />;
  tree = <PageShared>{tree}</PageShared>;
  if (shown) {
    hydrateRoot(document.getElementById('root'), tree);
    return;
  }
  const host = document.createElement('div');
  document.body.appendChild(host);
  createRoot(host).render(tree);
}

// the server's settings come in a script after this one
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

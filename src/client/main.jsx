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
// the review controls share (src/ui/ReviewShared.jsx). Around every page,
// React Router has the address. Inside what the page shows (PageState in
// src/doc/App.jsx) come the reader's place (ReaderPlace.jsx) and the
// comparison (src/ui/Changes.jsx) and the previews (Previews.jsx), then the page itself, and what floats
// over it, once React has the page.
//
// The error page is the one served page without a document: React takes over
// its message (src/doc/ErrorPage.jsx), and it only waits for a reload.

import { ApolloProvider, useQuery } from '@apollo/client/react';
import { useContext, useMemo, useState } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { PageState, PageTree } from '../doc/App.jsx';
import { ReviewContext } from '../doc/context.mjs';
import { ErrorPage } from '../doc/ErrorPage.jsx';
import { useHydrated } from '../doc/hooks.mjs';
import { pageDocument, partsOf } from '../document-data.mjs';
import { selectReview } from '../select-review.mjs';
import { Attention } from '../ui/Attention.jsx';
import { ReviewBars } from '../ui/Banner.jsx';
import { Changes, changesConfig } from '../ui/Changes.jsx';
import { CommitRef } from '../ui/CommitRef.jsx';
import { LiveRoot } from '../ui/LiveRoot.jsx';
import { Overlays } from '../ui/Overlays.jsx';
import { Panel } from '../ui/Panel.jsx';
import { ProgressWidget } from '../ui/ProgressWidget.jsx';
import { CommitsContext } from '../ui/Refs.jsx';
import { useCommits } from './commits.mjs';
import { ReviewerSettings } from '../ui/ReviewerSettings.jsx';
import { ReviewShared } from '../ui/ReviewShared.jsx';
import { revisionDetail, STORE_TEXT, wordsOf } from '../ui/words.mjs';
import { createApollo, doc } from './apollo.mjs';
import { DiagramViewer } from './DiagramViewer.jsx';
import { DOCUMENT } from './documents.mjs';
import { PreviewPopover, Previews } from './Previews.jsx';
import { ReaderPlace } from './ReaderPlace.jsx';

// What floats over the page (src/ui/Overlays.jsx says which is on top).
function Floating({ served }) {
  const ready = useContext(ReviewContext) !== null;
  const [bars, setBars] = useState(0); // how high the bars at the top are
  return (
    <>
      <PreviewPopover />
      {served && (
        <>
          <ReviewBars height={bars} onHeight={setBars} />
          <Attention />
          <ProgressWidget />
          {ready && <Panel under={bars} />}
        </>
      )}
    </>
  );
}

const COMMITS = { useCommits, CommitRef };

// nothing until React has the page: the server drew none of it
const OnceHydrated = ({ children }) => (useHydrated() ? children : null);
const SETTINGS = <OnceHydrated><ReviewerSettings /></OnceHydrated>;

const Page = ({ document, changes, served = false, ...tree }) => (
  <PageState document={document}>
    <ReaderPlace>
      <Changes cfg={changes}>
        <Previews>
          <DiagramViewer>
            <Overlays page={<PageTree served={served} {...tree} />}>
              <OnceHydrated><Floating served={served} /></OnceHydrated>
            </Overlays>
          </DiagramViewer>
        </Previews>
      </Changes>
    </ReaderPlace>
  </PageState>
);

function ServedPage({ changes }) {
  const { data } = useQuery(doc(DOCUMENT), { fetchPolicy: 'cache-only' });
  return <Page document={data.document} changes={changes} served indexHref={window.REVIEW_SERVER.hub ? '/' : null} tools={SETTINGS} />;
}

// A static copy has no review: what there is to decide comes from the document, with no answers.
function StaticPage({ document, changes }) {
  const first = useMemo(() => selectReview(partsOf(document)).first, [document]);
  return <Page document={document} changes={changes} first={first} />;
}

function start() {
  const server = window.REVIEW_SERVER; // none on a static copy
  const shown = pageDocument();
  if (!server && !shown) return;
  const changes = changesConfig();
  let tree;
  if (server) {
    const { client, connection, writes } = createApollo();
    if (shown) client.writeQuery({ query: doc(DOCUMENT), data: { document: shown } });
    const live = {
      connection,
      writes,
      config: () => window.REVIEW_SERVER,
      text: STORE_TEXT,
      contentDetail: (r) => revisionDetail(r.revision, wordsOf(window.REVIEW_SERVER)),
    };
    tree = (
      <ApolloProvider client={client}>
        <LiveRoot {...live}>
          <ReviewShared>
            <CommitsContext.Provider value={COMMITS}>
              {shown ? <ServedPage changes={changes} /> : <ErrorPage message={server.message} />}
            </CommitsContext.Provider>
          </ReviewShared>
        </LiveRoot>
      </ApolloProvider>
    );
  } else tree = <StaticPage document={shown} changes={changes} />;
  // not in transitions: a jump scrolls to what it has just drawn
  tree = <BrowserRouter useTransitions={false}>{tree}</BrowserRouter>;
  // eslint-disable-next-line no-restricted-properties -- where React starts
  const root = document.getElementById('root');
  hydrateRoot(root, tree);
}

// the server's settings come in a script after this one
// (DOMContentLoaded is the document's, and reaches the window)
if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start, { once: true });
else start();

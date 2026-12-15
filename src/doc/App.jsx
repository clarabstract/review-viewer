// The whole page as one React tree: the server draws it into #root
// (review-doc.mjs), and the browser takes it over there (src/client/main.jsx)
// with the same document. What only the browser has (the review, what is
// remembered, the window's width) shows after that, so both draw the same
// thing first.
//
// PageState holds what the page shows of the document: the detail view, the
// folds, Hide finished items, and where everything is. PageTree draws it.
// Between the two, the browser puts what knows the address and the server
// (ReaderPlace.jsx, Changes.jsx).

import { useCallback, useContext, useMemo, useState } from 'react';
import useLocalStorageState from 'use-local-storage-state';
import { Menu, useInMenu } from '../ui/Menu.jsx';
import { Contents, useContents } from './Contents.jsx';
import { ChangesContext, DocumentContext, FiltersContext, ReviewContext, SpotsContext, ViewContext, documentValue } from './context.mjs';
import { Folds } from './Folds.jsx';
import { useHydrated } from './hooks.mjs';
import { Header, Main } from './Page.jsx';
import { createSpots } from './spots.mjs';

// the detail view chosen on any page of this browser, kept as its bare name
// for the next one to open: pages already open stay as they are
const KEPT = { storageSync: false, serializer: { parse: String, stringify: String } };
function useDetailView(hydrated) {
  const [kept, keep] = useLocalStorageState('review-view', KEPT);
  // `kept` is read again whenever this is drawn, and another page may have changed it since: it counts once
  const [chosen, setChosen] = useState(null);
  if (hydrated && chosen === null) setChosen(['high', 'default', 'all'].includes(kept) ? kept : 'default');
  const choose = useCallback((next) => {
    setChosen(next);
    keep(next);
  }, [keep]);
  return [chosen ?? 'default', choose];
}

export function PageState({ document, children }) {
  const value = useMemo(() => documentValue(document), [document]);
  const [spots] = useState(createSpots);
  const [openOnly, setOpenOnly] = useState(false);
  const hydrated = useHydrated();
  const [detail, chooseView] = useDetailView(hydrated);
  const filters = useMemo(() => ({ openOnly, setOpenOnly, chooseView }), [openOnly, chooseView]);
  const view = hydrated && value.nav?.view === 'ctl' ? detail : null;
  return (
    <DocumentContext.Provider value={value}>
      <SpotsContext.Provider value={spots}>
        <FiltersContext.Provider value={filters}>
          <ViewContext.Provider value={view}>
            <Folds view={view}>{children}</Folds>
          </ViewContext.Provider>
        </FiltersContext.Provider>
      </SpotsContext.Provider>
    </DocumentContext.Provider>
  );
}

//   indexHref  the shared server's list of reviews, if there is one
//   tools      what goes at the end of the header (the reviewer settings)
//   first      how many things rated Look are left to decide, when there is no review to say
export function PageTree({ indexHref = null, tools, first = null }) {
  const { nav } = useContext(DocumentContext);
  const contents = useContents(nav);
  const inMenu = useInMenu();
  const hydrated = useHydrated();
  const view = useContext(ViewContext);
  const review = useContext(ReviewContext);
  const changes = useContext(ChangesContext);
  const list = nav && (
    <nav className="toc-nav" aria-label="Contents">
      <Contents nav={nav} contents={contents} indexHref={hydrated ? indexHref : null} />
    </nav>
  );
  const at = nav?.sections.find((s) => s.dom === contents.where.section);
  return (
    <>
      {nav && (
        <Menu inMenu={inMenu} where={at ? `${at.num != null ? `${at.num}. ` : ''}${at.title}` : ''} view={view} first={review ? review.selection.first : first} changes={changes?.tally ? changes : null}>
          {list}
        </Menu>
      )}
      <div className="page">
        <Header tools={tools} />
        <div className="layout">
          {!inMenu && list}
          <Main />
        </div>
      </div>
    </>
  );
}

// the page as the server draws it
export const App = ({ document }) => (
  <PageState document={document}>
    <PageTree />
  </PageState>
);

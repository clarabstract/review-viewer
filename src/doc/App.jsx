// The whole page as one React tree: the server draws it into #root
// (review-doc.mjs), and the browser takes it over there (src/client/main.jsx)
// with the same document. What only the browser has (the review, what is
// remembered, the window's width) shows after that, so both draw the same
// thing first.
//
// PageState holds what the page shows of the document: the detail view, the
// folds, what is hidden, and where everything is. PageTree draws it.
// Between the two, the browser puts what knows the address and the server
// (ReaderPlace.jsx, Changes.jsx).

import { useCallback, useContext, useMemo, useRef, useState } from 'react';
import useLocalStorageState from 'use-local-storage-state';
import { Menu, useInMenu } from '../ui/Menu.jsx';
import { Contents, useContents } from './Contents.jsx';
import { ChangesContext, DocumentContext, FiltersContext, HiddenContext, ReviewContext, SpotsContext, ViewContext, documentValue } from './context.mjs';
import { Folds } from './Folds.jsx';
import { pendingTargets, useHiding } from './hidden.mjs';
import { useHydrated } from './hooks.mjs';
import { KindIcons } from './icons.jsx';
import { Header, Main } from './Page.jsx';
import { createSpots } from './spots.mjs';

// Something chosen on any page of this browser, kept as bare text for the next
// one to open: pages already open stay as they are.
const KEPT = { storageSync: false, serializer: { parse: String, stringify: String } };
function useKeptChoice(key, choices, hydrated) {
  const [first] = choices; // until something is chosen, and on the server
  const [kept, keep] = useLocalStorageState(key, KEPT);
  // `kept` is read again whenever this is drawn, and another page may have changed it since: it counts once
  const [chosen, setChosen] = useState(null);
  if (hydrated && chosen === null) setChosen(choices.includes(kept) ? kept : first);
  const choose = useCallback((next) => {
    setChosen(next);
    keep(next);
  }, [keep]);
  return [chosen ?? first, choose];
}
const VIEWS = ['default', 'high', 'all'];
const NONE = new Set();
const HIDE = ['show', 'hide'];

export function PageState({ document, children }) {
  const value = useMemo(() => documentValue(document), [document]);
  const [spots] = useState(createSpots);
  const hydrated = useHydrated();
  const [detail, chooseView] = useKeptChoice('review-view', VIEWS, hydrated);
  const [approved, chooseApproved] = useKeptChoice('review-approved', HIDE, hydrated);
  const hideApproved = approved === 'hide';
  const setHideApproved = useCallback((on) => chooseApproved(on ? 'hide' : 'show'), [chooseApproved]);
  // not kept: it can leave out most of a page, and only the progress panel says it is on
  const [openOnly, setOpenOnly] = useState(false);
  // What had something new or waiting on it at any time on this visit: nothing
  // leaves it out until the page is loaded again, so that reading an outcome
  // doesn't take it away as it is read (hidden.mjs).
  const review = useContext(ReviewContext);
  const [held, setHeld] = useState(NONE);
  const more = review ? pendingTargets(review).filter((t) => !held.has(t)) : [];
  if (more.length) setHeld(new Set([...held, ...more]));
  const filters = useMemo(() => ({ openOnly, setOpenOnly, hideApproved, setHideApproved, chooseView, held }), [openOnly, hideApproved, setHideApproved, chooseView, held]);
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
//   served     the page is the review server's: the progress widget floats over it
//   first      how many things rated Look are left to decide, when there is no review to say
export function PageTree({ indexHref = null, tools, served = false, first = null }) {
  const { nav } = useContext(DocumentContext);
  const contents = useContents(nav);
  const inMenu = useInMenu();
  const hydrated = useHydrated();
  const view = useContext(ViewContext);
  const review = useContext(ReviewContext);
  const changes = useContext(ChangesContext);
  const reading = useRef(null); // the contents' entry for what is being read
  const list = (onGo) => <Contents nav={nav} contents={contents} indexHref={hydrated ? indexHref : null} inMenu={inMenu} onGo={onGo} reading={reading} />;
  const hidden = useHiding();
  const at = nav?.sections.find((s) => s.dom === contents.where.section);
  return (
    <HiddenContext.Provider value={hidden}>
      <KindIcons />
      {nav && (
        <Menu inMenu={inMenu} where={at ? `${at.num != null ? `${at.num}. ` : ''}${at.title}` : ''} view={view} first={review ? review.selection.first : first} changes={changes?.tally ? changes : null} reading={reading}>
          {list}
        </Menu>
      )}
      <div className={hydrated && served ? 'page page-served' : 'page'}>
        <Header tools={tools} />
        <div className="layout">
          {nav && !inMenu && list()}
          <Main />
        </div>
      </div>
    </HiddenContext.Provider>
  );
}

// the page as the server draws it
export const App = ({ document }) => (
  <PageState document={document}>
    <PageTree />
  </PageState>
);

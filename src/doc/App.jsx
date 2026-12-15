// The whole page as one React tree: the server draws it into #root
// (review-doc.mjs), and the browser takes it over there (src/client/main.jsx)
// with the same document. What only the browser has (the review, what is
// remembered, the window's width) shows after that, so both draw the same
// thing first.
//
//   document   the page's document (document-data.mjs)
//   indexHref  the shared server's list of reviews, if there is one
//   tools      what goes at the end of the header (the reviewer settings)
//   onMenu     called as the phone menu opens
//   children   what floats over the page: bars, panels, popovers

import { useMemo } from 'react';
import { Menu, useInMenu } from '../ui/Menu.jsx';
import { usePageShared } from '../ui/PageShared.jsx';
import { Contents, useContents } from './Contents.jsx';
import { DocumentContext, ViewContext, documentValue } from './context.mjs';
import { useHydrated } from './hooks.mjs';
import { Header, Main } from './Page.jsx';

export function App({ document, indexHref = null, tools, onMenu, children }) {
  const value = useMemo(() => documentValue(document), [document]);
  const { nav } = value;
  const contents = useContents(nav);
  const inMenu = useInMenu();
  const hydrated = useHydrated();
  const { setChangesSlot } = usePageShared();
  const list = nav && (
    <nav className="toc-nav" aria-label="Contents">
      <Contents nav={nav} contents={contents} indexHref={hydrated ? indexHref : null} changesRef={setChangesSlot} />
    </nav>
  );
  const at = nav?.sections.find((s) => s.dom === contents.where.section);
  return (
    <DocumentContext.Provider value={value}>
      <ViewContext.Provider value={contents.live && nav?.view === 'ctl' ? contents.view : null}>
        {nav && (
          <Menu inMenu={inMenu} where={at ? `${at.num != null ? `${at.num}. ` : ''}${at.title}` : ''} view={nav.view === 'ctl' ? contents.view : null} onOpen={onMenu}>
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
        {children}
      </ViewContext.Provider>
    </DocumentContext.Provider>
  );
}

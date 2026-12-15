// What the page's parts read from around them, instead of from the page:
//
//   DocumentContext   the document (document-data.mjs), what has each element id on it, and its contents
//   ReviewContext     the review as it is now, null without one (on the server,
//                     in a static copy, before the first review is in): see ReviewShared.jsx
//   ActionsContext    what the controls on the items do; never changes while the page is open
//   OffContext        why nothing can be sent now ('' when it can): a string, so only a change of it draws again
//   OpenPillContext   the level pill whose popup is open (ReviewShared.jsx)
//   PlaceContext      'page', 'copy' (an item shown again) or 'preview': a copy
//                     has no element ids, and a preview only the actions
//   ViewContext       the detail view the page shows ('high', 'default', 'all'), null before the
//                     browser has the page and on one without levels: see Fold.jsx
//   PreviewedContext  in a preview, the element id of what it shows

import { createContext, useContext } from 'react';
import { navOf, placesOf } from '../document-data.mjs';

export const DocumentContext = createContext(null);
export const useDocument = () => useContext(DocumentContext).document;
export const usePlaces = () => useContext(DocumentContext).places;
export const documentValue = (document) => ({ document, places: placesOf(document), nav: navOf(document) });

export const ReviewContext = createContext(null);
export const ActionsContext = createContext(null);
export const OffContext = createContext('');
export const OpenPillContext = createContext(null);
export const ViewContext = createContext(null);
export const PreviewedContext = createContext(null);
export const PlaceContext = createContext('page');
export const usePlace = () => useContext(PlaceContext);

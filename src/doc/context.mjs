// What the page's parts read from around them, instead of from the page:
//
//   DocumentContext   the document (document-data.mjs), what has each element id on it, what that is in, where each item is shown again, and its contents
//   ReviewContext     the review as it is now, null without one (on the server,
//                     in a static copy, before the first review is in): see ReviewShared.jsx
//   ActionsContext    what the controls on the items do; never changes while the page is open
//   OffContext        why nothing can be sent now ('' when it can): a string, so only a change of it draws again
//   OpenPillContext   the level pill whose popup is open (ReviewShared.jsx)
//   PlaceContext      'page', 'copy' (an item shown again) or 'preview': a copy
//                     has no element ids, and a preview only the actions
//   ViewContext       the detail view the page shows ('high', 'default', 'all'), null before the
//                     browser has the page and on one without levels: see folds.mjs
//   PreviewedContext  in a preview, the element id of what it shows
//   PreviewsContext   what a link tells the preview popover (previews.mjs), the same
//                     functions throughout; null where nothing shows one (the server)
//   ShownPreviewContext  the preview on show (src/client/Previews.jsx), null for none
//
// What the page shows of it, held in App.jsx:
//
//   FoldsContext      the folds that are not as the view has them, and FoldActionsContext
//                     what opens and closes them, the same functions throughout (Folds.jsx)
//   ScopeContext      what a fold here belongs to, which its id starts with
//   AroundContext     the folds around here, outermost first: [{ id, open }]
//   SpotsContext      where things are on the page, for a jump to them (spots.mjs)
//   FiltersContext    { openOnly, setOpenOnly, hideApproved, setHideApproved, chooseView, held }: Hide finished items and Hide approved (hidden.mjs), the detail view's choice, and the targets nothing hides on this visit (App.jsx)
//   HiddenContext     hidden(dom): whether either leaves that item out (hidden.mjs)
//   TargetContext     the element id the address names, null for none (ReaderPlace.jsx)
//   LandedContext     the item a jump went to, where it was shown, as its scope; null when it went elsewhere (ReaderPlace.jsx)
//   DiagramContext    opens a diagram full-screen, null where none can be
//   ComparisonContext what changed, by element id (src/ui/comparison.mjs), null when nothing is compared
//   ChangesContext    { control, strip, tally, only } or null: the "what changed" control, its strip and its words (Changes.jsx)
//   JumpContext       jump(spot, options): goes to something on the page (src/client/ReaderPlace.jsx)
//   FollowContext     follow(event, id): what a click on a link to an element id on the page does, the same function throughout
//   TravelledContext  the history entry Back or Forward has just come to, null when the last move was another; for what closes on them and is drawn on the server too, where there is no router
//   LayerContext      where what floats beside something goes: the modal dialog it is in, which covers everything outside it, else null for the page
//   TopmostContext    which of what floats over the page is on top, and so has Escape, null for none (src/ui/Overlays.jsx)
//   OverlaysContext   { open: { progress, panel }, setOpen, thread, setThread }: whether the progress panel and the thread panel are open, and
//                     what the thread panel shows, for what floats over the page alone (src/ui/Overlays.jsx)
//   OpenThreadContext { openPanel(target, el, preview), openThread(target, { mode, from, hint }) }: opens a thread, by the bubble pressed or going to
//                     where the target's bubble is (false when it has none), the same functions throughout
//   DraftsContext     what is typed and not saved (src/client/drafts.mjs), the same throughout; null without a server to save to

import { createContext, useContext } from 'react';
import { copiesOf, holdersOf, navOf, placesOf } from '../document-data.mjs';

export const DocumentContext = createContext(null);
export const useDocument = () => useContext(DocumentContext).document;
export const usePlaces = () => useContext(DocumentContext).places;
export const documentValue = (document) => ({ document, places: placesOf(document), holders: holdersOf(document), copies: copiesOf(document), nav: navOf(document) });

export const ReviewContext = createContext(null);
export const ActionsContext = createContext(null);
export const OffContext = createContext('');
export const OpenPillContext = createContext(null);
export const ViewContext = createContext(null);
export const PreviewedContext = createContext(null);
export const PreviewsContext = createContext(null);
export const ShownPreviewContext = createContext(null);
export const PlaceContext = createContext('page');
export const usePlace = () => useContext(PlaceContext);

const nothing = () => {};
export const FoldsContext = createContext({});
export const FoldActionsContext = createContext({ setFold: nothing, openFolds: nothing, moveFolds: nothing, putFolds: nothing });
export const ScopeContext = createContext('');
const NONE = [];
export const AroundContext = createContext(NONE);
export const SpotsContext = createContext(null);
export const FiltersContext = createContext({ openOnly: false, setOpenOnly: nothing, hideApproved: false, setHideApproved: nothing, chooseView: nothing, held: new Set() });
export const nothingHidden = () => false;
export const HiddenContext = createContext(nothingHidden);
export const TargetContext = createContext(null);
export const LandedContext = createContext(null);
export const DiagramContext = createContext(null);
export const ComparisonContext = createContext(null);
export const ChangesContext = createContext(null);
export const JumpContext = createContext(nothing);
export const FollowContext = createContext(nothing);
export const TravelledContext = createContext(null);
export const LayerContext = createContext(null);
export const TopmostContext = createContext(null);
export const OverlaysContext = createContext({ open: { progress: false, panel: false }, setOpen: nothing, thread: null, setThread: nothing });
export const OpenThreadContext = createContext({ openPanel: nothing, openThread: nothing });
export const DraftsContext = createContext(null);

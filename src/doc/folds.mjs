// The folds on the page, by name: "<what it belongs to>|<its kind>", such as
// "component-api|body". What a fold belongs to (its scope) is the element id
// of its item, section or block, with the way there for one shown again
// ("component-api > requirement-x"), so the name is the same after a reload,
// whatever its summary says.
//
// A fold is open as the detail view has it until something opens or closes
// it. `folds` (App.jsx) holds those: { [name]: { open, by? } }, `by` being the
// jump that opened it (the history entry it made), which Back undoes.

// the kinds the detail view decides; the others (an item's cases and code, a
// diagram's key, "add a missing case") stay as they are in every view
//   shown     an item that the view may fold away to its head
//   body      what an item with a brief folds under it
//   normal, low   a level group's
//   more, marker, section   folds that hold items, or what is said about them
const FOLLOWS = new Set(['shown', 'body', 'normal', 'low', 'more', 'marker', 'section']);

export const within = (scope, name) => `${scope} > ${name}`;
// the element id nearest around a scope: no element id has a space in it
export const domOf = (scope) => scope.split(' ')[0];
export const foldId = (scope, kind) => `${scope}|${kind}`;
export const kindOf = (id) => id.slice(id.lastIndexOf('|') + 1);
export const scopeOf = (id) => id.slice(0, id.lastIndexOf('|'));

// Whether a fold is open when nothing else has opened or closed it. `view`:
// the detail view, null before the browser has the page. `drawn`: how the
// document has it. `high`: its item is rated Look.
export function openInView(kind, view, { drawn = false, high = false } = {}) {
  if (kind === 'body') return high || view === 'all';
  if (kind === 'low') return view === 'all';
  if (kind === 'normal') return view !== 'high';
  return drawn || (view === 'all' && FOLLOWS.has(kind));
}

// Whether the view folds an item of this level away to its head. One with no level is unrated: every view shows it.
export const hiddenInView = (view, level) => (view === 'default' ? level === 'low' : view === 'high' ? Boolean(level) && level !== 'high' : false);

// another detail view sets the folds it decides afresh, and no jump is the one that opened the others any more
export const forView = (folds) => Object.fromEntries(Object.entries(folds).filter(([id]) => !FOLLOWS.has(kindOf(id))).map(([id, { open }]) => [id, { open }]));

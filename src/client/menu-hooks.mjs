// The phone menu on a ReviewDoc page (src/ui/Menu.jsx): as the panel opens
// the preview goes, and the line at its top says what its controls did: the
// detail view, and the comparison if there is one.

const VIEW = { high: 'Must look', all: 'All shown', default: 'Normal' };

// `view`: the detail view, null on a page without the control. `first` and `changes`: see PageShared.jsx.
export function menuEffect({ view, first, changes }) {
  const out = [];
  if (view) out.push(`${VIEW[view] || VIEW.default}${view === 'high' && first ? `: ${first} to look at first` : ''}`);
  if (changes) out.push(`Changes: ${changes.tally}${changes.only ? ' (changed only)' : ''}`);
  return out.join(' · ');
}

export function menuHooks(page) {
  page.beforeMenu = () => {
    if (page.hidePeek) page.hidePeek();
  };
}

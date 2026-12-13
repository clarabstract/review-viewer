// The phone menu's hooks on a ReviewDoc page (src/ui/Menu.jsx calls them):
// as the panel opens the preview goes, and the line at its top says what
// its controls did: the detail view, and the comparison if there is one.

const VIEW = { high: 'Review only', all: 'Everything shown', default: 'Default detail' };

export function menuEffect(doc = document) {
  const root = doc.documentElement;
  const out = [];
  const v = root.getAttribute('data-view');
  if (v) {
    const n = v === 'high' ? [...doc.querySelectorAll('main [data-target][data-attention="high"]')].filter((x) => !x.closest('.doc-occurrence')).length : 0;
    out.push(`${VIEW[v] || VIEW.default}${n ? `: ${n} to look at first` : ''}`);
  }
  const meta = doc.querySelector('#changes .chg-meta');
  const counts = meta && /\d+ added, \d+ changed, \d+ removed/.exec(meta.textContent);
  if (counts) out.push(`Changes: ${counts[0]}${root.classList.contains('chg-only') ? ' (changed only)' : ''}`);
  return out.join(' · ');
}

export function menuHooks(page) {
  page.beforeMenu = () => {
    if (page.hidePeek) page.hidePeek();
  };
  page.menuEffect = () => menuEffect();
}

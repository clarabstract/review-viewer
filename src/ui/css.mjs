// The styles of what the browser bundle draws. One <style>, added by the
// bundle when it loads.

// The banner and the update notice (TopBars).
export const BARS_CSS = [
  // the banner and the update notice: overlays, with a spacer of their height (TopBars) at the top of the
  // page. The spacer is an element and not padding, which would turn off the browser's scroll
  // anchoring: scrolled down, the text being read stays where it is when a bar comes or goes.
  'html.rv-conn-on body::before { content: ""; display: block; height: var(--conn-h, 0px); }',
  '@media (min-width: 61em) { html.rv-conn-on .toc-nav { top: calc(var(--conn-h, 0px) + 1rem); max-height: calc(100vh - var(--conn-h, 0px) - 2rem); } }',
  '.rv-conn { position: fixed; z-index: 60; top: 0; left: 0; right: 0; box-sizing: border-box; padding: 0.45rem 16px; font: 600 0.88rem/1.4 var(--sans); text-align: center; border-bottom: 2px solid var(--accent); background: var(--surface); color: var(--fg); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.25); }',
  '.rv-conn[hidden] { display: none; }',
  // the update notice sits where the banner would, under it when both show
  '.rv-update { position: fixed; z-index: 59; top: var(--banner-h, 0px); left: 0; right: 0; box-sizing: border-box; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.4rem 0.8rem; padding: 0.4rem 16px; font: 600 0.88rem/1.4 var(--sans); background: var(--accent-tint); color: var(--fg); border-bottom: 2px solid var(--accent); }',
  '.rv-update[hidden] { display: none; }',
  '.rv-conn-bad { background: var(--fg); color: var(--bg); border-bottom-color: var(--accent); }',
  '.rv-conn-ok, .rv-conn-info { background: var(--accent-tint); }',
  'html.rv-conn-on main h2, html.rv-conn-on .part > h3 { top: var(--conn-h, 0px); }',
  'html.rv-conn-on main section.reference > h2 { top: auto; }',
  'html.rv-conn-on .story .card > header, html.rv-conn-on .reference .card > header, html.rv-conn-on .story article.req > h4, html.rv-conn-on .reference .group > h4 { top: calc(var(--conn-h, 0px) + var(--bar1)); }',
  'html.rv-conn-on .reference .group article.req > h4 { top: calc(var(--conn-h, 0px) + var(--bar1) + var(--bar2)); }',
  'html.rv-conn-on [id] { scroll-margin-top: calc(var(--conn-h, 0px) + var(--bar1) + var(--bar2) + 0.75rem); }',
  'html.rv-conn-on article[id], html.rv-conn-on li[id], html.rv-conn-on h4[id], html.rv-conn-on .group[id] { scroll-margin-top: calc(var(--conn-h, 0px) + var(--bar1) + 0.25rem); }',
  'html.rv-conn-on .reference .group article[id] { scroll-margin-top: calc(var(--conn-h, 0px) + var(--bar1) + var(--bar2) + 0.25rem); }',
  'html.rv-conn-on section.story[id], html.rv-conn-on section.checks[id], html.rv-conn-on .part > h3[id], html.rv-conn-on #top { scroll-margin-top: var(--conn-h, 0px); }',
  '@media not all and (min-width: 61em) { html.rv-conn-on.menu-on section.story[id], html.rv-conn-on.menu-on section.checks[id], html.rv-conn-on.menu-on .part > h3[id], html.rv-conn-on.menu-on #top { scroll-margin-top: calc(var(--conn-h, 0px) + var(--bar1)); } }',
].join('\n');

// What React puts into the page's markup goes in a host element that adds no box of its own.
export const MOUNT_CSS = '[data-rv-mount] { display: contents; }';

// Commits named on the page (GitRefs).
export const GIT_REFS_CSS = [
  '.git-ref { text-decoration: underline dotted; text-underline-offset: 0.2em; cursor: help; }',
  '.git-ref-pop { position: fixed; z-index: 1001; box-sizing: border-box; width: max-content; max-width: min(34rem, calc(100vw - 16px)); overflow: auto; padding: 0.5rem 0.75rem; text-align: left;',
  '  font: 0.85rem/1.4 var(--sans, system-ui, sans-serif); background: var(--surface, Canvas); color: var(--fg, CanvasText); border: 1px solid var(--rule, GrayText); border-radius: 6px; box-shadow: 0 4px 16px rgba(0,0,0,0.25); overflow-wrap: anywhere; }',
  '.git-ref-pop[hidden] { display: none; }',
  '.git-ref-subject { font-weight: 600; }',
  '.git-ref-by { color: var(--muted, GrayText); }',
  '.git-ref-body { margin-top: 0.4rem; white-space: pre-wrap; }',
  '@media print { .git-ref { text-decoration: none; } .git-ref-pop { display: none; } }',
].join('\n');

export const CSS = [MOUNT_CSS, BARS_CSS, GIT_REFS_CSS].join('\n');

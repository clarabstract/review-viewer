// The styles of what the page's behaviours draw (page.jsx), added only on
// a page whose behaviours they are: a page with its own window.reviewPage
// (the planner's classic page) styles its own.
export const PAGE_CSS = [
  // back to where you were, under the title
  '.rv-return { display: flex; align-items: center; gap: 0.25rem; margin: 0.25rem 0 0.75rem; font-size: 0.92rem; }',
  '.rv-return[hidden] { display: none; }',
  '.rv-return .rv-go { display: inline-flex; align-items: center; min-height: 44px; padding: 0 0.75rem; border: 1px solid var(--rule); border-radius: 6px; background: var(--accent-tint); color: var(--accent); text-decoration: none; line-height: 1.3; }',
  '.rv-return .rv-go:hover { text-decoration: underline; }',
  '.rv-return .rv-x { min-width: 44px; min-height: 44px; border: 0; background: none; color: var(--muted); font: inherit; font-size: 1.4rem; cursor: pointer; }',
  // the hints above a diagram, and below 700px a diagram that fits the width and opens full-screen on a tap
  '.rv-scroll-hint { margin: 0 0 0.3rem; font-size: 0.82rem; color: var(--muted); }',
  '.rv-scroll-hint[hidden] { display: none; }',
  '.rv-tap-hint { display: none; }',
  '@media (max-width: 700px) {',
  '  .diagram svg { min-width: 0 !important; }',
  '  .diagram { cursor: zoom-in; }',
  '  .rv-scroll-hint { display: none; }',
  '  .rv-tap-hint { display: block; margin: 0 0 0.3rem; font-size: 0.82rem; color: var(--muted); }',
  '}',
  'html.rv-viewer-open { overflow: hidden; }',
  '.rv-viewer { position: fixed; inset: 0; z-index: 50; background: var(--surface); display: flex; flex-direction: column; }',
  '.rv-viewer[hidden] { display: none; }',
  '.rv-viewer-bar { display: flex; gap: 0.5rem; justify-content: flex-end; padding: 0.5rem; border-bottom: 1px solid var(--rule); }',
  '.rv-viewer-bar button { font: inherit; min-width: 2.75rem; min-height: 2.75rem; border: 1px solid var(--rule); background: var(--bg); color: var(--fg); border-radius: 4px; }',
  '.rv-viewer-pane { flex: 1; overflow: auto; padding: 0.5rem; -webkit-overflow-scrolling: touch; }',
  '.rv-viewer-pane svg { display: block; max-width: none; color: var(--fg); font-family: var(--sans); }',
  // the preview popover
  '.rv-peek { position: absolute; z-index: 30; max-width: min(30rem, calc(100vw - 16px)); max-height: min(26rem, calc(100vh - 16px)); overflow: auto; background: var(--surface); color: var(--fg); border: 1px solid var(--accent); border-radius: 4px; box-shadow: 0 4px 18px rgba(0, 0, 0, 0.28); padding: 0.4rem 0.7rem; font-size: 0.92rem; }',
  '.rv-peek[hidden] { display: none; }',
  '.rv-peek > .doc-item, .rv-peek > .doc-section { border: 0; padding: 0; margin: 0; background: none; box-shadow: none; }',
  '.rv-peek p { max-width: 62ch; }',
].join('\n');

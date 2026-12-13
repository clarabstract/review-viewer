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
].join('\n');

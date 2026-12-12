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

// The reviewer settings dialog (ReviewerSettings).
export const REVIEWER_SETTINGS_CSS = [
  '.rv-rs { width: min(40rem, calc(100vw - 16px)); max-height: calc(100vh - 32px); padding: 0; border: 1px solid GrayText; border-radius: 6px; background: Canvas; color: CanvasText; }',
  '.rv-rs::backdrop { background: rgba(0, 0, 0, 0.4); }',
  '.rv-rs-head { display: flex; align-items: center; justify-content: space-between; padding: 0.4rem 0.4rem 0.4rem 1rem; border-bottom: 1px solid GrayText; position: sticky; top: 0; background: Canvas; }',
  '.rv-rs-close { min-width: 44px; min-height: 44px; border: 0; background: none; color: inherit; font-size: 1.5rem; cursor: pointer; }',
  '.rv-rs-body { padding: 0.2rem 1rem 1rem; font-size: 0.9rem; }',
  '.rv-rs-body h3 { font-size: 0.95rem; margin: 0.9rem 0 0.3rem; }',
  '.rv-rs-body p { margin: 0.25rem 0; }',
  '.rv-rs-note, .rv-rs-status { opacity: 0.75; }',
  '.rv-rs-warn { color: #b45309; }',
  '.rv-rs-profile { width: 100%; box-sizing: border-box; font: 0.85rem/1.4 ui-monospace, SFMono-Regular, Consolas, monospace; }',
  '.rv-rs-btn, .rv-rs-open { font: inherit; font-size: 0.85rem; padding: 0.15rem 0.7rem; cursor: pointer; }',
  '.rv-rs-main { font-weight: 600; }',
  '.rv-rs-name { font: inherit; }',
  '.rv-rs-float { position: fixed; left: 8px; bottom: 8px; z-index: 4; }',
].join('\n');

// The what-changed view of a ReviewDoc page (Changes).
export const CHANGES_CSS = [
  ':root { --chg-add: #1d6b35; --chg-mod: #7a4d00; --chg-del: #a3261e; --chg-add-bg: #e3f3e7; --chg-del-bg: #fbe5e3; }',
  '@media (prefers-color-scheme: dark) { :root { --chg-add: #74d08f; --chg-mod: #f0c060; --chg-del: #ff8f85; --chg-add-bg: #17331f; --chg-del-bg: #3a1a18; } }',
  '.chg-ctl { border: 1px solid var(--rule); border-radius: 6px; padding: 0.4rem 0.5rem; margin: 0.6rem 0; font-size: 0.8rem; display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }',
  '.chg-ctl label { font-weight: 600; }',
  '.chg-ctl select, .chg-ctl input, .chg-ctl button { font: inherit; color: var(--fg); background: var(--surface); border: 1px solid var(--rule); border-radius: 3px; padding: 0.2rem 0.35rem; max-width: 100%; }',
  '.chg-ctl select { flex: 1 1 8rem; min-width: 0; }',
  '.chg-ctl input { flex: 1 1 7rem; min-width: 0; font-family: var(--mono); }',
  '.chg-ctl button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--bg); }',
  '.chg-ctl .chg-note { flex-basis: 100%; color: var(--muted); margin: 0; }',
  '.chg-strip { margin: 0 0 1rem; padding: 0.6rem 0.9rem; border: 2px solid var(--fg); background: var(--surface); }',
  '.chg-strip h2 { font-size: 1.05rem; margin: 0 0 0.2rem; }',
  '.chg-strip ul { list-style: none; margin: 0; padding: 0; }',
  '.chg-strip li { margin: 0.25rem 0; overflow-wrap: anywhere; }',
  '.chg-strip .chg-meta { color: var(--muted); font-size: 0.78rem; line-height: 1.35; margin: 0.6rem 0 0; }',
  '.chg-strip .chg-problem { color: var(--chg-del); }',
  '.chg-mark { font-weight: 700; display: inline-block; min-width: 1.2em; }',
  '.chg-mark-added { color: var(--chg-add); } .chg-mark-changed { color: var(--chg-mod); } .chg-mark-removed { color: var(--chg-del); }',
  'button.chg-tag { position: relative; font: 600 0.72rem var(--sans, inherit); border-radius: 3px; padding: 0 0.3rem; margin-left: 0.4rem; cursor: pointer; background: var(--surface); border: 1px solid currentColor; }',
  'button.chg-tag-added { color: var(--chg-add); } button.chg-tag-changed { color: var(--chg-mod); border-style: dashed; }',
  'button.chg-tag-major { color: var(--chg-del); } button.chg-tag-check { color: var(--chg-mod); }',
  '.chg-strip .chg-effect { font-weight: 600; margin: 0.4rem 0 0; } .chg-strip .chg-effect-major { color: var(--chg-del); }',
  '.chg-why { color: var(--muted); font-size: 0.85em; }',
  '.chg { outline: 2px solid var(--chg-mod); outline-offset: 3px; } .chg-added { outline-color: var(--chg-add); }',
  '.chg-box { border-left: 3px solid var(--chg-mod); padding: 0.3rem 0.6rem; margin: 0.4rem 0; font-size: 0.88rem; }',
  '.chg-box dt { font-weight: 600; } .chg-box dd { margin: 0 0 0.4rem; overflow-wrap: anywhere; }',
  'ins.chg-ins { background: var(--chg-add-bg); color: var(--chg-add); text-decoration: none; }',
  'del.chg-del { background: var(--chg-del-bg); color: var(--chg-del); }',
  'html.chg-only main .doc-item:not(.chg), html.chg-only main .doc-section:not(.chg-has) { display: none; }',
  '@media (pointer: coarse), (max-width: 700px) {',
  '  .chg-ctl select, .chg-ctl input, .chg-ctl button { min-height: 44px; font-size: 16px; }',
  '  button.chg-tag::after { content: ""; position: absolute; inset: -0.7rem -0.35rem; }',
  '}',
].join('\n');

// The level pills and their popup (Attention).
export const ATTENTION_CSS = [
  '.rv-att-pill { font: inherit; font-size: 0.75rem; line-height: 1.4; padding: 0 0.5em; margin-right: 0.5em; border-radius: 1em; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; opacity: 0.85; vertical-align: middle; }',
  '.rv-att-pill[data-level="review"] { font-weight: 600; opacity: 1; }',
  '.rv-att-pill[data-level="skip"] { opacity: 0.6; }',
  '.rv-att-mark { border: 0; cursor: pointer; }',
  '.rv-att-pop { position: absolute; z-index: 1000; max-width: min(32rem, calc(100vw - 16px)); padding: 0.6rem 0.8rem; font-size: 0.85rem; background: Canvas; color: CanvasText; border: 1px solid GrayText; border-radius: 6px; box-shadow: 0 4px 16px rgba(0,0,0,0.2); }',
  '.rv-att-pop p { margin: 0 0 0.4rem; }',
  '.rv-att-route { display: inline-block; font-size: 0.75rem; padding: 0 0.4em; border: 1px solid GrayText; border-radius: 3px; }',
  '.rv-att-factors { margin: 0; display: grid; grid-template-columns: max-content 1fr; gap: 0.3rem 0.8rem; }',
  '.rv-att-factors dt { font-weight: 600; }',
  '.rv-att-factors dd { margin: 0; }',
  '.rv-att-why, .rv-att-was, .rv-att-note, .rv-att-status { opacity: 0.75; }',
  '.rv-att-quote { margin: 0.2rem 0 0; padding-left: 0.6rem; border-left: 2px solid GrayText; font-style: italic; }',
  '.rv-att-find { margin-top: 0.6rem; padding-top: 0.5rem; border-top: 1px solid GrayText; }',
  '.rv-att-find-head { font-weight: 600; }',
  '.rv-att-input { font: inherit; width: 100%; box-sizing: border-box; margin: 0.2rem 0; }',
  'input.rv-att-input { width: auto; min-width: 12rem; }',
  '.rv-att-btn { font: inherit; font-size: 0.8rem; padding: 0.1rem 0.6rem; cursor: pointer; }',
  '.rv-att-main { font-weight: 600; }',
  '.rv-att-reply p { margin: 0.2rem 0; }',
].join('\n');

export const CSS = [MOUNT_CSS, BARS_CSS, GIT_REFS_CSS, REVIEWER_SETTINGS_CSS, CHANGES_CSS, ATTENTION_CSS].join('\n');

// The browser side of every page the review server serves, and of a
// ReviewDoc page anywhere: bundled with React into build/client.js and
// inlined once (src/client-tag.mjs), before the page's other scripts.
//
// It draws the contents sidebar again as a live React component (the server
// drew it once, for a page without scripts), synchronously, so the scripts
// after it (the "what changed" control, the phone menu) find it in place. It
// also gives the page what the client scripts ask of it (window.reviewPage):
// keep and put back the reader's place across a reload, and jump to an
// element, opening any fold around it. And a folded item opens on a click on
// its head. A page that defines window.reviewPage itself (the planner's)
// keeps its own.

import { Sidebar } from '../doc/Sidebar.jsx';
import { createMounts } from './mounts.jsx';
import { installPage } from './page.mjs';

installPage();

const mounts = createMounts();

// the sidebar, live: it replaces what the server drew in the island
const island = document.querySelector('[data-island="sidebar"]');
const data = document.getElementById('review-doc-nav');
if (island && data) {
  const nav = JSON.parse(data.textContent);
  island.textContent = '';
  mounts.add('sidebar', <Sidebar nav={nav} live />, island, { sync: true });
}

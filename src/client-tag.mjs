// The page's browser bundle (src/build/client.js, built from src/client) as
// the one <script> element that carries it. A page has it exactly once:
// renderDoc puts it in every page, and the review server in its error page.

import { readFileSync } from 'node:fs';

export const CLIENT_BUNDLE = 'build/client.js';

// Read once: an update replaces the installed files under a running server,
// which goes on serving the page it was started with until it is restarted.
let bundle = null;
export const clientBundle = () => bundle ??= readFileSync(new URL(`./${CLIENT_BUNDLE}`, import.meta.url), 'utf8');

// `text` is the bundle as already read (readClient's), when the caller has it.
export const clientBundleTag = (text = clientBundle()) => `<script data-review-client>${text}</script>`;

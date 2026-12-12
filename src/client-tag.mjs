// The page's browser bundle (src/build/client.js, built from src/client) as
// the one <script> element that carries it. A page has it exactly once:
// renderDoc puts it in every ReviewDoc page, and the review server adds it to
// a page that came without it (data-review-client says which have it).

import { readFileSync } from 'node:fs';

export const CLIENT_BUNDLE = 'build/client.js';

// Read every time, so a rebuilt bundle is served without a restart.
export const clientBundle = () => readFileSync(new URL(`./${CLIENT_BUNDLE}`, import.meta.url), 'utf8');

// `text` is the bundle as already read (readClient's), when the caller has it.
export const clientBundleTag = (text = clientBundle()) => `<script data-review-client>${text}</script>`;

export const hasClientBundle = (html) => /<script data-review-client[\s>]/.test(html);

// For test suites: `node --import review-viewer/isolate-hub.mjs --test`.
// Gives each test file's process a hub file of its own, so review servers a
// test starts from the command line share the shared server (review-hub.mjs)
// only with that file's other servers, never with another test file's or a
// shared review server running on this machine for real.
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.REVIEW_VIEWER_HUB = path.join(mkdtempSync(path.join(os.tmpdir(), 'review-viewer-tests-')), 'hub.json');

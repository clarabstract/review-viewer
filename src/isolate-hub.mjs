// For test suites: `node --import review-viewer/isolate-hub.mjs --test`.
// Gives each test file's process a hub file of its own, so review servers a
// test starts from the command line share the shared server (review-hub.mjs)
// only with that file's other servers, never with another test file's or a
// shared review server running on this machine for real.
// It sets REVIEW_VIEWER_PORT too.
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.REVIEW_VIEWER_HUB = path.join(mkdtempSync(path.join(os.tmpdir(), 'review-viewer-tests-')), 'hub.json');

// ...and no tie to the Claude session that runs the tests, which a review
// server would otherwise send a message when a test finishes a review.
process.env.REVIEW_VIEWER_NO_TELL = '1';
delete process.env.CLAUDE_PID;

// ...and a free port of its own as the shared server's port, so a server it
// starts without --port never takes the real default (8787).
if (!process.env.REVIEW_VIEWER_PORT) {
  const { createServer } = await import('node:net');
  const probe = createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  process.env.REVIEW_VIEWER_PORT = String(probe.address().port);
  await new Promise((resolve) => probe.close(resolve));
}

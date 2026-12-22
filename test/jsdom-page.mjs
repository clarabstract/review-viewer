// A served page in jsdom with its inline scripts running, the browser bundle
// among them. `fetch` stands in for the server; Node's streams, TextDecoder,
// AbortController and AbortSignal are put on the window, so the bundle's event stream
// reads a ReadableStream body the way a browser does. `before(window)` runs
// before any script (to set window.REVIEW_SERVER, say).
import { JSDOM, VirtualConsole } from 'jsdom';

export function loadPage(html, { url = 'http://127.0.0.1:1/', fetch, before, errors = [] } = {}) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => errors.push(e));
  const dom = new JSDOM(html, {
    url,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(w) {
      w.ReadableStream = ReadableStream;
      w.TextDecoder = TextDecoder;
      w.TextEncoder = TextEncoder;
      w.AbortController = AbortController;
      w.AbortSignal = AbortSignal;
      w.scrollTo = () => {};
      w.HTMLElement.prototype.scrollIntoView = function () {};
      if (fetch) w.fetch = fetch;
      if (before) before(w);
    },
  });
  return { dom, w: dom.window, d: dom.window.document, errors };
}

// lets timers, promises and React's scheduler run
export const settle = (ms = 20) => new Promise((r) => { setTimeout(r, ms); });

// Polls until `predicate()` is truthy (its value is returned), instead of
// sleeping a fixed time: fast when the page is quick, and patient when the
// machine is slow. Throws if it is still false after `timeout` ms.
export async function waitFor(predicate, { timeout = 3000, interval = 5, message = 'the page never got there' } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = predicate();
    if (v) return v;
    if (Date.now() > end) throw new Error(`waitFor timed out after ${timeout} ms: ${message}\n${predicate}`);
    await new Promise((r) => { setTimeout(r, interval); });
  }
}

// What a tab keeps of the draft under `key` for a reload (src/client/drafts.mjs), null when there is none.
export const keptDraft = (w, key, at = '/') => JSON.parse(w.sessionStorage.getItem(`review-drafts:${at}`) ?? '{}')[key]?.text ?? null;

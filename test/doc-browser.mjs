// A ReviewDoc page in jsdom with a stand-in for layout, for the tests of the
// page's behaviours (src/client/). jsdom lays nothing out: here every
// element in the page is 40px tall and 50px below the one before it in
// document order, the window scrolls by scrollTo, and an element inside a
// closed fold has no box. `navigation`: what performance says brought the
// page ('navigate', 'reload', 'back_forward'); `session` and `local`: what
// sessionStorage and localStorage hold before any script runs; `narrow`:
// whether (max-width: 700px) matches, and the sidebar (61em) is not a sidebar.
import { loadPage, settle, waitFor } from './jsdom-page.mjs';

const windows = [];
export const closeDocPages = () => { for (const w of windows.splice(0)) w.close(); };

export async function docPage(html, { navigation = 'navigate', session = {}, local = {}, narrow = false, url = 'http://127.0.0.1:1/doc.html', before } = {}) {
  const scrolls = [];
  let listening = false;
  const page = loadPage(html, {
    url,
    before(w) {
      let y = 0;
      Object.defineProperty(w, 'scrollY', { configurable: true, get: () => y });
      Object.defineProperty(w, 'innerHeight', { configurable: true, get: () => 800 });
      w.scrollTo = (x, to) => { y = Math.max(0, Math.round(typeof x === 'object' ? x.top : to)); scrolls.push(y); };
      w.scrollBy = (x, by) => w.scrollTo(0, y + by);
      w.performance.getEntriesByType = (t) => (t === 'navigation' ? [{ type: navigation }] : []);
      const order = () => [...w.document.querySelectorAll('body *')];
      let cache = null;
      new w.MutationObserver(() => { cache = null; }).observe(w.document, { childList: true, subtree: true });
      const indexOf = (el) => { if (!cache) cache = new Map(order().map((n, i) => [n, i])); return cache.get(el) ?? 0; };
      const hiddenIn = (el) => {
        const d = el.parentElement && el.parentElement.closest('details:not([open])');
        return Boolean(d) && !(d.querySelector(':scope > summary') || { contains: () => false }).contains(el);
      };
      const rect = (el) => {
        if (hiddenIn(el) || el.closest('[hidden]')) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0 };
        const top = indexOf(el) * 50 - y;
        return { top, bottom: top + 40, left: 0, right: 300, width: 300, height: 40, x: 0, y: top };
      };
      w.Element.prototype.getBoundingClientRect = function () { return rect(this); };
      w.Element.prototype.getClientRects = function () { return rect(this).height ? [rect(this)] : []; };
      w.HTMLElement.prototype.scrollIntoView = function () { w.scrollTo(0, y + rect(this).top); };
      w.matchMedia = (q) => ({ matches: /max-width:\s*700px/.test(q) ? narrow : /min-width:\s*(701px|61em)/.test(q) ? !narrow : true, addEventListener() {}, removeEventListener() {} });
      for (const [k, v] of Object.entries(session)) w.sessionStorage.setItem(k, v);
      for (const [k, v] of Object.entries(local)) w.localStorage.setItem(k, v);
      const listen = w.addEventListener;
      w.addEventListener = function (type, ...rest) {
        if (type === 'pagehide') listening = true;
        return listen.call(this, type, ...rest);
      };
      if (before) before(w);
    },
  });
  windows.push(page.w);
  await waitFor(() => page.d.readyState === 'complete', { message: 'the page never finished loading' });
  // React attaches the page's listeners some time after it has drawn it, later on a busy machine: an event before that is heard by nobody
  if (page.d.getElementById('root')) await waitFor(() => listening, { message: 'the page never listened' });
  await settle(0);
  return { ...page, scrolls, q: (s) => page.d.querySelector(s), byId: (id) => page.d.getElementById(id) };
}

export const storage = (s) => Object.fromEntries(Array.from({ length: s.length }, (_, i) => [s.key(i), s.getItem(s.key(i))]));

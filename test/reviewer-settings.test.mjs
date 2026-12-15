// The reviewer settings dialog, its button drawn by the browser bundle in the
// progress widget's foot, against a stand-in GraphQL server (the real schema
// and resolvers) for the reviewerSettings query and the chooseReviewer and
// saveProfile mutations.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { clientBundleTag } from '../src/client-tag.mjs';
import { CommandError } from '../src/command-error.mjs';
import { startServer } from '../src/review-server.mjs';
import { faultyFetch } from './fault-fetch.mjs';
import adapter from './stub-adapter.mjs';
import { isGraphql, standInGraphql } from './stand-in-graphql.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';

const windows = [];
const temps = [];
after(() => {
  for (const w of windows) w.close();
  for (const d of temps) rmSync(d, { recursive: true, force: true, maxRetries: 10 });
});

const view = (extra = {}) => ({
  root: '/reviewers',
  rootFrom: 'flag',
  reviewer: 'clara',
  reviewerFrom: 'settings',
  reviewers: ['clara', 'sam'],
  ratedFor: 'clara',
  profile: { text: 'Always mine: schemas', hash: 'h1' },
  log: { total: 3, corrections: { impact: 2 }, misses: { uncertainty: 1 } },
  settingsFile: '/s.json',
  canEdit: true,
  ...extra,
});
// GraphQL requests not yet answered; idle() waits for them and for the page to draw what came back
let busy = 0;
const idle = async () => {
  await settle(0);
  await waitFor(() => busy === 0, { message: 'a request was never answered' });
  await settle(0);
};

async function open({ current = view(), error = false } = {}) {
  const posted = [];
  let now = current;
  let ready = false; // the bundle puts the reader's place back once the first state is drawn
  const refuse = () => { if (error) throw new CommandError('CONFLICT', 'Not saved: it changed'); };
  const gql = standInGraphql(() => ({ version: 'v1' }), {
    queries: { reviewerSettings: () => now },
    commands: {
      chooseReviewer: (name) => {
        posted.push({ action: 'choose', reviewer: name });
        refuse();
        if (name === now.reviewer) return { ...now }; // the same settings back, as the server sends them
        now = view({ reviewer: name, reviewers: [...new Set([...now.reviewers, name])], reviewerFrom: 'page', profile: { text: '', hash: 'h0' } });
        return now;
      },
      saveProfile: (text, hash) => {
        posted.push({ action: 'profile', text, hash });
        refuse();
        now = view({ profile: { text, hash: 'h2' } });
        return now;
      },
    },
  });
  const fetch = async (url, opts = {}) => {
    if (!isGraphql(url)) {
      assert.fail(`the page fetched ${url}: everything it reads goes through GraphQL`);
    }
    busy++;
    try {
      return await gql.answer(opts);
    } finally {
      busy--;
    }
  };
  const asked = [];
  const page = loadPage(`<!doctype html><body><main></main>${clientBundleTag()}</body>`, {
    fetch,
    before(w) {
      w.REVIEW_SERVER = { error: false };
      w.reviewPage = { savePlace() {}, jumpTo() {}, restoreScroll() { ready = true; } };
      // jsdom has no dialogs
      w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
      w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
      Object.defineProperty(w.HTMLDialogElement.prototype, 'open', { configurable: true, get() { return this.hasAttribute('open'); } });
      w.confirm = (m) => { asked.push(m); return false; };
    },
  });
  windows.push(page.w);
  await waitFor(() => ready, { message: 'the first state was never drawn' });
  return { ...page, posted, asked, setNow: (v) => { now = v; }, dialog: () => page.d.querySelector('dialog.rv-rs'), body: () => page.d.querySelector('.rv-rs-body') };
}
const click = async (n) => { n.click(); await idle(); };
const type = async (w, n, value) => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(n), 'value').set.call(n, value);
  n.dispatchEvent(new w.Event(n.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  await idle();
};

test('the button goes in the progress widget\'s foot, and the dialog shows who, the profile and the log', async () => {
  const p = await open();
  assert.deepEqual(p.errors, []);
  assert.equal(p.d.querySelectorAll('.rv-rs-open').length, 1);
  const btn = p.d.querySelector('.pw .pw-foot .rv-rs-open');
  assert.equal(btn.textContent, 'Reviewer settings');
  assert.equal(btn.previousElementSibling, null, 'in a host of its own, after the filter and the rest');
  assert.ok(btn.parentElement.previousElementSibling.classList.contains('pw-extra'));
  assert.ok(!btn.classList.contains('rv-rs-float'));
  assert.equal(p.dialog().open, false);
  await click(btn);
  assert.equal(p.dialog().open, true);
  const t = p.body().textContent;
  assert.match(t, /Reviewers folder\/reviewersThis is set when the server was started/);
  assert.match(t, /Reviewing as/);
  assert.match(t, /Saved for next time too\./);
  assert.match(t, /3 entries\.Corrections:impact: 2Misses:uncertainty: 1/);
  assert.equal(p.body().querySelector('select').value, 'clara');
  assert.equal(p.body().querySelector('textarea').value, 'Always mine: schemas');
  assert.equal(p.body().querySelector('.rv-rs-name').hidden, true);
});

test('picking someone new saves the choice and draws the new reviewer; a name is needed first', async () => {
  const p = await open();
  await click(p.d.querySelector('.rv-rs-open'));
  const pick = p.body().querySelector('select');
  await type(p.w, pick, '');
  const name = p.body().querySelector('.rv-rs-name');
  assert.equal(name.hidden, false);
  const use = [...p.body().querySelectorAll('button')].find((b) => b.textContent === 'Use');
  await click(use);
  assert.equal(p.body().querySelector('.rv-rs-status').textContent, ' Type a name first.');
  assert.deepEqual(p.posted, []);
  await type(p.w, name, ' lee ');
  await click(use);
  assert.deepEqual(p.posted, [{ action: 'choose', reviewer: 'lee' }]);
  assert.equal(p.body().querySelector('select').value, 'lee');
  assert.equal(p.body().querySelector('textarea').value, '', 'their profile, empty so far');
});

test('using the reviewer already chosen, picked or typed, says it is saved instead of staying on Saving…', async () => {
  const p = await open();
  await click(p.d.querySelector('.rv-rs-open'));
  const use = () => [...p.body().querySelectorAll('button')].find((b) => b.textContent === 'Use');
  const status = () => p.body().querySelector('.rv-rs-status').textContent;
  await click(use());
  assert.deepEqual(p.posted, [{ action: 'choose', reviewer: 'clara' }]);
  assert.equal(status(), ' Saved.');
  await type(p.w, p.body().querySelector('select'), '');
  await type(p.w, p.body().querySelector('.rv-rs-name'), 'clara');
  await click(use());
  assert.equal(p.posted.length, 2);
  assert.equal(status(), ' Saved.');
  assert.equal(p.body().querySelector('select').value, 'clara', 'the name typed is now the one picked');
  assert.equal(p.body().querySelector('.rv-rs-name').hidden, true);
});

test('saving the profile sends its hash; closing or switching with edits asks first', async () => {
  const p = await open();
  await click(p.d.querySelector('.rv-rs-open'));
  const box = p.body().querySelector('textarea');
  await type(p.w, box, 'Mine: everything');
  await click(p.d.querySelector('.rv-rs-close'));
  assert.deepEqual(p.asked, ['Close without saving your profile changes?']);
  assert.equal(p.dialog().open, true, 'declined: stays open');
  await click([...p.body().querySelectorAll('button')].find((b) => b.textContent === 'Use'));
  assert.equal(p.asked[1], 'Switch without saving your profile changes?');
  assert.deepEqual(p.posted, []);
  await click([...p.body().querySelectorAll('button')].find((b) => b.textContent === 'Save profile'));
  assert.deepEqual(p.posted, [{ action: 'profile', text: 'Mine: everything', hash: 'h1' }]);
  assert.equal(p.body().querySelector('textarea').value, 'Mine: everything');
  await click(p.d.querySelector('.rv-rs-close'));
  assert.equal(p.asked.length, 2, 'nothing unsaved: no question');
  assert.equal(p.dialog().open, false);
});

test('a refused save says why beside the button and keeps what was typed', async () => {
  const p = await open({ error: true });
  await click(p.d.querySelector('.rv-rs-open'));
  await type(p.w, p.body().querySelector('textarea'), 'Mine');
  await click([...p.body().querySelectorAll('button')].find((b) => b.textContent === 'Save profile'));
  assert.equal(p.body().querySelector('section:nth-of-type(3) .rv-rs-status').textContent, ' Not saved: it changed');
  assert.equal(p.body().querySelector('textarea').value, 'Mine');
});

test('with no reviewers folder it says how to set one; the error page has no settings', async () => {
  const p = await open({ current: view({ root: null, rootFrom: null, reviewer: null, reviewers: [], profile: null, log: null }) });
  await click(p.d.querySelector('.rv-rs-open'));
  assert.match(p.body().textContent, /None is set, so ratings can’t be made for anyone/);
  assert.match(p.body().textContent, /"reviewersRoot" in \/s\.json/);
  assert.match(p.body().textContent, /Nobody yet\./);
  const page = loadPage(`<!doctype html><body>${clientBundleTag()}</body>`, { fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }), before: (w) => { w.REVIEW_SERVER = { error: true }; } });
  windows.push(page.w);
  await settle(50);
  assert.equal(page.d.querySelector('.rv-rs-open'), null);
  assert.equal(page.d.querySelector('.pw'), null, 'nor a progress widget');
});

test('a reviewer chosen on another page shows when this page is back in view, but not over unsaved edits', async () => {
  const p = await open();
  await click(p.d.querySelector('.rv-rs-open'));
  assert.equal(p.body().querySelector('select').value, 'clara');
  p.setNow(view({ reviewer: 'sam', profile: { text: 'Sam reads it all', hash: 'h3' } }));
  p.w.dispatchEvent(new p.w.Event('focus'));
  await idle();
  assert.equal(p.body().querySelector('select').value, 'sam');
  assert.equal(p.body().querySelector('textarea').value, 'Sam reads it all');
  await type(p.w, p.body().querySelector('textarea'), 'Half typed');
  p.setNow(view({ reviewer: 'clara' }));
  p.w.dispatchEvent(new p.w.Event('focus'));
  await idle();
  assert.equal(p.body().querySelector('textarea').value, 'Half typed', 'what was typed stays');
});

test('opening it again reads the settings again and starts the profile afresh', async () => {
  const p = await open();
  await click(p.d.querySelector('.rv-rs-open'));
  await type(p.w, p.body().querySelector('textarea'), 'Half typed');
  p.w.confirm = () => true;
  await click(p.d.querySelector('.rv-rs-close'));
  assert.equal(p.dialog().open, false);
  await click(p.d.querySelector('.rv-rs-open'));
  assert.equal(p.dialog().open, true);
  assert.equal(p.body().querySelector('textarea').value, 'Always mine: schemas');
});

test('on a real server: the dialog reads the settings, and picking someone and saving their profile reach the server', async () => {
  const temp = () => { const d = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-rs-')); temps.push(d); return d; };
  const dir = temp();
  cpSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture'), dir, { recursive: true });
  const root = temp();
  mkdirSync(path.join(root, 'ana'));
  writeFileSync(path.join(root, 'ana', 'profile.md'), '# Ana\n');
  const settings = path.join(temp(), 'settings.json');
  const s = await startServer(dir, { adapter, out: () => {}, log: () => {}, watchFiles: false, reviewersRoot: root, reviewer: 'ana', reviewerEnv: { REVIEW_VIEWER_SETTINGS: settings } });
  try {
    const f = faultyFetch();
    const page = loadPage(await (await fetch(s.url)).text(), {
      url: s.url,
      fetch: f.fetch,
      before(w) {
        w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
        Object.defineProperty(w.HTMLDialogElement.prototype, 'open', { configurable: true, get() { return this.hasAttribute('open'); } });
      },
    });
    windows.push(page.w);
    const button = await waitFor(() => page.d.querySelector('.rv-rs-open'), { message: 'the button never came' });
    const body = () => page.d.querySelector('.rv-rs-body');
    button.click();
    await waitFor(() => body().querySelector('textarea'), { message: 'the settings never came' });
    assert.equal(body().querySelector('textarea').value, '# Ana\n');
    assert.equal(body().querySelector('select').value, 'ana');
    await type(page.w, body().querySelector('textarea'), '# Ana, edited\n');
    const typed = body().querySelector('textarea');
    [...body().querySelectorAll('button')].find((b) => b.textContent === 'Save profile').click();
    await waitFor(() => readFileSync(path.join(root, 'ana', 'profile.md'), 'utf8') === '# Ana, edited\n', { message: 'the profile was never saved' });
    await waitFor(() => body().querySelector('textarea') !== typed, { message: 'the saved profile was never drawn' }); // the controls start afresh
    assert.equal(body().querySelector('textarea').value, '# Ana, edited\n');
    assert.equal(f.count('POST', new URL(s.url).pathname + 'graphql', 'SaveProfile'), 1);
    await type(page.w, body().querySelector('select'), '');
    await type(page.w, body().querySelector('.rv-rs-name'), 'lee');
    [...body().querySelectorAll('button')].find((b) => b.textContent === 'Use').click();
    await waitFor(() => body().querySelector('select').value === 'lee', { message: 'the new reviewer was never drawn' });
    assert.deepEqual(JSON.parse(readFileSync(settings, 'utf8')), { reviewer: 'lee' });
    assert.deepEqual(page.errors, []);
  } finally {
    await s.close();
  }
});

test('over the progress panel, Escape closes the settings first and then the panel, and each gives focus back to what opened it', async () => {
  const p = await open();
  const key = (n) => n.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  const panel = () => p.d.querySelector('.pw-panel');
  const pill = p.d.querySelector('.pw-pill');
  await click(pill);
  assert.equal(panel().hidden, false);
  const btn = p.d.querySelector('.rv-rs-open');
  btn.focus();
  await click(btn);
  assert.equal(p.dialog().open, true);
  // a click in the dialog is not a click away from the panel
  p.dialog().dispatchEvent(new p.w.PointerEvent('pointerdown', { bubbles: true }));
  await idle();
  assert.equal(panel().hidden, false, 'a click in the settings leaves the panel open');
  key(p.dialog());
  await idle();
  assert.equal(panel().hidden, false, 'the first Escape is the settings\'');
  // the browser closes the dialog on that Escape and says so
  p.dialog().close();
  p.dialog().dispatchEvent(new p.w.Event('close'));
  await idle();
  assert.equal(p.d.activeElement, btn, 'focus is back on the Reviewer settings button');
  key(p.d.activeElement);
  await idle();
  assert.equal(panel().hidden, true, 'the second Escape closes the panel');
  assert.equal(p.d.activeElement, pill, 'and focus is back on the pill');
});

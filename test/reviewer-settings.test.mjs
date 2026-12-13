// The reviewer settings dialog, its button drawn by the browser bundle in the
// progress widget's foot, against a stand-in server for GET/POST /api/reviewer.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { clientBundleTag } from '../src/client-tag.mjs';
import { standInGraphql } from './stand-in-graphql.mjs';
import { loadPage, settle, waitFor } from './jsdom-page.mjs';

const windows = [];
after(() => { for (const w of windows) w.close(); });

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
  ...extra,
});
const reply = (json, status = 200) => ({ ok: status < 300, status, json: async () => json });

// requests to /api/reviewer not yet answered; idle() waits for them and for the page to draw what came back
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
  const gql = standInGraphql(() => ({ version: 'v1' }));
  const fetch = async (url, opts = {}) => {
    const mine = String(url).includes('/api/reviewer');
    if (mine) busy++;
    try {
      return await respond(url, opts);
    } finally {
      if (mine) busy--;
    }
  };
  const respond = async (url, opts) => {
    assert.equal(opts.headers?.['X-Review-Token'], undefined);
    const p = new URL(url, 'http://127.0.0.1:1/').pathname;
    if (p === '/graphql') return gql.answer(opts);
    if (p === '/api/state') return reply({ version: 'v1' });
    assert.equal(p, '/api/reviewer');
    if ((opts.method || 'GET') === 'GET') return reply(now);
    const body = JSON.parse(opts.body);
    posted.push(body);
    if (error) return reply({ error: 'Not saved: it changed' }, 409);
    now = body.action === 'choose' ? view({ reviewer: body.reviewer, reviewers: [...new Set([...now.reviewers, body.reviewer])], reviewerFrom: 'page', profile: { text: '', hash: 'h0' } }) : view({ profile: { text: body.text, hash: 'h2' } });
    return reply(now);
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
  return { ...page, posted, asked, dialog: () => page.d.querySelector('dialog.rv-rs'), body: () => page.d.querySelector('.rv-rs-body') };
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
  const page = loadPage(`<!doctype html><body>${clientBundleTag()}</body>`, { fetch: async () => reply({}), before: (w) => { w.REVIEW_SERVER = { error: true }; } });
  windows.push(page.w);
  await settle(50);
  assert.equal(page.d.querySelector('.rv-rs-open'), null);
  assert.equal(page.d.querySelector('.pw'), null, 'nor a progress widget');
});

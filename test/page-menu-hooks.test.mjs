// The phone menu's hooks on a ReviewDoc page (src/client/menu-hooks.mjs): the
// preview goes as the panel opens, and the line at the panel's top says what
// the detail view is, how many rated Look are left to decide, and what the
// comparison found when there is one.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { renderDoc } from '../src/review-doc.mjs';
import { menuEffect } from '../src/client/menu-hooks.mjs';
import { closeDocPages, docPage } from './doc-browser.mjs';
import { waitFor } from './jsdom-page.mjs';
import { pageDoc } from './page-fixture.mjs';

after(closeDocPages);

// a static copy: what is left to look at comes from the page's own index
const withHighNote = { ...pageDoc, sections: [...pageDoc.sections, { key: 'more', title: 'More', blocks: [{ block: 'items', items: [{ id: 'n2', kind: 'note', title: 'Which queue', level: 'high', target: { note: 'n2' } }] }] }] };

// jsdom has no modal dialogs
function dialogs(w) {
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  w.HTMLDialogElement.prototype.close = function () {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new w.Event('close'));
  };
  Object.defineProperty(w.HTMLDialogElement.prototype, 'open', { configurable: true, get() { return this.hasAttribute('open'); } });
}

test('narrow: opening the menu hides the preview and says the detail view; changed in the panel, it says the new one', async () => {
  const p = await docPage(renderDoc(withHighNote), { narrow: true, before: dialogs });
  assert.deepEqual(p.errors, []);
  p.q('.summary a.ref[href="#component-db"]').focus();
  const pop = p.q('[data-preview]');
  await waitFor(() => !pop.hidden, { message: 'focus never showed the preview' });
  p.q('.menu-btn').click();
  const dlg = p.q('dialog.menu-dialog');
  await waitFor(() => dlg.open, { message: 'the menu never opened' });
  assert.equal(pop.hidden, true, 'the preview went');
  await waitFor(() => p.q('.menu-effect').textContent === 'Normal', { message: `the effect line says ${p.q('.menu-effect').textContent}` });
  dlg.querySelector('.view-ctl [data-view="high"]').click();
  await waitFor(() => p.q('.menu-effect').textContent === 'Must look: 1 to look at first', { message: `the effect line says ${p.q('.menu-effect').textContent}` });
});

test('the words: each view, how many are left to look at first, the comparison\'s tally, and changed only', () => {
  const tally = '2 added, 1 changed, 0 removed';
  assert.equal(menuEffect({ view: null, first: 2, changes: { tally, only: false } }), `Changes: ${tally}`, 'no detail control: only the comparison');
  assert.equal(menuEffect({ view: 'high', first: 2, changes: { tally, only: false } }), `Must look: 2 to look at first · Changes: ${tally}`);
  assert.equal(menuEffect({ view: 'all', first: 2, changes: { tally, only: true } }), `All shown · Changes: ${tally} (changed only)`);
  assert.equal(menuEffect({ view: 'default', first: 2, changes: null }), 'Normal');
  for (const first of [0, null]) assert.equal(menuEffect({ view: 'high', first, changes: null }), 'Must look', 'nothing left, or not known yet');
});

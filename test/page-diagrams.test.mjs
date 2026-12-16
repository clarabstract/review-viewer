// Diagrams on a ReviewDoc page (src/client/DiagramViewer.jsx): on a narrow
// screen a tap opens a diagram full-screen, as a copy with no ids, to zoom
// and pan; Close, Escape or following a box's link leaves it; Back closes
// it. A hint above each diagram says it can be tapped (narrow) or scrolled
// sideways (wider than its place).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { renderDoc } from '../src/review-doc.mjs';
import { closeDocPages, docPage } from './doc-browser.mjs';
import { settle, waitFor } from './jsdom-page.mjs';
import { pageDoc } from './page-fixture.mjs';

after(closeDocPages);

const viewer = (p) => p.q('.rv-viewer'); // there only while a diagram is open

test('narrow: a tap opens the diagram full-screen as a copy; zoom changes its size; Close puts focus back', async () => {
  const p = await docPage(renderDoc(pageDoc), { narrow: true });
  assert.deepEqual(p.errors, []);
  assert.equal(viewer(p), null);
  const diagram = p.q('#s1-map .diagram');
  diagram.querySelector('a.box text').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  await waitFor(() => viewer(p), { message: 'the viewer never opened' });
  assert.equal(p.w.location.hash, '', 'the tap opened the viewer, not the box');
  const v = viewer(p);
  assert.equal(v.getAttribute('role'), 'dialog');
  assert.equal(v.getAttribute('aria-modal'), 'true');
  assert.equal(v.getAttribute('aria-label'), 'The parts');
  assert.ok(v.hasAttribute('data-copy'), 'marked as a copy for the review scripts');
  assert.equal(p.d.body.style.overflow, 'hidden', 'the page behind it is still');
  const copy = v.querySelector('.rv-viewer-pane svg');
  assert.ok(copy && copy.querySelectorAll('[id]').length === 0, 'a copy with no ids');
  const sized = () => parseFloat(v.querySelector('.rv-viewer-pane svg').style.width);
  const width = sized();
  assert.ok(width > 0);
  v.querySelector('[aria-label="Zoom in"]').click();
  await waitFor(() => sized() > width, { message: 'zoom did nothing' });
  await waitFor(() => p.d.activeElement.textContent === 'Close', { message: 'Close never had focus' });
  v.querySelector('.rv-viewer-bar button:last-child').click();
  await waitFor(() => !viewer(p), { message: 'Close did nothing' });
  assert.equal(p.d.activeElement, diagram, 'focus back on the diagram');
  assert.equal(p.d.body.style.overflow, '');
});

test('narrow: Escape closes it; a box\'s link in it leaves the viewer and goes to the item', async () => {
  const p = await docPage(renderDoc(pageDoc), { narrow: true });
  p.q('#s1-map .diagram').click();
  await waitFor(() => viewer(p), { message: 'the viewer never opened' });
  p.d.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await waitFor(() => !viewer(p), { message: 'Escape did nothing' });

  await settle(0);
  p.q('#s1-map .diagram').click();
  await waitFor(() => viewer(p), { message: 'the viewer never opened again' });
  viewer(p).querySelector('a.box[href="#component-db"]').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  await waitFor(() => !viewer(p), { message: 'the link left the viewer open' });
  assert.equal(p.w.location.hash, '#component-db');
  assert.equal(p.q('details[data-fold="low"]').open, true, 'and the jump opened the fold around the item');
});

test('narrow, on touch: a tap on a box in the viewer follows its link at once, with no preview behind the viewer', async () => {
  const p = await docPage(renderDoc(pageDoc), { narrow: true });
  p.q('#s1-map .diagram').click();
  await waitFor(() => viewer(p), { message: 'the viewer never opened' });
  const box = viewer(p).querySelector('a.box[href="#component-db"]');
  box.dispatchEvent(new p.w.PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
  box.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  await waitFor(() => !viewer(p), { message: 'the tap left the viewer open' });
  assert.equal(p.w.location.hash, '#component-db', 'the first tap goes to the item');
  assert.equal(p.q('[data-preview]').hidden, true, 'and shows no preview');
});

test('wide: a tap is the box\'s link, no viewer', async () => {
  const p = await docPage(renderDoc(pageDoc), { narrow: false });
  p.q('#s1-map a.box[href="#component-api"]').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  await settle(10);
  assert.equal(viewer(p), null);
  assert.equal(p.w.location.hash, '#component-api');
});

test('the hints sit right above each diagram; the scroll hint shows only when the diagram is wider than its place', async () => {
  const p = await docPage(renderDoc(pageDoc), {
    before(w) {
      Object.defineProperty(w.HTMLElement.prototype, 'scrollWidth', { configurable: true, get() { return this.classList.contains('diagram') ? 900 : 0; } });
      Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.classList.contains('diagram') ? 600 : 0; } });
    },
  });
  const hints = p.q('#s1-map .diagram').previousElementSibling;
  assert.ok(hints.classList.contains('rv-hints'));
  assert.equal(hints.querySelector('.rv-tap-hint').textContent, 'Tap the diagram to open it full-screen.');
  await waitFor(() => !hints.querySelector('.rv-scroll-hint').hidden, { message: 'the scroll hint stayed hidden' });
  const q = await docPage(renderDoc(pageDoc));
  await settle(10);
  assert.equal(q.q('#s1-map .rv-scroll-hint').hidden, true, 'a diagram that fits: no scroll hint');
});

test('narrow: Back closes the viewer', async () => {
  const p = await docPage(renderDoc(pageDoc), { narrow: true });
  p.q('#section-story a.ref[href="#component-mail"]').click();
  assert.equal(p.w.location.hash, '#component-mail');
  p.q('#s1-map .diagram').click();
  await waitFor(() => viewer(p), { message: 'the viewer never opened' });
  p.w.history.back();
  await waitFor(() => !viewer(p), { message: 'Back left the viewer open' });
});

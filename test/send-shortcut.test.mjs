// Saving from the keyboard in the served page's text boxes. The two pure
// functions (src/live/keys.mjs) are run; the plain scripts need a page to
// run, so their wiring is checked in the source.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isSendKey, keyHint } from '../src/live/keys.mjs';

const read = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const client = read('review-client.js');
const actions = read('item-actions.js');

const enter = (more = {}) => ({ key: 'Enter', keyCode: 13, ...more });

test('multi-line boxes: Ctrl+Enter or Cmd+Enter sends, plain Enter is a new line', () => {
  assert.equal(isSendKey(enter({ ctrlKey: true })), true);
  assert.equal(isSendKey(enter({ metaKey: true })), true);
  assert.equal(isSendKey(enter()), false);
  assert.equal(isSendKey(enter({ shiftKey: true })), false);
  assert.equal(isSendKey({ key: 'a', ctrlKey: true }), false);
});

test('one-line boxes: Enter sends, and so does Ctrl+Enter', () => {
  assert.equal(isSendKey(enter(), true), true);
  assert.equal(isSendKey(enter({ ctrlKey: true }), true), true);
});

test('nothing is sent while an input method is composing, or by a held key', () => {
  for (const more of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }]) {
    assert.equal(isSendKey(enter({ ctrlKey: true, ...more })), false);
    assert.equal(isSendKey(enter(more), true), false);
  }
});

test('the hint names the key for the box and the platform', () => {
  assert.equal(keyHint(false, 'save', 'Win32'), 'Ctrl+Enter to save');
  assert.equal(keyHint(false, 'send', 'MacIntel'), 'Cmd+Enter to send');
  assert.equal(keyHint(true, 'save', 'Win32'), 'Enter to save');
});

test('both kinds of box use the shortcut, guard against a second send, and hide the hint on touch', () => {
  assert.match(client, /if \(!isSendKey\(e, opts\.single\)\) return;\n      e\.preventDefault\(\);\n      send\(\);/);
  assert.match(client, /if \(sending === text\) return;/);
  assert.match(actions, /if \(rs\.isSendKey\(e\)\) \{ e\.preventDefault\(\); submit\(\); \}/);
  assert.match(actions, /if \(sending\[key\]\) return;/);
  assert.match(client, /@media \(hover: none\), \(pointer: coarse\) \{ \.rv-hint \{ display: none; \} \}/);
  assert.match(actions, /@media \(hover: none\), \(pointer: coarse\) \{ \.ia-key \{ display: none; \} \}/);
  // nothing saves on losing focus, so the shortcut can't be followed by a second save
  for (const src of [client, actions]) assert.doesNotMatch(src, /addEventListener\('(blur|change)', function \(\) \{ save\([^)]*(comment|answer|missing)/);
});

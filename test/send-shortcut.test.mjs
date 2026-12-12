// Saving from the keyboard in the served page's text boxes: the two pure
// functions (src/live/keys.mjs). The boxes that use them are run in a page
// in note-controls.test.mjs and item-actions.test.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSendKey, keyHint } from '../src/live/keys.mjs';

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

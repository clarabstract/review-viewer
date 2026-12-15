// What is typed on the page and not saved, held once around the page
// (DraftsContext, from src/client/drafts.mjs), so every box for the same
// thing shows the same text: a note shown twice has one draft. It is there
// after a reload too. A draft goes only once what it holds is saved.
//
// A draft is { text, base, sent, about }. `base`: what was saved there when
// the typing began (null where nothing saved shows, such as a question's), so
// that a newer saved text (from another tab, say) is noticed: the box then shows it, and saves nothing until the reader has
// chosen one (NewerSaved). `sent`: the texts on their way from here, which
// are nobody else's. `about`: what it is about, for when that has gone from
// the page (DraftsLeft.jsx).

import { useContext } from 'react';
import { DraftsContext } from '../doc/context.mjs';

// as the server keeps a text
export const asKept = (s) => (s || '').replace(/\r\n?/g, '\n').trim();

// What happens to a draft, for `drafts.change(key, ...)`:
export const typed = (text, base = null, about = null) => (was) => ({ text, base: was ? was.base : base, sent: was?.sent ?? [], about: was ? was.about : about });
export const dropped = () => null;

// A comment can be typed in two boxes, the thread panel's and the one
// Overrule opens, each with its own draft: what is saved from one is no
// news to the other.
function sameField(key) {
  const [, panel] = /^ia:(note:.*)\|comment$/.exec(key) ?? [];
  const [, overrule] = /^(note:.*)\|overrule$/.exec(key) ?? [];
  return panel ? [key, `${panel}|overrule`] : overrule ? [key, `ia:${overrule}|comment`] : [key];
}
const each = (f) => (drafts, key, text) => { for (const k of sameField(key)) drafts.change(k, (d) => d && f(d, text, k === key)); };
const notOnItsWay = (d, text) => {
  const i = d.sent.indexOf(text);
  return i < 0 ? d.sent : d.sent.toSpliced(i, 1);
};
// What became of the text sent from the box of `key`. Saved, the draft goes, unless more was typed meanwhile.
export const onItsWay = each((d, text) => ({ ...d, sent: [...d.sent, text] }));
export const notSaved = each((d, text) => ({ ...d, sent: notOnItsWay(d, text) }));
export const nowSaved = each((d, text, own) => {
  const sent = notOnItsWay(d, text);
  const nothing = d.text === text || (d.base == null && !d.text); // nothing more to save
  return own && nothing && !sent.length ? null : { ...d, base: d.base == null ? null : text, sent };
});

// whether `saved` is neither what the draft began from, nor what it says, nor sent from here
const isNewer = (d, saved) => Boolean(d) && d.base != null && ![d.base, d.text, ...d.sent].some((x) => asKept(x) === asKept(saved));

// The draft under `key` of what is saved as `saved`: null for a box that adds
// something new, such as a question's, so nothing saved is ever newer than it.
// `fresh`: the box starts empty whatever is saved. `about()`: what it is about, in words.
//   draft      what is typed and not saved, null for nothing
//   text       what the box shows
//   sending    what the box shows is on its way
//   newer      the saved text, when it is newer than what the typing began from; else null
//   type(text), takeSaved(), keepMine()
export function useDraft(key, saved = null, { fresh = saved == null, about } = {}) {
  const drafts = useContext(DraftsContext);
  const d = drafts.useDraftOf(key);
  const now = saved ?? '';
  return {
    draft: d ? d.text : null,
    text: d ? d.text : fresh ? '' : now,
    sending: Boolean(d?.sent.includes(d.text)),
    newer: saved != null && isNewer(d, now) ? now : null,
    type(text) {
      // typed back to what is there: nothing is unsaved
      const none = fresh ? !text : text === now;
      drafts.change(key, (was) => (none && !was?.sent.length ? null : typed(text, saved, was ? null : about?.())(was)));
    },
    takeSaved() {
      if (fresh) drafts.change(key, (was) => ({ ...was, text: now, base: now })); else drafts.change(key, dropped);
    },
    keepMine: () => drafts.change(key, (was) => was && { ...was, base: now }),
  };
}

export const CHOOSE_FIRST = 'Choose between the saved text and yours first';

// Said at a box whose saved text is newer than what was typed from, with the two ways on.
export function NewerSaved({ box, button = 'rv-btn rv-small' }) {
  if (box.newer == null) return null;
  return (
    <div className="rv-newer" role="alert">
      <p>{box.newer ? 'Something newer was saved here since you started typing:' : 'What was saved here was removed since you started typing.'}</p>
      {box.newer && <blockquote>{box.newer}</blockquote>}
      <p>
        <button type="button" className={button} onClick={box.takeSaved}>{box.newer ? 'Use the saved text' : 'Remove mine too'}</button>
        {' '}
        <button type="button" className={button} onClick={box.keepMine}>Keep mine</button>
      </p>
    </div>
  );
}

// What the page's plain scripts (review-client.js, item-actions.js and the
// rest) still ask of the bundle, under the names they know: the store as
// window.reviewServer and the connection's rules and wording as
// window.connectionState. These go as the scripts become React.
//
// window.reviewServer is made when first asked for: the plain scripts run
// after window.REVIEW_SERVER is set, and the bundle may run before it.

import { canSave, initial, reduce, saveReduce } from '../live/connection.mjs';
import { isSendKey, keyHint } from '../live/keys.mjs';
import { banner, bannerWith, noticeText, revisionBanner, revisionDetail, whyNot, wordsOf } from '../ui/words.mjs';

export function installShims(live, drafts) {
  const words = () => wordsOf(window.REVIEW_SERVER);
  window.connectionState = {
    initial,
    reduce,
    canSave,
    whyNot,
    saveReduce,
    banner: (s, now) => banner(s, now, words()),
    bannerWith: (s, now, r) => bannerWith(s, now, r, words()),
    noticeText: (n) => noticeText(n, words()),
    revisionBanner: (r) => revisionBanner(r, words()),
    revisionDetail,
  };

  // what review-client.js provides: showing an entry the server recorded, and turning its senders off while offline
  const provided = {};
  let rs = null;
  const make = () => ({
    api: live.api,
    onState: live.onState,
    get error() { return Boolean(live.config().error); },
    connection: live.connection,
    onConnection: live.onConnection,
    draft: drafts,
    isSendKey,
    keyHint: (single, verb) => keyHint(single, verb),
    adopt: (entry) => { if (provided.adopt) provided.adopt(entry); },
    applyOffline: () => { if (provided.applyOffline) provided.applyOffline(); },
    provide: (fns) => { Object.assign(provided, fns); },
    // for review-client.js's banner and update notice, until they are React
    version: live.version,
    notice: live.notice,
    dismiss: live.dismiss,
    reload: live.reload,
    get: live.get,
    unreadable: live.unreadable,
    onChange: live.subscribe,
  });
  Object.defineProperty(window, 'reviewServer', { configurable: true, enumerable: true, get: () => rs || (rs = make()) });
}

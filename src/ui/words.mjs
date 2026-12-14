// What the review page says about its connection, the out-of-date notice
// and the agent's revision, in the adapter's words ({ agent, work }: what the
// page calls the agent that answers and the thing under review; "planner"
// and "plan" without them). The state machines are in src/live; the wording
// is here.

import { bannerText, noticeShows, whyNot as whyNotWith } from '../live/connection.mjs';

export const wordsOf = (cfg) => {
  const w = (cfg && cfg.words) || {};
  return { agent: w.agent || 'planner', work: w.work || 'plan' };
};

export const EXPIRED = "This page's address no longer works; the review server was probably restarted elsewhere";
export const UNREACHABLE = "Can't reach the review server";

// the errors a request ends with, and the notice's detail when the new version can't be read
export const STORE_TEXT = { expired: EXPIRED, unreachable: UNREACHABLE, unreadable: (reason) => `The new version can't be shown. ${reason}` };

export const WHY_NOT = { expired: EXPIRED, offline: 'Not connected to the review server; nothing can be saved yet' };
export const whyNot = (s) => whyNotWith(s, WHY_NOT);

const connectionText = (words) => ({
  reconnected: 'Reconnected',
  expired: `${EXPIRED}. Ask the ${words.agent} for the new address.`,
  error: 'The review server reports an error. Nothing you enter is being saved. Retrying…',
  lost: 'Lost contact with the review server. Nothing you enter is being saved. Reconnecting…',
  since: (ago) => ` (lost ${ago} ago)`,
});

// The connection's banner: { role, text, tone } or null.
export const banner = (s, now, words) => bannerText(s, now, connectionText(words));

// What the out-of-date notice says, or null when it doesn't show. A change
// to the work, alone or with a code change, has the work's wording. While a
// revision holds (`holding`), a change to the work is left to the banner
// (see revisionBanner): only a change to the page's code shows.
export function noticeText(n, words, { holding = false } = {}) {
  if (holding && n && n.content) n = { ...n, content: null, detail: undefined };
  if (!noticeShows(n)) return null;
  return n.content ? `The ${words.work} has changed.${n.detail ? ` ${n.detail}` : ''}` : 'The page has been updated. What you have typed is kept when you reload.';
}

// The agent's revision, as the server's state has it (`revision`): null,
// { status: 'holding' }, { status: 'unfinished', reason } or { status:
// 'finished', newChecks: [...] }. revisionBanner is the line the banner shows
// for it ({ role, text, tone }, or null); revisionDetail the sentence the
// "plan has changed" notice adds, in the words' name for the work.
// `stale`: the page is older than the version the server holds (the notice
// would say the work changed), which while holding is said here instead, so
// the page never shows both "you're seeing the version from before" and
// "it has changed".
export function revisionBanner(r, words, { stale = false } = {}) {
  if (!r) return null;
  if (r.status === 'holding') {
    const text = stale
      ? `The ${words.agent} is revising the ${words.work}. Reloading shows the last version from before the revision, which is newer than this page; the revised one comes when it is done.`
      : `The ${words.agent} is revising the ${words.work}. You are seeing the version from before the revision.`;
    return { role: 'status', text, tone: 'info' };
  }
  if (r.status === 'unfinished') return { role: 'status', text: `The ${words.agent}'s revision didn't finish cleanly${r.reason ? ` (${r.reason})` : ''}. You are seeing the files as they are now, which may be half-revised.`, tone: 'bad' };
  return null;
}
export function revisionDetail(r, words = wordsOf()) {
  if (!r || r.status !== 'finished' || !r.newChecks || !r.newChecks.length) return null;
  const n = r.newChecks.length;
  return `The revised ${words.work} has ${n} new check result${n === 1 ? '' : 's'}: ${r.newChecks.slice(0, 3).join('; ')}${n > 3 ? '; …' : ''}`;
}
// The banner for both: the connection's comes first, since it says whether anything is saved.
export function bannerWith(s, now, r, words, opts = {}) {
  const a = banner(s, now, words);
  const b = revisionBanner(r, words, opts);
  if (!a || !b) return a || b;
  return { role: a.role === 'alert' || b.role === 'alert' ? 'alert' : 'status', text: `${a.text} ${b.text}`, tone: a.tone === 'ok' ? b.tone : a.tone };
}

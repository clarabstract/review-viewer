// A live page's connection to its server, as pure functions (events in,
// state out), and the out-of-date notice's state. Nothing here touches the
// page, and nothing here has wording of its own: what a banner says comes in
// as `text` (see bannerText).
//
// States: connected; reconnecting (the stream dropped or went silent, or a
// request failed at the network level, or the folder isn't on the server
// now, 404, as while the shared server changes hands); expired (the server
// answers 403 or 421: it refuses this page's origin or host, so retrying is
// pointless; final); error (5xx).
//
// Events: { type: 'ok' } (a request or the stream succeeded), { type: 'drop' }
// (the stream dropped or went silent), { type: 'fail', network: true } or
// { type: 'fail', status } (a request failed). Other 4xx answers are the
// request's own problem (a bad body), not the connection's, and change nothing.

export const initial = { status: 'connected', since: null, recovered: false };

function lose(s, status, now) {
  if (s.status === 'expired') return s;
  if (s.status === status) return s;
  return { status, since: s.since != null ? s.since : now, recovered: false };
}

export function reduce(s, ev, now) {
  s = s || initial;
  if (s.status === 'expired') return s;
  switch (ev.type) {
    case 'ok':
      if (s.status === 'connected') return s.recovered ? { status: 'connected', since: null, recovered: false } : s;
      return { status: 'connected', since: null, recovered: true };
    case 'drop':
      return lose(s, 'reconnecting', now);
    case 'fail':
      if (ev.network) return lose(s, 'reconnecting', now);
      if (ev.status === 404) return lose(s, 'reconnecting', now);
      if (ev.status === 403 || ev.status === 421) return { status: 'expired', since: s.since != null ? s.since : now, recovered: false };
      if (ev.status >= 500) return lose(s, 'error', now);
      return s;
    default:
      return s;
  }
}

// Whether a save may be sent: only while connected.
export const canSave = (s) => !s || s.status === 'connected';

// Why a save can't be sent, for a button's title; '' when it can.
// `text` is { offline, expired }.
export function whyNot(s, text) {
  if (canSave(s)) return '';
  return s.status === 'expired' ? text.expired : text.offline;
}

export function ago(ms) {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return `${sec} s`;
  const min = Math.floor(sec / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

// What the banner says: { role, text, tone } or null when there is none.
// `recovered` states show a brief confirmation, which the store clears itself.
// `text` is { reconnected, expired, error, lost, since(ago) }.
export function bannerText(s, now, text) {
  if (!s) return null;
  if (s.status === 'connected') return s.recovered ? { role: 'status', text: text.reconnected, tone: 'ok' } : null;
  if (s.status === 'expired') return { role: 'alert', text: text.expired, tone: 'bad' };
  const since = s.since != null && now != null ? text.since(ago(now - s.since)) : '';
  if (s.status === 'error') return { role: 'status', text: text.error + since, tone: 'bad' };
  return { role: 'status', text: text.lost + since, tone: 'bad' };
}

// One save, as the control that sends it sees it: { text, phase, error }.
// A failed save keeps its text and says why; only a success clears it
// (and only when the control clears after saving).
export function saveReduce(s, ev) {
  s = s || { text: '', phase: 'idle', error: '' };
  switch (ev.type) {
    case 'edit': return { text: ev.text, phase: s.phase === 'saving' ? 'saving' : 'idle', error: '' };
    case 'submit': return { text: s.text, phase: 'saving', error: '' };
    case 'fail': return { text: s.text, phase: 'failed', error: ev.message || 'Not saved' };
    case 'ok': return { text: ev.clear ? '' : s.text, phase: 'saved', error: '' };
    default: return s;
  }
}

// The notice that the page is out of date. The page never reloads by
// itself: a change shows the notice, and only its Reload button reloads.
// State: { content, build, dismissed, detail? }, where content and build are
// the newer content version or code the page has been told of (null when
// none). Events: { type: 'content', target, detail? } (what the page shows
// changed), { type: 'build', target } (the page's own code changed),
// { type: 'dismiss' }, and { type: 'write' } (the page sent a save while out
// of date). A change not seen before, or a write, shows a dismissed notice
// again, so dismissing it never leaves the page quietly stale; the same
// change told twice doesn't. `detail` is a sentence about the new content (it
// can't be read, say); a new detail counts as a change.
export const noticeInitial = { content: null, build: null, dismissed: false };
const withDetail = (o, d) => (d ? { ...o, detail: d } : o);
export function noticeReduce(n, ev) {
  n = n || noticeInitial;
  const t = ev.target == null ? 'changed' : String(ev.target);
  switch (ev.type) {
    case 'content': return n.content === t && (n.detail || null) === (ev.detail || null) ? n : withDetail({ content: t, build: n.build, dismissed: false }, ev.detail);
    case 'build': return n.build === t ? n : withDetail({ content: n.content, build: t, dismissed: false }, n.detail);
    case 'dismiss': return n.content || n.build ? withDetail({ content: n.content, build: n.build, dismissed: true }, n.detail) : n;
    case 'write': return n.dismissed ? withDetail({ content: n.content, build: n.build, dismissed: false }, n.detail) : n;
    default: return n;
  }
}
// Whether the notice shows.
export const noticeShows = (n) => Boolean(n && !n.dismissed && (n.content || n.build));

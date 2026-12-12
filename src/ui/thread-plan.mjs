// The pure parts of a thread (ThreadView.jsx) and of the panel that shows it
// (ItemActions.jsx): how long ago something was said, and where the
// reader's place in the thread goes after it is drawn again.

// "just now", "5 min ago", "3 h ago", "2 d ago", then a short date
export function when(iso, now) {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, ((now == null ? Date.now() : now) - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

// scrollPlan({ submitted, atBottom, newReply, replyToAsked }) -> what to do
// with the reader's place in the thread after it is drawn again:
//   'start' / 'end': show the new comment / question (or reply) in full;
//   'cue': a reply arrived while the reader is reading higher up: leave the
//          scroll alone and show the "new reply" cue;
//   'keep': leave it where it is.
// submitted: 'ask' | 'comment' | null (just sent from this panel).
export function scrollPlan(d) {
  if (d.submitted === 'comment') return 'start';
  if (d.submitted === 'ask') return 'end';
  if (d.newReply) return d.atBottom || d.replyToAsked ? 'end' : 'cue';
  return 'keep';
}

// The scrollTop that shows an entry (its top and bottom, in the box's own
// scrolled coordinates) in a box of viewH starting at viewTop, moving as
// little as it can; an entry taller than the box is lined up by its start.
export function revealTop(top, bottom, viewTop, viewH, pad = 4) {
  if (bottom - top + pad * 2 > viewH || top - pad < viewTop) return Math.max(0, top - pad);
  if (bottom + pad > viewTop + viewH) return bottom + pad - viewH;
  return viewTop;
}

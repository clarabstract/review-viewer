// The review page's top bars: the banner (the connection, in every state but
// connected, and the agent's revision of the work: Review.revision) and, under
// it, the notice that the work or the page's code is newer. Nothing reloads
// by itself: the notice has Reload and Dismiss, and, when there is something
// to compare with (the first of the changeSources query), "Reload and show
// changes".

import { useQuery } from '@apollo/client/react';
import { useEffect, useState } from 'react';
import { doc } from '../client/apollo.mjs';
import { CHANGE_SOURCES } from '../client/documents.mjs';
import { useLive } from '../live/live-context.mjs';
import { TopBars as LiveBars } from '../live/TopBars.jsx';
import { UpdateNotice as LiveNotice } from '../live/UpdateNotice.jsx';
import { useReview } from './LiveRoot.jsx';
import { bannerWith, noticeText, wordsOf } from './words.mjs';

// The review page's names for what the generic pieces in src/live take.
export const TopBars = (props) => <LiveBars className="rv-bars" property="--conn-h" {...props} />;
export const UpdateNotice = (props) => <LiveNotice messageClass="rv-update-msg" buttonClass="rv-btn" {...props} />;

// The time now, again every `ms` while `on`: for text that says how long ago.
function useNow(on, ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [on, ms]);
  return on ? now : Date.now();
}

// The default comparison's id, asked for once the notice says the work changed; null until known or when there is none.
// Asked of the server, never the cache: the "what changed" control asked at load, before
// the change, when there may have been nothing to compare with.
function useChangesSource(notice) {
  // a request of its own: one still on its way from before the change (the Changes control's, at load) would answer without it
  const { data } = useQuery(doc(CHANGE_SOURCES), { skip: !notice.content || notice.dismissed, fetchPolicy: 'network-only', context: { queryDeduplication: false } });
  const first = data && data.changeSources.sources[0];
  return first ? first.id : null;
}

// Drawn under the page's LiveRoot (LiveRoot.jsx), which has the connection and the notice.
// `height` and `onHeight`: how high the bars are, 0 for none.
export function ReviewBars({ height, onHeight }) {
  const words = wordsOf(window.REVIEW_SERVER);
  const { connection: conn, notice, unreadable, dismiss, reload } = useLive();
  const review = useReview();
  // the server can't read the new version, so it isn't holding a copy of the old one either
  const revision = unreadable ? null : (review && review.revision) || null;
  const losing = conn.status !== 'connected' && conn.status !== 'expired';
  const now = useNow(losing);
  const holding = Boolean(revision && revision.status === 'holding');
  const b = bannerWith(conn, now, revision, words, { stale: holding && Boolean(notice.content) });
  const text = noticeText(notice, words, { holding });
  const source = useChangesSource(notice);
  const bars = [
    { key: 'banner', show: Boolean(b), className: b ? `rv-conn rv-conn-${b.tone}` : 'rv-conn', role: b ? b.role : 'status', children: b ? b.text : '' },
    {
      key: 'notice',
      show: Boolean(text),
      className: 'rv-update',
      role: 'status',
      children: (
        <UpdateNotice
          text={text || ''}
          actions={[
            { label: 'Reload', onClick: () => reload() },
            { label: 'Reload and show changes', className: 'rv-update-changes', hidden: holding || !(notice.content && source), onClick: () => reload({ changes: source }) },
            { label: 'Dismiss', ariaLabel: 'Dismiss this notice', onClick: () => dismiss() },
          ]}
        />
      ),
    },
  ];
  return <TopBars bars={bars} height={height} onHeight={onHeight} />;
}

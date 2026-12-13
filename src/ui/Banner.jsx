// The review page's top bars: the banner (the connection, in every state but
// connected, and the agent's revision of the work: state.revision) and, under
// it, the notice that the work or the page's code is newer. Nothing reloads
// by itself: the notice has Reload and Dismiss, and, when there is something
// to compare with (the first of /api/changes/sources), "Reload and show
// changes".

import { useEffect, useState } from 'react';
import { useConnection, useNotice, useNow, useServerState, useUnreadable } from '../live/hooks.jsx';
import { TopBars as LiveBars } from '../live/TopBars.jsx';
import { UpdateNotice as LiveNotice } from '../live/UpdateNotice.jsx';
import { bannerWith, noticeText, wordsOf } from './words.mjs';

// The review page's names for what the generic pieces in src/live take.
export const TopBars = (props) => <LiveBars rootClass="rv-conn-on" vars={{ first: '--banner-h', total: '--conn-h' }} {...props} />;
export const UpdateNotice = (props) => <LiveNotice messageClass="rv-update-msg" buttonClass="rv-btn" {...props} />;

// The default comparison: its id, false for none, null while asking, undefined until asked
// (and again after asking failed, so it is asked the next time the notice changes).
function useChangesSource(live, notice) {
  const [source, setSource] = useState(undefined);
  useEffect(() => {
    if (!notice.content || notice.dismissed || source !== undefined) return;
    setSource(null);
    live.get('/api/changes/sources').then((r) => (r.ok ? r.json() : {})).then((s) => {
      const first = s && s.sources && s.sources[0];
      setSource(first && typeof first.id === 'string' ? first.id : false);
    }, () => setSource(undefined));
  }, [notice]); // eslint-disable-line react-hooks/exhaustive-deps
  return source;
}

export function ReviewBars({ live }) {
  const words = wordsOf(window.REVIEW_SERVER);
  const conn = useConnection(live);
  const state = useServerState(live);
  // the server can't read the new version, so it isn't holding a copy of the old one either
  const revision = useUnreadable(live) ? null : (state && state.revision) || null;
  const losing = conn.status !== 'connected' && conn.status !== 'expired';
  const now = useNow(losing);
  const b = bannerWith(conn, now, revision, words);
  const notice = useNotice(live);
  const text = noticeText(notice, words);
  const source = useChangesSource(live, notice);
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
            { label: 'Reload', onClick: () => live.reload() },
            { label: 'Reload and show changes', className: 'rv-update-changes', hidden: !(notice.content && source), onClick: () => live.reload({ changes: source }) },
            { label: 'Dismiss', ariaLabel: 'Dismiss this notice', onClick: () => live.dismiss() },
          ]}
        />
      ),
    },
  ];
  return <TopBars bars={bars} />;
}

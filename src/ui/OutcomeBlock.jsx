// The agent's outcome on a note or a finding, under its controls. Shown in
// place, so reading it here counts: read once it has been on screen (at once
// without IntersectionObserver); the panel marks its own.

import { useContext, useEffect, useEffectEvent, useRef } from 'react';
import { ActionsContext } from '../doc/context.mjs';
import { ThreadView } from './ThreadView.jsx';

export function OutcomeBlock({ view }) {
  const { markSeen } = useContext(ActionsContext);
  const a = view.answer;
  const ref = useRef(null);
  const key = `${a.outcomeHtml}|${a.resolved || ''}`;
  const read = useEffectEvent(() => { if (view.outcomeNew) markSeen({ [`o:${view.target}`]: a.resolved || 'yes' }); });
  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') {
      read();
      return undefined;
    }
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((x) => x.isIntersecting)) return;
      watch.disconnect();
      read();
    });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [key]);
  return (
    <div className="ia-outcome" ref={ref}>
      <ThreadView outcomeHtml={a.outcomeHtml} resolved={a.resolved} outcomeFresh={false} />
    </div>
  );
}

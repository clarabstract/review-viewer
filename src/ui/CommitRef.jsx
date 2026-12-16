// A commit named on the page: its name, and on hover, focus or a tap its
// message, author and date. Refs.jsx finds them in text and looks them up.

import { FloatingPortal, autoUpdate, flip, offset, shift, useClick, useDismiss, useFloating, useFocus, useHover, useInteractions } from '@floating-ui/react';
import { useContext, useId, useState } from 'react';
import { LayerContext } from '../doc/context.mjs';
import { useRoom } from './room.mjs';
import { when } from './git-refs.mjs';

const PLACING = [
  offset(4),
  flip({ padding: 8 }),
  shift({ padding: 8 }),
];
const HOVER = { mouseOnly: true, delay: { open: 150, close: 200 } };
const DISMISS = { capture: { escapeKey: true } }; // not on scrolling: focus scrolls to a commit that is out of view

// `control`: it is in a link or a button, which is what takes focus and taps.
export function CommitRef({ name, commit, control = false }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const layer = useContext(LayerContext);
  const [room, maxHeight] = useRoom(80);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: (next, e, why) => {
      if (why === 'escape-key') e.preventDefault(); // closes this, not what it is in
      setOpen(next);
    },
    placement: 'bottom-start',
    strategy: 'fixed',
    transform: false,
    middleware: [...PLACING, room],
    whileElementsMounted: autoUpdate,
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useHover(context, HOVER),
    useFocus(context, { enabled: !control }),
    useClick(context, { enabled: !control }),
    useDismiss(context, DISMISS),
  ]);
  return (
    <>
      <span className="git-ref" data-git-ref={name} aria-describedby={open ? id : undefined} tabIndex={control ? undefined : 0} ref={refs.setReference} {...getReferenceProps()}>
        {name}
      </span>
      {open && (
        <FloatingPortal root={layer ?? undefined}>
          {/* a click in it is no click on the link the commit may be named in */}
          <div className="git-ref-pop" id={id} role="tooltip" style={maxHeight === null ? floatingStyles : { ...floatingStyles, maxHeight }} ref={refs.setFloating} {...getFloatingProps({ onClick: (e) => e.stopPropagation() })}>
            <div className="git-ref-subject">{commit.subject}</div>
            <div className="git-ref-by">{`${commit.author} · ${when(commit.date)} · ${commit.sha.slice(0, 10)}`}</div>
            {commit.body ? <div className="git-ref-body">{commit.body}</div> : null}
          </div>
        </FloatingPortal>
      )}
    </>
  );
}

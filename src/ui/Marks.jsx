// What changed in an item, a section or a block, drawn by the part of the
// page it is about: a tag in its head, which opens a box under the head with
// what changed (useMark). The comparison itself is comparison.mjs's.

import { Fragment, useContext, useEffect, useEffectEvent, useRef, useState } from 'react';
import { TopmostContext } from '../doc/context.mjs';
import { Refs } from './Refs.jsx';

export const SYMBOL = { added: '+', changed: '•', removed: '−' };
// breaking-change verdicts (doc-diff.mjs attachVerdicts), as the tag and the explanation say them
const VERDICT = { major: 'breaking', check: 'check for callers' };
export const VERDICT_TEXT = { major: 'Breaks callers', check: 'May break callers', minor: 'Additive' };

function Words({ list }) {
  return (
    <span className="chg-words">
      {(list || []).map((w, i) => (
        <Fragment key={i}>
          {i ? ' ' : null}
          {w[0] === '+' ? <ins className="chg-ins"><Refs text={w[1]} /></ins> : w[0] === '-' ? <del className="chg-del"><Refs text={w[1]} /></del> : <Refs text={w[1]} />}
        </Fragment>
      ))}
    </span>
  );
}

// Nested entries under a field: [{ t, words?, sub? }], each "t: words" with its own entries below it.
function Entries({ list }) {
  return (
    <ul className="chg-sub">
      {list.map((e, i) => (
        <li key={i}>
          <Refs text={e.t} />
          {e.words ? <>{': '}<Words list={e.words} /></> : null}
          {e.sub && e.sub.length ? <Entries list={e.sub} /> : null}
        </li>
      ))}
    </ul>
  );
}

// Lines of a diff: [op, text or cells], op '+', '-' or '='; unchanged ones only when `all`.
function Lines({ list, all }) {
  return (
    <ul className="chg-lines">
      {(list || []).filter((l) => all || l[0] !== '=').map((l, i) => (
        <li key={i} className={l[0] === '+' ? 'op-add' : l[0] === '-' ? 'op-del' : 'op-same'}>
          {`${l[0] === '=' ? '  ' : l[0] === '+' ? '+ ' : '− '}${Array.isArray(l[1]) ? `| ${l[1].join(' | ')} |` : l[1]}`}
        </li>
      ))}
    </ul>
  );
}

// The cases that changed (row.cases): each case's label and what changed in it, its tables row by row.
function CaseChanges({ cases }) {
  return cases.map((c, i) => (
    <div key={i} className="chg-case">
      <p>
        <span className={`chg-mark chg-mark-${c.change}`}>{SYMBOL[c.change]}</span> {c.label}
        {c.oldLabel ? ` (was ${c.oldLabel})` : ''}
        <span className="chg-why">{` ${c.change}`}</span>
      </p>
      {c.description ? <Words list={c.description} /> : null}
      {c.steps ? <Lines list={c.steps} all={c.change === 'changed'} /> : null}
      {(c.tables || []).map((t, j) => (
        <Fragment key={j}>
          <p className="chg-table">{t.label}</p>
          <Lines list={t.rows} all />
        </Fragment>
      ))}
    </div>
  ));
}

// Escape closes an open box and puts focus back on its tag, when nothing floats over the page; with several open, one at a time.
function ChangeBox({ row, open, close }) {
  // (on window, not through Floating UI, which the server would have to load to draw the page)
  const top = useContext(TopmostContext);
  const mine = open && top === null;
  const onKey = useEffectEvent((e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    close();
  });
  useEffect(() => {
    if (!mine) return undefined;
    const key = (e) => onKey(e);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [mine]);
  return (
    <div className="chg-box" hidden={!open}>
      <dl>
        {row.breaking ? (
          <>
            <dt>For callers</dt>
            <dd><Refs text={`${VERDICT_TEXT[row.breaking.verdict]}: ${row.breaking.why}`} /></dd>
          </>
        ) : null}
        {(row.fields || []).map((f, i) => (
          <Fragment key={i}>
            <dt>{f.label}</dt>
            <dd>
              {f.note ? <Refs text={f.note} /> : f.words ? <Words list={f.words} /> : null}
              {f.sub && f.sub.length ? <Entries list={f.sub} /> : null}
            </dd>
          </Fragment>
        ))}
      </dl>
      {row.cases && row.cases.length ? <CaseChanges cases={row.cases} /> : null}
    </div>
  );
}

function Tag({ row, open, toggle, tagRef }) {
  const verdict = row.breaking && row.breaking.verdict !== 'minor' ? row.breaking : null;
  return (
    <span className="chg-host">
      <button type="button" ref={tagRef} className={`chg-tag chg-tag-${row.change}`} aria-expanded={open} aria-label={`${row.change}: ${row.change === 'added' ? 'new since the comparison' : 'what changed?'}`} title={row.change === 'added' ? 'New since the comparison' : 'What changed?'} onClick={toggle}>
        {`${SYMBOL[row.change]} ${row.change}`}
      </button>
      {verdict ? <button type="button" className={`chg-tag chg-tag-${verdict.verdict}`} aria-expanded="false" title={verdict.why} onClick={toggle}>{VERDICT[verdict.verdict]}</button> : null}
    </span>
  );
}

const NO_MARK = { className: '', tag: null, box: null };

// The mark of `row`, null when nothing changed: { className, tag, box }, for
// the part's own element, its head, and after its head. `as`: 'item' (a
// section too) is outlined, a 'block' has a line beside it.
export function useMark(row, as = 'item') {
  const [opened, setOpened] = useState(null); // the row whose box is open: another comparison's starts closed
  const tag = useRef(null);
  const open = Boolean(row) && opened === row;
  const close = () => {
    setOpened(null);
    tag.current?.focus({ preventScroll: true });
  };
  if (!row) return NO_MARK;
  const changed = row.change === 'changed';
  return {
    className: as === 'block' ? ` chg-has chg-block-${row.change}` : ` chg chg-${row.change}`,
    tag: <Tag row={row} open={open} toggle={changed ? () => setOpened(open ? null : row) : undefined} tagRef={tag} />,
    box: changed ? <ChangeBox row={row} open={open} close={close} /> : null,
  };
}

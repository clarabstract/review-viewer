// The contents of the page: the detail control (or the hint that there are no
// ratings), a place for the "what changed" control, and the sections, each
// folding open to its items, without those Hide approved leaves out. App.jsx draws it once, in the sidebar or in the
// phone menu's dialog, and holds what it knows (useContents), so it moves
// between the two without losing the reader's place in it.
//
// `nav` is navOf's (document-data.mjs): { view: 'ctl' | 'none', sections:
// [{ dom, title, count, num, group, items: [{ dom, title, code }] }] }.
// Sections with a group are listed under its name, after a run of sections
// without one.

import { Fragment, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useHidden } from './hidden.mjs';
import { ChangesContext, FiltersContext, SpotsContext, ViewContext } from './context.mjs';
import { useHydrated } from './hooks.mjs';
import { ItemLink } from './ItemLink.jsx';

const VIEWS = [
  ['high', 'Must look'],
  ['default', 'Normal'],
  ['all', 'All'],
];

// what each choice hides, said under the control (the rules: folds.mjs)
const HIDES = {
  high: 'Hides the detail of items rated Maybe or Skip (folded away, or cut down to a heading with a Show button), and choices you accepted.',
  default: 'Hides the detail of items rated Skip (folded away, or cut down to a heading with a Show button), and choices you accepted.',
  all: 'Hides nothing: every fold of items and notes is open, and choices you accepted show.',
};

function ViewControl({ live, view }) {
  const { chooseView: choose } = useContext(FiltersContext);
  const buttons = useRef({});
  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = VIEWS.findIndex(([v]) => v === view);
    const next = VIEWS[(i + step + VIEWS.length) % VIEWS.length][0];
    choose(next);
    buttons.current[next].focus();
  };
  return (
    // eslint-disable-next-line jsx-a11y-x/interactive-supports-focus -- focus is on the radios (a roving tabindex); the group only hears their arrow keys
    <div className="view-ctl" role="radiogroup" aria-label="Detail" hidden={!live} onKeyDown={onKeyDown}>
      {VIEWS.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={String(v === view)} tabIndex={live ? (v === view ? 0 : -1) : undefined} data-view={v} ref={(el) => { buttons.current[v] = el; }} onClick={() => choose(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

const Title = ({ item }) => (item.code ? <code>{item.title}</code> : item.title);

const Section = memo(function Section({ s, current, item, open, onToggle, inMenu, onGo, reading }) {
  const isHidden = useHidden();
  const items = s.items.filter((it) => !isHidden(it.dom));
  const head = (
    <>
      {/* its number and place say it is a section */}
      <ItemLink to={s.dom} icon={false} preview={false} onClick={onGo} ref={current && !item ? reading : undefined} aria-current={current ? 'location' : undefined}>
        {s.num != null && (
          <>
            <span className="num">{s.num}.</span>{' '}
          </>
        )}
        {s.title}
      </ItemLink>
      {s.count != null && (
        <>
          {' '}
          <span className="doc-count">{String(s.count)}</span>
        </>
      )}
    </>
  );
  if (!items.length) return <li>{head}</li>;
  return (
    <li>
      <details suppressHydrationWarning className="toc-sec" open={open} onToggle={(e) => onToggle(s.dom, e.currentTarget.open)}>
        <summary>{head}</summary>
        <ul>
          {items.map((it) => (
            <li key={it.dom}>
              <ItemLink to={it.dom} preview={!inMenu} tap="follow" onClick={onGo} ref={it.dom === item ? reading : undefined} aria-current={it.dom === item ? 'true' : undefined}>
                <Title item={it} />
              </ItemLink>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
});

// Where the reader is: the last section whose top is above 30% of the
// window (else the first), and within it the last item above that line.
function whereNow(sections, spots) {
  const elementOf = (dom) => spots.find(`dom:${dom}`)?.el;
  const line = window.innerHeight * 0.3;
  let cur = null;
  for (const s of sections) {
    const n = elementOf(s.dom);
    if (n && n.getBoundingClientRect().top < line) cur = s;
  }
  if (!cur) cur = sections[0] ?? null;
  let item = null;
  for (const it of cur?.items ?? []) {
    const n = elementOf(it.dom);
    if (n && n.offsetParent !== null && n.getBoundingClientRect().top < line) item = it.dom;
  }
  return { section: cur?.dom ?? null, item };
}

// the sections in runs that share a group (null for none)
function runsOf(sections) {
  const runs = [];
  for (const s of sections) {
    const g = s.group ?? null;
    if (!runs.length || runs[runs.length - 1].group !== g) runs.push({ group: g, sections: [] });
    runs[runs.length - 1].sections.push(s);
  }
  return runs.length ? runs : [{ group: null, sections: [] }];
}

// What the contents know: the section and item being read, and which sections are open.
export function useContents(nav) {
  const live = useHydrated();
  const spots = useContext(SpotsContext);
  const [where, setWhere] = useState({ section: null, item: null });
  // the one being read opens (and stays open), and the reader can open or close any
  const [opened, setOpened] = useState({});
  const [listOpen, setListOpen] = useState(true); // the whole list

  // follow the reading position, once a frame at most
  useEffect(() => {
    if (!live || !nav) return undefined;
    let queued = false;
    let reading = null;
    const mark = () => {
      queued = false;
      const now = whereNow(nav.sections, spots);
      setWhere((was) => (was.section === now.section && was.item === now.item ? was : now));
      if (now.section && now.section !== reading) setOpened((o) => ({ ...o, [now.section]: true }));
      reading = now.section;
    };
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(mark);
    };
    mark();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [live, nav, spots]);

  const onToggle = useCallback((dom, isOpen) => setOpened((o) => (Boolean(o[dom]) === isOpen ? o : { ...o, [dom]: isOpen })), []);

  return useMemo(() => ({ where, opened, onToggle, listOpen, setListOpen }), [where, opened, onToggle, listOpen]);
}

// `indexHref`: where the shared server's list of reviews is (null when the
// page has no such list, as in a static copy), linked at the top.
// `inMenu`: it is in the phone menu's dialog, where a tap only goes somewhere,
// and `onGo` puts the menu away first. `reading`: a ref for the entry being read.
export const Contents = memo(function Contents({ nav, contents, indexHref = null, inMenu = false, onGo, reading }) {
  const { where, opened, onToggle, listOpen, setListOpen } = contents;
  const detail = useContext(ViewContext);
  const changes = useContext(ChangesContext);
  const live = detail !== null;
  const view = detail ?? 'default';
  const side = useRef(null);

  // keep the item being read in view, when the sidebar scrolls on its own
  useEffect(() => {
    const el = side.current;
    if (inMenu || !where.item || !reading.current || el.scrollHeight <= el.clientHeight || getComputedStyle(el).position !== 'sticky') return;
    const r = reading.current.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) el.scrollBy(0, r.top - b.top - el.clientHeight / 3);
  }, [where.item, inMenu, reading]);

  return (
    <nav className="toc-nav" aria-label="Contents" ref={side}>
      {indexHref && (
        <p className="toc-index">
          <a href={indexHref}>← All reviews</a>
        </p>
      )}
      {nav.view === 'ctl' ? (
        <>
          <ViewControl live={live} view={view} />
          <p className="view-hint" hidden={!live}>{HIDES[view]}</p>
        </>
      ) : (
        <p className="view-none">No attention ratings yet, so there is no detail filter and every item shows in full.</p>
      )}
      <div className="chg-slot">{changes?.control}</div>
      <details suppressHydrationWarning className="toc" open={listOpen} onToggle={(e) => { if (e.target === e.currentTarget) setListOpen(e.currentTarget.open); }}>
        <summary>Contents</summary>
        {runsOf(nav.sections).map((run, i) => (
          <Fragment key={i}>
            {run.group != null && <p className="toc-group">{run.group}</p>}
            <ul>
              {run.sections.map((s) => (
                <Section
                  key={s.dom}
                  s={s}
                  current={where.section === s.dom}
                  item={where.section === s.dom ? where.item : null}
                  open={Boolean(opened[s.dom])}
                  onToggle={onToggle}
                  inMenu={inMenu}
                  onGo={onGo}
                  reading={reading}
                />
              ))}
            </ul>
          </Fragment>
        ))}
      </details>
    </nav>
  );
});

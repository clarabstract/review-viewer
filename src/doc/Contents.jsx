// The contents of the page: the detail control (or the hint that there are no
// ratings), a place for the "what changed" control, and the sections, each
// folding open to its items. App.jsx draws it once, in the sidebar or in the
// phone menu's dialog, and holds what it knows (useContents), so it moves
// between the two without losing the reader's place in it.
//
// `nav` is navOf's (document-data.mjs): { view: 'ctl' | 'none', sections:
// [{ dom, title, count, num, group, items: [{ dom, title, code }] }] }.
// Sections with a group are listed under its name, after a run of sections
// without one.

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';

const VIEWS = [
  ['high', 'Must look'],
  ['default', 'Normal'],
  ['all', 'All'],
];

// what each choice hides, said under the control (the rules are the
// html[data-view] CSS in review-doc.mjs and the folds set below)
const HIDES = {
  high: 'Hides the detail of items rated Maybe or Skip: folded away, or cut down to a heading with a Show button.',
  default: 'Hides the detail of items rated Skip: folded away, or cut down to a heading with a Show button.',
  all: 'Hides nothing: every fold of items and notes is open.',
};

function ViewControl({ live, view, choose }) {
  const ref = useRef(null);
  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = VIEWS.findIndex(([v]) => v === view);
    const next = VIEWS[(i + step + VIEWS.length) % VIEWS.length][0];
    choose(next);
    ref.current?.querySelector(`[data-view="${next}"]`)?.focus();
  };
  return (
    <div className="view-ctl" role="radiogroup" aria-label="Detail" hidden={!live} ref={ref} onKeyDown={onKeyDown}>
      {VIEWS.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={String(v === view)} tabIndex={live ? (v === view ? 0 : -1) : undefined} data-view={v} onClick={() => choose(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

const Title = ({ item }) => (item.code ? <code>{item.title}</code> : item.title);

function Section({ s, current, item, open, onToggle }) {
  const head = (
    <>
      <a href={`#${s.dom}`} aria-current={current ? 'location' : undefined}>
        {s.num != null && (
          <>
            <span className="num">{s.num}.</span>{' '}
          </>
        )}
        {s.title}
      </a>
      {s.count != null && (
        <>
          {' '}
          <span className="doc-count">{String(s.count)}</span>
        </>
      )}
    </>
  );
  if (!s.items.length) return <li>{head}</li>;
  return (
    <li>
      <details suppressHydrationWarning className="toc-sec" open={open} onToggle={(e) => onToggle(s.dom, e.currentTarget.open)}>
        <summary>{head}</summary>
        <ul>
          {s.items.map((it) => (
            <li key={it.dom}>
              <a href={`#${it.dom}`} aria-current={it.dom === item ? 'true' : undefined}>
                <Title item={it} />
              </a>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

// Where the reader is: the last section whose top is above 30% of the
// window (else the first), and within it the last item above that line.
function whereNow(sections) {
  const line = window.innerHeight * 0.3;
  let cur = null;
  for (const s of sections) {
    const n = document.getElementById(s.dom);
    if (n && n.getBoundingClientRect().top < line) cur = s;
  }
  if (!cur) cur = sections[0] ?? null;
  let item = null;
  for (const it of cur?.items ?? []) {
    const n = document.getElementById(it.dom);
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

const savedView = () => {
  try {
    const v = localStorage.getItem('review-view');
    if (v === 'high' || v === 'default' || v === 'all') return v;
  } catch {}
  return 'default';
};

// What the contents know: the detail view chosen, the section and item being
// read, and which sections are open. The choice kept in the browser is taken
// up once the page is the browser's (`live`).
export function useContents(nav) {
  const [live, setLive] = useState(false);
  const [view, setView] = useState('default');
  const [where, setWhere] = useState({ section: null, item: null });
  // the one being read opens (and stays open), and the reader can open or close any
  const [opened, setOpened] = useState({});
  useLayoutEffect(() => {
    setView(savedView());
    setLive(true);
  }, []);

  const choose = (v) => {
    try {
      localStorage.setItem('review-view', v);
    } catch {}
    setView(v);
  };

  // the detail choice shows on the whole page, as html[data-view]
  useLayoutEffect(() => {
    if (!live || nav?.view !== 'ctl') return;
    document.documentElement.setAttribute('data-view', view);
    for (const n of document.querySelectorAll('.doc-item.rv-open')) n.classList.remove('rv-open');
    // folded bodies open when the item is high or everything shows; the
    // level groups' folds: the normal ones close for Must look, the low
    // ones open for All
    for (const d of document.querySelectorAll('details[data-body]')) d.open = d.getAttribute('data-body') === 'high' || view === 'all';
    for (const d of document.querySelectorAll('details[data-fold="low"]')) d.open = view === 'all';
    for (const d of document.querySelectorAll('details[data-fold="normal"]')) d.open = view !== 'high';
    // the other folds (notes on an item, "N more", a folded section): open for All, else as drawn.
    // Folds of detail inside an item (its cases, "add a missing case", a
    // diagram's Key, a declaration) hold no items and stay as drawn in every view.
    for (const d of document.querySelectorAll('main details.doc-marker, main details.doc-fold, main details.doc-section-fold')) {
      if (!d.hasAttribute('data-drawn-open')) d.setAttribute('data-drawn-open', String(d.open));
      d.open = view === 'all' || d.getAttribute('data-drawn-open') === 'true';
    }
  }, [live, nav?.view, view]);

  // follow the reading position, once a frame at most
  useEffect(() => {
    if (!live || !nav) return undefined;
    let queued = false;
    const mark = () => {
      queued = false;
      const now = whereNow(nav.sections);
      setWhere((was) => (was.section === now.section && was.item === now.item ? was : now));
    };
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(mark);
    };
    mark();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [live, nav]);

  useEffect(() => {
    if (where.section) setOpened((o) => (o[where.section] ? o : { ...o, [where.section]: true }));
  }, [where.section]);

  const onToggle = (dom, isOpen) => setOpened((o) => (Boolean(o[dom]) === isOpen ? o : { ...o, [dom]: isOpen }));

  return { live, view, choose, where, opened, onToggle };
}

// `indexHref`: where the shared server's list of reviews is (null when the
// page has no such list, as in a static copy), linked at the top.
// `changesRef` is given the place for the "what changed" control.
export function Contents({ nav, contents, indexHref = null, changesRef }) {
  const { live, view, choose, where, opened, onToggle } = contents;
  const listRef = useRef(null);

  // keep the item being read in view, when the sidebar scrolls on its own
  useEffect(() => {
    const a = listRef.current?.querySelector('.toc-sec ul a[aria-current]');
    const side = a?.closest('.toc-nav');
    if (!a || !side || side.scrollHeight <= side.clientHeight || getComputedStyle(side).position !== 'sticky') return;
    const r = a.getBoundingClientRect();
    const b = side.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) side.scrollTop += r.top - b.top - side.clientHeight / 3;
  }, [where.item]);

  return (
    <>
      {indexHref && (
        <p className="toc-index">
          <a href={indexHref}>← All reviews</a>
        </p>
      )}
      {nav.view === 'ctl' ? (
        <>
          <ViewControl live={live} view={view} choose={choose} />
          <p className="view-hint" hidden={!live}>{HIDES[view]}</p>
        </>
      ) : (
        <p className="view-none">No attention ratings yet, so there is no detail filter and every item shows in full.</p>
      )}
      <div className="chg-slot" ref={changesRef} />
      <details suppressHydrationWarning className="toc" open ref={listRef}>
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
                />
              ))}
            </ul>
          </Fragment>
        ))}
      </details>
    </>
  );
}

// The "what changed" view for a page drawn from a ReviewDoc. The server puts
// its configuration in <script id="changes-data">: { kind: 'doc', mode,
// source, error, comparison } (see doc-diff.mjs for the comparison). Only
// that kind is drawn here. A served page has the control that says what to compare with
// (since the reader's last visit, unless the address says otherwise) and asks the server
// for a comparison it wasn't served with, so switching never reloads it. Each changed item gets a tag in its head; the tag opens what
// changed. Items that are gone are listed at the top. Section rows (cmp.sections)
// and block rows (cmp.blocks, for blocks with an element id) are marked the same
// way; cmp.maps[dom] holds a redrawn diagram that replaces the one in that
// element. See "A comparison" in the README.
//
// The page's own elements are never given React children: what is drawn goes
// into hosts added next to them (hostIn, hostAfter), and the classes that mark
// a changed item are set on the item itself.

import { useApolloClient, useQuery } from '@apollo/client/react';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { doc } from '../client/apollo.mjs';
import { CHANGES, CHANGE_SOURCES, VERSIONS, VISIT } from '../client/documents.mjs';
import { shown } from '../client/place.mjs';
import { when } from './git-refs.mjs';
import { Refs } from './Refs.jsx';
import { useReview } from './LiveRoot.jsx';
import { usePageShared } from './PageShared.jsx';

const SYMBOL = { added: '+', changed: '•', removed: '−' };
// breaking-change verdicts (doc-diff.mjs attachVerdicts), as the tag and the explanation say them
const VERDICT = { major: 'breaking', check: 'check for callers' };
const VERDICT_TEXT = { major: 'Breaks callers', check: 'May break callers', minor: 'Additive' };
const EFFECT_TEXT = {
  major: 'Version effect: major (breaks callers).',
  check: 'Version effect: a person decides (some changes may break callers).',
  minor: 'Version effect: minor (additive only).',
  none: 'Version effect: none.',
};

// ---- The control ------------------------------------------------------------

// What ?changes= says: nothing for the last visit, else one of these (pick:
// nothing picked yet), or a source of the server's (git:<ref>, revision...).
const LAST_VISIT = 'last-visit';
const LAST_UPDATE = 'last-update';
const PICK = 'pick';
const OFF = 'off';
// which choice a source belongs to
const choiceOf = (source) => {
  if (source === LAST_VISIT || source === OFF) return source;
  return [LAST_UPDATE, 'revision', 'draft', 'uncommitted', 'last-commit', 'since-pull'].includes(source) ? LAST_UPDATE : PICK;
};

function setParams(params) {
  const u = new URL(location.href);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
  try { history.replaceState(history.state, '', u.toString()); } catch {}
}

// The versions to pick from, asked for once "Pick a version" is open, and a box for any other commit or range.
function Versions({ source, onSource }) {
  const { data, error } = useQuery(doc(VERSIONS));
  const refOf = (s) => (s.startsWith('git:') ? s.slice(4) : '');
  const [ref, setRef] = useState(refOf(source));
  const [from, setFrom] = useState(source);
  if (from !== source) { // picked from the list, or Back
    setFrom(source);
    setRef(refOf(source));
  }
  const submit = () => {
    const v = ref.trim();
    if (v) onSource(v.startsWith('git:') ? v : `git:${v}`);
  };
  return (
    <div className="chg-pick">
      {data ? (
        <ul>
          {data.versions.map((c) => {
            const id = `git:${c.sha.slice(0, 10)}`;
            return <li key={id}><button type="button" aria-pressed={String(id === source)} title={when(c.date)} onClick={() => onSource(id)}><code>{c.sha.slice(0, 7)}</code> {c.subject}</button></li>;
          })}
        </ul>
      ) : <small>{error ? 'Could not list the versions.' : 'Listing versions…'}</small>}
      <input
        type="text"
        id="chg-custom"
        placeholder="ref or a..b"
        aria-label="Compare with a commit or range"
        autoComplete="off"
        spellCheck="false"
        value={ref}
        onChange={(e) => setRef(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); submit(); } }}
      />
      <button type="button" disabled={!ref.trim()} onClick={submit}>Compare</button>
    </div>
  );
}

// `visit`: { since, changed, first } once the server has recorded it, { failed } if it couldn't, else null
const visitNote = (visit) => {
  if (!visit) return '';
  if (visit.failed) return 'Could not tell what you saw last.';
  if (!visit.since) return 'This is your first visit: nothing to compare with yet.';
  if (visit.first) return visit.changed ? 'This is your first visit: what changed since you first opened the page.' : 'This is your first visit: nothing has changed since you first opened the page.';
  return visit.changed ? `You were last here ${when(visit.since)}.` : `Nothing has changed since ${when(visit.since)}.`;
};

function Control({ source, onSource, visit, waiting, problem, hasComparison, only, onOnly }) {
  const { data, error } = useQuery(doc(CHANGE_SOURCES));
  const listed = data && data.changeSources;
  const chosen = choiceOf(source);
  const newest = listed && listed.sources[0];
  // an address may name one of the updates itself, which needn't be the newest
  const named = chosen === LAST_UPDATE && source !== LAST_UPDATE;
  const update = named ? listed && listed.sources.find((s) => s.id === source) : newest;
  const unlisted = error ? 'Could not list what to compare with.' : 'Checking…';
  const choices = [
    [LAST_VISIT, 'Since my last visit', visitNote(visit)],
    [LAST_UPDATE, 'Last update', update ? update.label : listed ? !named && listed.note : unlisted, !newest],
    [PICK, 'Pick a version', listed ? !listed.custom && 'No earlier version is committed.' : unlisted, !(listed && listed.custom)],
    [OFF, 'Off'],
  ];
  return (
    <div className="chg-ctl" role="group" aria-label="Changes">
      <b>Changes</b>
      {waiting ? <small role="status"> Comparing…</small> : null}
      {choices.map(([value, label, note, disabled]) => (
        <Fragment key={value}>
          <label className="chg-opt">
            <input type="radio" name="chg-source" value={value} checked={chosen === value} disabled={Boolean(disabled) && chosen !== value} onChange={() => onSource(value)} />
            <span>{label}{note ? <small aria-live="polite"><Refs text={note} compared control /></small> : null}</span>
          </label>
          {value === PICK && chosen === PICK ? <Versions source={source} onSource={onSource} /> : null}
        </Fragment>
      ))}
      {hasComparison ? <button type="button" aria-pressed={String(only)} onClick={() => onOnly(!only)}>Changed only</button> : null}
      {/* a comparison that failed says so here too, where it was asked for (the strip may be out of view) */}
      {problem ? <p className="chg-problem" role="alert"><Refs text={problem} compared /></p> : null}
    </div>
  );
}

// ---- The words of a change -----------------------------------------------------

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

function ChangeBox({ row, open }) {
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

// One marked item or section: its tags go in `tagHost` (in its head), what changed in `boxHost` (after it).
function Mark({ row, tagHost, boxHost }) {
  const [open, setOpen] = useState(false);
  const tag = useRef(null);
  const changed = row.change === 'changed';
  const toggle = changed ? () => setOpen((o) => !o) : undefined;
  // Escape closes an open box and puts focus back on its tag
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      setOpen(false);
      if (tag.current) tag.current.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  const verdict = row.breaking && row.breaking.verdict !== 'minor' ? row.breaking : null;
  return (
    <>
      {createPortal(
        <>
          <button type="button" ref={tag} className={`chg-tag chg-tag-${row.change}`} aria-expanded={String(open)} aria-label={`${row.change}: ${row.change === 'added' ? 'new since the comparison' : 'what changed?'}`} title={row.change === 'added' ? 'New since the comparison' : 'What changed?'} onClick={toggle}>
            {`${SYMBOL[row.change]} ${row.change}`}
          </button>
          {verdict ? <button type="button" className={`chg-tag chg-tag-${verdict.verdict}`} aria-expanded="false" title={verdict.why} onClick={toggle}>{VERDICT[verdict.verdict]}</button> : null}
        </>,
        tagHost,
      )}
      {changed ? createPortal(<ChangeBox row={row} open={open} />, boxHost) : null}
    </>
  );
}

// ---- The strip at the top ------------------------------------------------------

function ItemLink({ row, gone }) {
  const name = row.code ? <code><Refs text={row.title} compared control={!gone} /></code> : <Refs text={row.title} compared control={!gone} />;
  return gone ? name : <a href={`#${row.dom}`}>{name}</a>;
}

// A row reads as a sentence: "Section 3 changed: the request flow", "Component x changed: statement changed".
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const VERB = { added: 'added', changed: 'changed', removed: 'removed' };
// the row's reason, without repeating its verb ("added; possibly renamed from x" says "possibly renamed from x")
const reasonOf = (row, change = row.change) => {
  const s = row.summary ? String(row.summary) : '';
  return s === change ? '' : s.replace(new RegExp(`^${change}; `), '');
};

// A section or block row: linked to its element unless it is gone. A section says its number, a block
// says its section, and a part that is no block of a section (the summary, a fact) is its own subject.
function PartLink({ row, noun }) {
  const title = row.title ? <Refs text={row.title} compared control={row.change !== 'removed'} /> : noun === 'block' ? 'A block' : null;
  const link = title && row.change !== 'removed' && row.dom ? <a href={`#${row.dom}`}>{title}</a> : title;
  const verb = VERB[row.change] || row.change;
  const reason = reasonOf(row);
  const tail = reason ? <span className="chg-sum">{` (${reason})`}</span> : null;
  const sec = noun === 'section' ? /^section-(\d+)$/.exec(row.dom || '') : /^s(\d+)-b/.exec(row.dom || '');
  const n = row.number != null ? row.number : sec ? sec[1] : null;
  if (noun === 'section') {
    return <span>{n != null ? `Section ${n} ${verb}` : `A section ${row.change === 'changed' ? verb : `was ${verb}`}`}{link ? <>{': '}{link}</> : null}{tail}</span>;
  }
  if (n != null) return <span>{`A part of section ${n} ${row.change === 'changed' ? verb : `was ${verb}`}`}{link ? <>{': '}{link}</> : null}{tail}</span>;
  return <span>{link} {row.change === 'changed' ? verb : `was ${verb}`}{tail}</span>;
}

// An item row: "Component x changed: its one-line reason" (row.kind names the sort of item, row.summary the reason).
function Said({ row, change = row.change, children }) {
  const reason = reasonOf(row, change);
  return (
    <span>
      {row.kind ? `${cap(String(row.kind))} ` : null}
      {children}
      {` ${VERB[change] || change}`}
      {reason ? <span className="chg-sum">{`: ${reason}`}</span> : null}
    </span>
  );
}

// What was compared, said once: "Uncommitted changes (HEAD → working tree)" and "517e538 → Working tree" make
// "Uncommitted changes · 517e538 → Working tree"; a label without a range in brackets is followed by the pair.
function sourceText(src) {
  const label = String(src.label || '');
  const pair = src.oldLabel ? `${src.oldLabel} → ${src.newLabel}` : '';
  if (!pair || label.toLowerCase() === pair.toLowerCase()) return label;
  if (/\s*\([^()]*→[^()]*\)\s*$/.test(label)) return `${label.replace(/\s*\([^()]*\)\s*$/, '')} · ${pair}`;
  return label ? `${label} (${pair})` : pair;
}

// How many were added, changed and removed: in the comparison's own words (counts.text) when it has them, else the numbers
function tallyOf(cmp) {
  const c = cmp.counts || {};
  return c.text || [`${c.added} added`, `${c.changed} changed`, `${c.removed} removed`].join(', ');
}

function Strip({ cfg }) {
  const cmp = cfg.comparison;
  if (cfg.error) {
    return (
      <section className="chg-strip" id="changes" aria-label="What changed">
        <h2>What changed</h2>
        <p className="chg-problem"><Refs text={cfg.error} compared /></p>
      </section>
    );
  }
  const rows = [
    ...(cmp.items || []).map((r) => [r.change, <Said row={r}><ItemLink row={r} /></Said>]),
    ...(cmp.gone || []).map((r) => ['removed', <Said row={r} change="removed">{r.breaking ? (
      <span>
        <ItemLink row={r} gone />
        {' '}
        <span className="chg-why"><Refs text={`${VERDICT_TEXT[r.breaking.verdict]}: ${r.breaking.why}`} compared /></span>
      </span>
    ) : <ItemLink row={r} gone />}</Said>]),
    ...(cmp.verdictsElsewhere || []).filter((v) => v.verdict !== 'minor').map((v) => ['changed', (
      <span>
        <code><Refs text={v.ref} compared /></code>
        {' '}
        <span className="chg-why"><Refs text={`${VERDICT_TEXT[v.verdict]}: ${v.why}`} compared /></span>
      </span>
    )]),
    ...(cmp.sections || []).map((r) => [r.change, <PartLink row={r} noun="section" />]),
    ...(cmp.blocks || []).map((r) => [r.change, <PartLink row={r} noun="block" />]),
  ];
  const meta = `${cmp.source ? `${sourceText(cmp.source)} · ` : ''}${tallyOf(cmp)}.${cmp.notice ? ` ${cmp.notice}` : ''}`;
  return (
    <section className="chg-strip" id="changes" aria-label="What changed">
      <h2>What changed</h2>
      {!rows.length ? <p>Nothing on this page changed.</p> : (
        <ul>
          {rows.map((r, i) => (
            <li key={i}>
              <span className={`chg-mark chg-mark-${r[0]}`} aria-label={r[0]}>{SYMBOL[r[0]]}</span>
              {' '}
              {r[1]}
            </li>
          ))}
        </ul>
      )}
      {cmp.effect ? <p className={`chg-effect chg-effect-${cmp.effect}`}>{EFFECT_TEXT[cmp.effect]}</p> : null}
      {cmp.verdictsError ? <p className="chg-problem"><Refs text={`The breaking-change check failed: ${cmp.verdictsError}`} compared /></p> : null}
      <p className="chg-meta"><Refs text={meta} compared /></p>
    </section>
  );
}

// ---- The whole view --------------------------------------------------------------

// One comparison on the page: the strip, and the marks, which go when it does.
function Comparison({ comparison, error, hosts, only }) {
  const [marks, setMarks] = useState([]);
  useLayoutEffect(() => {
    if (!comparison) return undefined;
    const [made, undo] = marksOf(comparison);
    setMarks(made);
    return () => {
      undo();
      setMarks([]);
    };
  }, [comparison]);
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('chg-only', only && Boolean(comparison));
  }, [only, comparison]);
  // the phone menu says what is compared
  const { setChanges } = usePageShared();
  useEffect(() => {
    setChanges(comparison ? { tally: tallyOf(comparison), only } : null);
  }, [setChanges, comparison, only]);
  return (
    <>
      {hosts.strip && (comparison || error) ? createPortal(<Strip cfg={{ comparison, error }} />, hosts.strip) : null}
      {marks.map((m) => <Mark key={`${m.block ? 'block' : 'row'}:${m.row.dom}`} row={m.row} tagHost={m.tagHost} boxHost={m.boxHost} />)}
    </>
  );
}

// Remembers the first thing in view, and returns what puts it back where it was once the page around it has changed.
function holdPlace() {
  if (!window.scrollY) return () => {};
  const top = (el) => el.getBoundingClientRect().top;
  const el = [...document.querySelectorAll('main :is(h2, h4, p, li, textarea)')].find((n) => top(n) > 0 && shown(n) && !n.closest('.chg-strip, .chg-box'));
  const was = el && top(el);
  return () => { if (el && el.isConnected) window.scrollBy({ top: top(el) - was, behavior: 'instant' }); };
}

const ACTIVE_EVERY_MS = 5 * 60 * 1000;

// Records the visit: opening the page (again for another reviewer), then that
// the reader is still at it, at most every few minutes.
function useVisit(page) {
  const client = useApolloClient();
  const review = useReview();
  const reviewer = review && review.reviewer && review.reviewer.id;
  const [visit, setVisit] = useState(null);
  useEffect(() => {
    if (!reviewer) return undefined;
    let gone = false;
    let last = Date.now();
    const send = (variables) => client.mutate({ mutation: doc(VISIT), variables });
    const done = (v) => { if (!gone) setVisit(v); };
    send({ page }).then((r) => done(r.data.visit), () => done({ failed: true }));
    const active = () => {
      if (Date.now() - last < ACTIVE_EVERY_MS) return;
      last = Date.now();
      send({}).catch(() => {});
    };
    const on = ['pointerdown', 'keydown', 'scroll'];
    for (const t of on) window.addEventListener(t, active, { passive: true, capture: true });
    return () => {
      gone = true;
      for (const t of on) window.removeEventListener(t, active, { capture: true });
    };
  }, [client, reviewer, page]);
  return visit;
}

// The view on a served page: the choice (the address has it too), and the
// comparison for it, in the page already or asked of the server.
function ServedChanges({ cfg, hosts, only: first }) {
  const [source, setSource] = useState(cfg.source || LAST_VISIT);
  const [only, setOnly] = useState(first);
  const [drawn, setDrawn] = useState(cfg); // what is on the page: stays until the next one is here
  const page = window.REVIEW_SERVER.version;
  const visit = useVisit(page);
  const baked = source === cfg.source && Boolean(cfg.comparison || cfg.error);
  const ask = !baked && source !== OFF && source !== PICK && (source !== LAST_VISIT || Boolean(visit && visit.changed));
  const { data, error } = useQuery(doc(CHANGES), { variables: { source, page }, skip: !ask });
  const comparison = baked ? cfg.comparison : (ask && data && data.changes) || null;
  const problem = baked ? cfg.error : (ask && error && error.message) || null;
  const waiting = ask && !data && !error;
  useEffect(() => {
    if (waiting || (drawn.comparison === comparison && drawn.error === problem)) return undefined;
    const t = setTimeout(() => {
      const putBack = holdPlace();
      flushSync(() => setDrawn({ comparison, error: problem }));
      putBack();
    });
    return () => clearTimeout(t);
  }, [waiting, comparison, problem, drawn]);
  // Back and Forward: the address says what is compared
  useEffect(() => {
    const onBack = () => {
      const q = new URLSearchParams(location.search);
      setSource(q.get('changes') || LAST_VISIT);
      setOnly(q.get('only') === '1');
    };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);
  const chooseOnly = (on) => {
    setOnly(on);
    setParams({ only: on && '1' });
  };
  const choose = (next) => {
    setSource(next);
    setOnly(false);
    setParams({ changes: next !== LAST_VISIT && next, only: null });
  };
  return (
    <>
      {hosts.control ? createPortal(<Control source={source} onSource={choose} visit={visit} waiting={waiting} problem={problem} hasComparison={Boolean(drawn.comparison)} only={only} onOnly={chooseOnly} />, hosts.control) : null}
      <Comparison comparison={drawn.comparison} error={drawn.error} hosts={hosts} only={only} />
    </>
  );
}

// ---- Putting it on the page ------------------------------------------------------

const host = (tag = 'div') => {
  const n = document.createElement(tag);
  n.setAttribute('data-rv-mount', '');
  return n;
};

// opens every fold the node sits in, so a changed item isn't hidden
function unfold(node) {
  for (let p = node.parentElement; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true;
}

// A changed item whose cases changed (row.cases) opens on them: its cases fold is open, and the
// cases that didn't change fold away, each run of them behind "N unchanged cases".
function openOnCases(node, row) {
  const fold = node.querySelector(':scope > details[data-cases-fold]');
  if (!fold || fold.hasAttribute('data-fill-from') || fold.querySelector('.chg-unchanged')) return [];
  const shown = new Set(row.cases.map((c) => c.label));
  let run = [];
  const folds = [];
  const flush = () => {
    if (!run.length) return;
    const d = document.createElement('details');
    d.className = 'chg-unchanged';
    const sum = document.createElement('summary');
    sum.textContent = `${run.length} unchanged case${run.length === 1 ? '' : 's'}`;
    d.appendChild(sum);
    run[0].parentNode.insertBefore(d, run[0]);
    for (const n of run) d.appendChild(n);
    folds.push(d);
    run = [];
  };
  for (const sec of fold.querySelectorAll('section.gk-case')) {
    const h = sec.querySelector(':scope > h5');
    if (shown.has(h ? h.textContent : '')) flush();
    else {
      if (run.length && run[run.length - 1].nextElementSibling !== sec) flush();
      run.push(sec);
    }
  }
  flush();
  fold.open = true;
  return folds;
}

// Marks the changed items and sections on the page and makes the hosts their tags and boxes go in.
// Returns the marks and what takes them off again; the folds opened for them stay open.
function marksOf(cmp) {
  const marks = [];
  const added = []; // elements of this comparison's own
  const classed = []; // [element, classes]
  const folds = [];
  const addClass = (node, ...names) => {
    const fresh = names.filter((c) => !node.classList.contains(c));
    node.classList.add(...fresh);
    classed.push([node, fresh]);
  };
  const mark = (node, head, row, block = false) => {
    if (block) addClass(node, 'chg-has', `chg-block-${row.change}`);
    else addClass(node, 'chg', `chg-${row.change}`);
    const section = node.closest('.doc-section');
    if (section) addClass(section, 'chg-has');
    const tagHost = host('span');
    tagHost.className = 'chg-host';
    let boxHost = null;
    const slot = block && node.querySelector('[data-chg-slot]'); // the summary: its tag goes beside it
    if (slot) slot.appendChild(tagHost);
    else if (block) node.insertBefore(tagHost, node.firstChild); // a block has no head of its own: the tag leads it
    else head.appendChild(tagHost);
    if (row.change === 'changed') {
      boxHost = host();
      if (slot) slot.parentElement.insertAdjacentElement('afterend', boxHost);
      else if (block) tagHost.insertAdjacentElement('afterend', boxHost);
      else head.insertAdjacentElement('afterend', boxHost);
    }
    added.push(tagHost, ...(boxHost ? [boxHost] : []));
    marks.push({ row, tagHost, boxHost, block });
  };
  for (const row of cmp.items || []) {
    const node = document.getElementById(row.dom);
    if (!node) continue;
    const head = node.querySelector('[data-target-head]') || node.firstElementChild;
    if (head) mark(node, head, row);
    unfold(node);
    if (row.change === 'changed' && row.cases && row.cases.length) folds.push(...openOnCases(node, row));
  }
  for (const row of cmp.sections || []) {
    const node = document.getElementById(row.dom);
    const head = node && node.querySelector('h2');
    if (head) mark(node, head, row);
  }
  for (const row of cmp.blocks || []) {
    const node = row.dom && document.getElementById(row.dom);
    if (node && row.change !== 'removed') mark(node, null, row, true);
  }
  // a diagram redrawn with what was taken out of it replaces the one on the page; the markup is the server's, drawn and escaped
  for (const [dom, html] of Object.entries(cmp.maps || {})) {
    const node = document.getElementById(dom);
    const old = node && (node.matches('.diagram') ? node : node.querySelector('.diagram'));
    if (!old) continue;
    const copy = document.createElement('div');
    copy.className = 'diagram chg-ghostmap';
    copy.setAttribute('data-rv-mount', '');
    copy.innerHTML = html;
    added.push(copy);
    addClass(old, 'chg-replaced');
    old.insertAdjacentElement('afterend', copy);
    const section = node.closest('.doc-section');
    if (section) addClass(section, 'chg-has');
  }
  const undo = () => {
    for (const n of added) n.remove();
    for (const [n, names] of classed) n.classList.remove(...names);
    for (const d of folds) d.replaceWith(...[...d.childNodes].slice(1)); // all but its summary
  };
  return [marks, undo];
}

// What the server put in the page for this view, or null: no data, or data of another kind.
export function changesConfig() {
  const data = document.getElementById('changes-data');
  if (!data) return null;
  try {
    const cfg = JSON.parse(data.textContent);
    return cfg && cfg.kind === 'doc' ? cfg : null;
  } catch {
    return null;
  }
}

// `cfg`: changesConfig()'s. The control goes in the contents, where they keep
// a place for it (PageShared.jsx), or in the header on a page without them;
// with it (mode server) the view needs the page's Apollo provider around it.
export function Changes({ cfg }) {
  const { changesSlot } = usePageShared();
  const [own, setOwn] = useState({ control: null, strip: null });
  const served = cfg.mode === 'server';
  useLayoutEffect(() => {
    const made = { control: null, strip: null };
    if (served && !document.querySelector('.chg-slot')) document.querySelector('.top')?.appendChild((made.control = host()));
    const main = (served || cfg.comparison) && document.querySelector('main');
    if (main) main.insertBefore((made.strip = host()), main.firstChild);
    setOwn(made);
    return () => {
      made.control?.remove();
      made.strip?.remove();
    };
  }, [cfg, served]);
  const hosts = { control: changesSlot ?? own.control, strip: own.strip };
  const [only] = useState(() => new URLSearchParams(location.search).get('only') === '1');
  return served ? <ServedChanges cfg={cfg} hosts={hosts} only={only} /> : <Comparison comparison={cfg.comparison} error={cfg.error} hosts={hosts} only={only} />;
}

// The "what changed" view for a page drawn from a ReviewDoc. The server puts
// its configuration in <script id="changes-data">: { kind: 'doc', mode,
// source, error, comparison } (see doc-diff.mjs for the comparison). Only
// that kind is drawn here. A served page has the control that says what to compare with
// (since the reader's last visit, unless the address says otherwise) and asks the server
// for a comparison it wasn't served with, so switching never reloads it. Items that are gone
// are listed at the top.
//
// It is around the page: the comparison goes to the page's own parts, which
// draw what changed in them (comparison.mjs, Marks.jsx), and the control and
// the strip go where the page has a place for them (ChangesContext).

import { useApolloClient, useQuery } from '@apollo/client/react';
import { Fragment, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigate } from 'react-router';
import { doc } from '../client/apollo.mjs';
import { CHANGES, CHANGE_SOURCES, VERSIONS, VISIT } from '../client/documents.mjs';
import { inView } from '../client/place.mjs';
import { ChangesContext, ComparisonContext, DocumentContext, FoldActionsContext, SpotsContext, useDocument } from '../doc/context.mjs';
import { foldId, kindOf } from '../doc/folds.mjs';
import { useHydrated } from '../doc/hooks.mjs';
import { GoneItem, ItemLink } from '../doc/ItemLink.jsx';
import { InlineProse } from '../doc/Prose.jsx';
import { linkOf } from '../document-data.mjs';
import { comparisonView } from './comparison.mjs';
import { when } from './git-refs.mjs';
import { useReview } from './LiveRoot.jsx';
import { SYMBOL, VERDICT_TEXT } from './Marks.jsx';
import { Refs } from './Refs.jsx';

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

// What the address says is compared, and the way to change it, in place of the entry the reader is on.
function useChoice() {
  const { search, hash, state } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  const choose = (next) => {
    for (const [k, v] of Object.entries(next)) if (v) params.set(k, v); else params.delete(k);
    navigate({ search: params.toString(), hash }, { replace: true, state });
  };
  return [{ source: params.get('changes') || LAST_VISIT, only: params.get('only') === '1' }, choose];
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
  const compare = () => {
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
      <form action={compare}>
      <input
        type="text"
        id="chg-custom"
        placeholder="ref or a..b"
        aria-label="Compare with a commit or range"
        autoComplete="off"
        spellCheck="false"
        value={ref}
        onChange={(e) => setRef(e.target.value)}
      />
      <button type="submit" disabled={!ref.trim()}>Compare</button>
      </form>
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

// ---- The strip at the top ------------------------------------------------------

// A finding is known by a slug, which says little: its title is the first
// sentence of what it says, unless the document gives it one of its own.
function findingTitle({ title }, { kindSlug, body }) {
  if (kindSlug !== 'finding' || !body || /\s/.test(title.trim())) return null;
  const said = body.trim().replace(/\s+/g, ' ');
  return (/^.+?[.!?](?=\s+[^\sa-z]|$)/.exec(said)?.[0] ?? said).replace(/\.$/, '');
}
const wasOf = (row) => ({ ...row.was, kindSlug: row.was?.kindSlug ?? row.kind });

// The item a row is about: a link to it, or its name when it is gone.
function Named({ row, gone, finding }) {
  const text = finding ? <InlineProse text={finding} control links={false} /> : <Refs text={row.title} compared control={!gone} />;
  const name = row.code && !finding ? <code>{text}</code> : text;
  return gone ? <GoneItem row={row}>{name}</GoneItem> : <ItemLink to={row.dom}>{name}</ItemLink>;
}

// What the breaking-change checker says of something that has no row of its own
function Elsewhere({ verdict: v }) {
  const to = linkOf(useDocument(), v.ref);
  const name = <code><Refs text={v.ref} compared control={Boolean(to)} /></code>;
  return (
    <span>
      {to ? <ItemLink to={to.dom}>{name}</ItemLink> : name}
      {' '}
      <Verdict of={v} />
    </span>
  );
}
const Verdict = ({ of: { verdict, why } }) => <span className="chg-why"><Refs text={`${VERDICT_TEXT[verdict]}: ${why}`} compared /></span>;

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
  const link = title && row.change !== 'removed' && row.dom ? <ItemLink to={row.dom}>{title}</ItemLink> : title;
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
// A finding's title is a sentence of its own, so it comes last: "Finding added: the hold is never released".
function Said({ row, gone = false }) {
  const { items } = useDocument();
  const change = gone ? 'removed' : row.change;
  const reason = reasonOf(row, change);
  const item = gone ? wasOf(row) : items[row.dom];
  const finding = item && findingTitle(row, item);
  const name = <Named row={row} gone={gone} finding={finding} />;
  const verdict = gone && row.breaking ? <>{' '}<Verdict of={row.breaking} /></> : null;
  if (finding) return <span>{`Finding ${VERB[change] || change}: `}{name}{reason ? <span className="chg-sum">{` (${reason})`}</span> : null}{verdict}</span>;
  return (
    <span>
      {row.kind ? `${cap(String(row.kind))} ` : null}
      {name}
      {verdict}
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
    ...(cmp.items || []).map((r) => [r.change, <Said row={r} />]),
    ...(cmp.gone || []).map((r) => ['removed', <Said row={r} gone />]),
    ...(cmp.verdictsElsewhere || []).filter((v) => v.verdict !== 'minor').map((v) => ['changed', <Elsewhere verdict={v} />]),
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
              <span className={`chg-mark chg-mark-${r[0]}`} role="img" aria-label={r[0]}>{SYMBOL[r[0]]}</span>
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

// Remembers the first part of the page in view, and returns what puts it back where it was once the page around it has changed.
function holdPlace(spots) {
  if (!window.scrollY) return () => {};
  const top = (el) => el.getBoundingClientRect().top;
  const el = inView(spots);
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

// Opens what is folded around the items that changed, and the cases of those whose cases did.
function useOpenOnChanges(view) {
  const spots = useContext(SpotsContext);
  const { openFolds } = useContext(FoldActionsContext);
  useLayoutEffect(() => {
    if (!view) return;
    const around = view.items.flatMap((dom) => (spots.find(`dom:${dom}`)?.around ?? []).filter((f) => !f.open && kindOf(f.id) !== 'shown').map((f) => f.id));
    const ids = [...new Set([...around, ...view.inCases.map((dom) => foldId(dom, 'cases'))])];
    if (ids.length) openFolds(ids);
  }, [view, spots, openFolds]);
}

// The page with a comparison on it, once the browser has the page: the server draws it without. `control`: the choice of what to compare with, on a served page.
function Compared({ comparison, error, only, control = null, children }) {
  const value = useContext(DocumentContext);
  const live = useHydrated();
  const all = useMemo(() => comparisonView(comparison, value), [comparison, value]);
  const view = useMemo(() => all && { ...all, only }, [all, only]);
  useOpenOnChanges(live ? all : null);
  const changes = useMemo(() => ({
    control,
    strip: comparison || error ? <Strip cfg={{ comparison, error }} /> : null,
    tally: comparison ? tallyOf(comparison) : null,
    only,
  }), [control, comparison, error, only]);
  return (
    <ChangesContext.Provider value={live ? changes : null}>
      <ComparisonContext.Provider value={live ? view : null}>{children}</ComparisonContext.Provider>
    </ChangesContext.Provider>
  );
}

// On a served page: the choice (the address has it), and the comparison for
// it, in the page already or asked of the server.
function ServedChanges({ cfg, children }) {
  const [{ source, only }, choose] = useChoice();
  const spots = useContext(SpotsContext);
  const [drawn, setDrawn] = useState(cfg); // what is on the page: stays until the next one is here
  const page = window.REVIEW_SERVER.version;
  const visit = useVisit(page);
  const baked = source === (cfg.source || LAST_VISIT) && Boolean(cfg.comparison || cfg.error);
  const ask = !baked && source !== OFF && source !== PICK && (source !== LAST_VISIT || Boolean(visit && visit.changed));
  const { data, error } = useQuery(doc(CHANGES), { variables: { source, page }, skip: !ask });
  const comparison = baked ? cfg.comparison : (ask && data && data.changes) || null;
  const problem = baked ? cfg.error : (ask && error && error.message) || null;
  const waiting = ask && !data && !error;
  useEffect(() => {
    if (waiting || (drawn.comparison === comparison && drawn.error === problem)) return undefined;
    const t = setTimeout(() => {
      const putBack = holdPlace(spots);
      flushSync(() => setDrawn({ comparison, error: problem }));
      putBack();
    });
    return () => clearTimeout(t);
  }, [waiting, comparison, problem, drawn, spots]);
  const control = (
    <Control
      source={source}
      onSource={(next) => choose({ changes: next !== LAST_VISIT && next, only: null })}
      visit={visit}
      waiting={waiting}
      problem={problem}
      hasComparison={Boolean(drawn.comparison)}
      only={only}
      onOnly={(on) => choose({ only: on && '1' })}
    />
  );
  return <Compared comparison={drawn.comparison} error={drawn.error} only={only} control={control}>{children}</Compared>;
}

// A static copy has the comparison it was made with, if any.
function StaticChanges({ cfg, children }) {
  const [{ only }] = useChoice();
  return <Compared comparison={cfg.comparison} error={cfg.comparison ? cfg.error : null} only={only}>{children}</Compared>;
}

// What the server put in the page for this view, or null: no data, or data of another kind.
export function changesConfig() {
  // eslint-disable-next-line no-restricted-properties -- the server's JSON, outside what React draws
  const data = document.getElementById('changes-data');
  if (!data) return null;
  try {
    const cfg = JSON.parse(data.textContent);
    return cfg && cfg.kind === 'doc' ? cfg : null;
  } catch {
    return null;
  }
}

// `cfg`: changesConfig()'s. With mode server, the view needs the page's Apollo provider around it.
export function Changes({ cfg, children }) {
  if (!cfg) return children;
  const View = cfg.mode === 'server' ? ServedChanges : StaticChanges;
  return <View cfg={cfg}>{children}</View>;
}

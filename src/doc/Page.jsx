// The page: the document (document-data.mjs) drawn with React, on the server
// and again in the browser, which takes over the same tree. What can be
// decided, asked or commented on draws its own controls, from the review
// (ReviewContext): without one, on the server and in a static copy, there
// are none. The markup says where each address is: data-target and
// data-accepts on everything that can be answered.
//
// An item can be on the page more than once: its own entry, shown again in
// another list, and in a preview (Preview.jsx). Each is the same component;
// PlaceContext says which, and only an item's own entry has its element id.

import { Fragment, memo, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { casesCount, entryDom, isOwn } from '../document-data.mjs';
import { Acts } from '../ui/Acts.jsx';
import { CardState, LeftToDecide, OpenCount, StateIcon, SummaryLive, useStateOf } from '../ui/ItemState.jsx';
import { caseMark, sameView, viewOf } from '../ui/item-view.mjs';
import { LevelMark, LevelPill } from '../ui/LevelPill.jsx';
import { ApproveBox, FindingBox, NoteBox, ReqBox, finishedState } from '../ui/NoteControls.jsx';
import { OutcomeBlock } from '../ui/OutcomeBlock.jsx';
import { Code, Refs } from '../ui/Refs.jsx';
import { ReturnOffer } from '../client/ReturnOffer.jsx';
import { PlaceContext, ReviewContext, useDocument, usePlace } from './context.mjs';
import { Fold } from './Fold.jsx';
import { Gherkin } from './Gherkin.jsx';
import { useHydrated, useNarrow } from './hooks.mjs';
import { Icon } from './icons.jsx';
import { InlineProse, Prose, paragraphsOf } from './Prose.jsx';

const html = (h) => ({ __html: h });

// A tag: a chip of text, coloured only when its tone means something; one
// with an `icon` (a kind: library, service, requirement...) is the icon and
// its word, no chip; one with a `dot` (a tone) leads with a dot of that colour.
// `title` says more on hover.
export function Tag({ tag }) {
  if (tag.icon)
    return (
      <span className={`doc-kind${tag.tone ? ` doc-tag-${tag.tone}` : ''}`} title={tag.title ?? undefined}>
        <Icon name={tag.icon} />
        {tag.text ? <span><Refs text={tag.text} /></span> : <span className="doc-sr-only">{tag.title ?? tag.icon}</span>}
      </span>
    );
  return (
    <span className={`doc-tag${tag.tone ? ` doc-tag-${tag.tone}` : ''}${tag.dot ? ' doc-tag-dotted' : ''}`} title={tag.title ?? undefined}>
      {tag.dot && <span className={`doc-dot doc-dot-${tag.dot}`} aria-hidden="true" />}
      <Refs text={tag.text} />
    </span>
  );
}

function Tags({ tags }) {
  return (tags ?? []).map((tag, i) => <Tag key={i} tag={tag} />);
}

// Prose as plain text, for a title attribute: code and references as their text.
const plainText = (s) => paragraphsOf(s).join(' ').replace(/\s*\n\s*/g, ' ').replace(/`([^`]*)`/g, '$1').replace(/\{([^{}\s]+)\}/g, '$1');

// A link field value { href, text? }: only web addresses become links.
const isLink = (v) => v !== null && typeof v === 'object' && typeof v.href === 'string';
function LinkValue({ v }) {
  return /^https?:\/\//i.test(v.href) ? <a href={v.href}><Refs text={v.text ?? v.href} control /></a> : <code><Refs text={v.text ?? v.href} /></code>;
}

// A marked line in a field's list: { text, mark: 'check' | 'routine', why?, label? }.
const markOf = (v) => (v !== null && typeof v === 'object' && !isLink(v) ? v.mark ?? null : null);

// A line to check: said in words and weight, its why under it; `list` names
// the field it is from (the flagged lines beneath a closed item).
function CheckLine({ v, list }) {
  return (
    <li className="doc-line-check">
      <span className="doc-level-mark">{v.label ?? 'Check'}</span>{' '}
      {list != null && (
        <>
          <span className="doc-line-list">{list}:</span>{' '}
        </>
      )}
      <span className="doc-line-text">
        <InlineProse text={v.text} />
      </span>
      {v.why && (
        <>
          {' '}
          <span className="doc-line-why">
            <InlineProse text={v.why} />
          </span>
        </>
      )}
    </li>
  );
}

function FieldLine({ v }) {
  const mark = markOf(v);
  if (mark === 'check') return <CheckLine v={v} />;
  // a routine line stays where it is, dimmed, and says so to a screen reader and in its title
  if (mark === 'routine') {
    const label = v.label ?? 'Routine';
    return (
      <li className="doc-line-routine" title={v.why ? `${label}: ${plainText(v.why)}` : label}>
        <span className="doc-sr-only">{label}: </span>
        <InlineProse text={v.text} />
      </li>
    );
  }
  return <li>{isLink(v) ? <LinkValue v={v} /> : <InlineProse text={v !== null && typeof v === 'object' ? v.text : v} />}</li>;
}

function FieldValue({ f }) {
  if (Array.isArray(f.value))
    return !f.value.length && f.empty != null ? (
      <span className="doc-empty">{f.empty}</span>
    ) : (
      <ul>
        {f.value.map((v, j) => (
          <FieldLine key={j} v={v} />
        ))}
      </ul>
    );
  return isLink(f.value) ? <LinkValue v={f.value} /> : <InlineProse text={f.value} />;
}

// Fields side by side, each under its label.
function Cols({ fields }) {
  return (
    <div className="doc-cols">
      {fields.map((f, i) => (
        <div key={i} className="doc-col">
          <h5><Refs text={f.label} /></h5>
          <FieldValue f={f} />
        </div>
      ))}
    </div>
  );
}

// Fields as labels and values; a run of fields with `col` is drawn side by side instead.
export function Fields({ fields }) {
  if (!(fields ?? []).length) return null;
  const runs = [];
  for (const f of fields) {
    const col = f.heading ? 'heading' : f.col ? 'col' : 'dl';
    if (!runs.length || runs[runs.length - 1].col !== col) runs.push({ col, fields: [] });
    runs[runs.length - 1].fields.push(f);
  }
  return runs.map((r, k) =>
    r.col === 'heading' ? (
      <div key={k} className="doc-headed">
        {r.fields.map((f, i) => (
          <div key={i} className="doc-col">
            <h5><Refs text={f.label} /></h5>
            <FieldValue f={f} />
          </div>
        ))}
      </div>
    ) : r.col === 'col' ? (
      <Cols key={k} fields={r.fields} />
    ) : (
      <dl key={k} className="doc-fields">
        {r.fields.map((f, i) => [
          <dt key={`t${i}`}>{f.label}</dt>,
          <dd key={`d${i}`}>
            <FieldValue f={f} />
          </dd>,
        ])}
      </dl>
    ),
  );
}

// The lines to check in an item's fields, each with its field's label.
export const flaggedLines = (item) =>
  (item.fields ?? []).flatMap((f) => (Array.isArray(f.value) ? f.value.filter((v) => markOf(v) === 'check').map((v) => ({ v, list: f.label })) : []));

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// A fold whose body is drawn once it has been open: an item shown again
// says where its own entry is until then (and without script).
function useFill(open) {
  const [opened, setOpened] = useState(false);
  const hydrated = useHydrated();
  return [opened || (open && hydrated), () => setOpened(true)];
}
const Elsewhere = ({ item }) => (
  <p>
    <a href={`#${item.dom}`}><Refs text={item.title} control /></a>
  </p>
);

// The fold that holds an item's cases (item.cases): its summary says how
// many, and, when `unreviewed`, whether they are still to check; in it,
// `text` (prose) and the cases themselves (`body`, drawn by Gherkin.jsx).
function Cases({ item, copy, view, children }) {
  const c = item.cases;
  const [filled, fill] = useFill(false);
  const mark = c.unreviewed ? caseMark(view) : null;
  return (
    <Fold className="doc-cases" data-fill-from={copy ? item.dom : undefined} data-filled={copy && filled ? '1' : undefined} data-cases-fold="" open={Boolean(c.open) && !copy} onOpen={copy ? fill : undefined}>
      <summary>
        {c.summary != null ? <InlineProse text={c.summary} control /> : c.body?.error ? 'cases unavailable' : plural(casesCount(c), 'test case')}
        {mark && <span className="doc-case-state" data-case-state="">{mark}</span>}
      </summary>
      <div className="doc-cases-body">
        {copy && !filled ? (
          <Elsewhere item={item} />
        ) : (
          <>
            {c.text && <Prose text={c.text} />}
            {c.body && <Gherkin body={c.body} />}
          </>
        )}
      </div>
      {children}
    </Fold>
  );
}

// The line an item's body folds under (item.brief): what it is, how much
// there is behind it, and what in it needs a look.
function Brief({ brief }) {
  return (
    <summary className="doc-brief">
      <span className="doc-brief-text">
        <InlineProse text={brief.text} control />
      </span>
      {brief.counts != null && (
        <>
          {' '}
          <span className="doc-brief-counts">{brief.counts}</span>
        </>
      )}
      {brief.flag != null && (
        <>
          {' '}
          <span className="doc-to-check">{brief.flag}</span>
        </>
      )}
    </summary>
  );
}

// An item's declaration, or the code it cites. Drawn open, it is folded on a narrow screen.
function CodeFold({ item }) {
  const narrow = useNarrow();
  if (!item.codeHtml) return null;
  return (
    <Fold className="doc-code" open={Boolean(item.codeOpen) && !narrow}>
      <summary>{item.codeLabel ?? 'Declaration'}</summary>
      <pre className="wrap">
        <Code html={item.codeHtml} />
      </pre>
    </Fold>
  );
}

const Blocks = ({ blocks }) => blocks.map((b, i) => <Block key={i} block={b} />);
const Why = ({ item }) => (item.why ? <div className="doc-why-line"><Prose text={item.why} /></div> : null);

// What an item with a brief folds under it.
function BriefBody({ item }) {
  return (
    <>
      {item.body && <Prose text={item.body} />}
      <Fields fields={item.fields} />
      <Blocks blocks={item.blocks.filter((b) => !b.lead)} />
      <CodeFold item={item} />
    </>
  );
}

function Brieffed({ item, compact, copy }) {
  const open = item.level === 'high';
  const [filled, fill] = useFill(open);
  const flagged = flaggedLines(item);
  return (
    <>
      <Why item={item} />
      <Blocks blocks={item.blocks.filter((b) => b.lead)} />
      <Fold className="doc-body" data-body={open ? 'high' : 'normal'} data-fill-from={compact ? item.dom : undefined} data-filled={compact && filled ? '1' : undefined} open={open} onOpen={compact ? fill : undefined}>
        <Brief brief={item.brief} />
        <div className="doc-body-inner">{compact && !filled ? <Elsewhere item={item} /> : <BriefBody item={item} />}</div>
      </Fold>
      {flagged.length > 0 && (
        <ul className="doc-flags">
          {flagged.map((f, i) => (
            <CheckLine key={i} v={f.v} list={f.list} />
          ))}
        </ul>
      )}
    </>
  );
}

// An item's head: its title (a link to its own entry, when shown again), its
// tags, and, with a review, where it stands, its rating and its comments.
export function ItemHead({ item, view, copy = false, collapsible = false, tags = item.tags }) {
  const inPreview = usePlace() === 'preview';
  const title = <Refs text={item.title} control={copy} />;
  const named = item.code ? <code>{title}</code> : title;
  return (
    <div className="doc-head" data-target-head="flex">
      {view && <Acts view={view} how="flex" />}
      {view?.asks && !inPreview && <CardState state={view.state} />}
      {view?.rated && <LevelPill target={item.target} level={view.rating} />}
      <h4>{copy ? <a className="ref" href={`#${item.dom}`}>{named}</a> : named}</h4>
      <Tags tags={tags} />
      {item.levelMark && <LevelMark mark={item.levelMark} view={view} about={item.about} />}
      {item.where && <span className="doc-where"><Refs text={item.where} /></span>}
      {collapsible && (
        <button type="button" className="doc-show">
          show
        </button>
      )}
    </div>
  );
}

const SAID = { note: NoteBox, finding: FindingBox };

// Under an item, what the reviewer says of it: a note's box wherever the
// note is shown, the others on the item's own entry; then the outcome.
function ItemControls({ item, view, copy }) {
  const inPreview = usePlace() === 'preview';
  if (!view?.known || inPreview) return null;
  const kind = item.target.slice(0, item.target.indexOf(':'));
  const Box = kind === 'note' || !copy ? SAID[kind] ?? (item.accepts.includes('cases') ? ReqBox : null) : null;
  return (
    <>
      {Box && <Box view={view} answerable={item.accepts.includes('answer')} />}
      {kind !== 'on' && view.outcome && <OutcomeBlock view={view} />}
    </>
  );
}

// The element around an item, with its address and what is known of it.
export function ItemElement({ item, view, copy = false, inPreview = false, className = '', children }) {
  const { target } = item;
  // an item with no level is unrated: every view shows it (a finding, say)
  const level = view?.rated ? view.page : item.level;
  const Tag = target && /^(note|finding):/.test(target) ? 'aside' : 'article';
  return (
    <Tag
      className={`doc-item doc-${item.kindSlug}${copy ? ' doc-occurrence' : ''}${className}${item.edge ? ` doc-edge-${item.edge}` : ''}`}
      id={copy || inPreview ? undefined : item.dom}
      data-target={target}
      data-card={target ? undefined : `#${item.dom}`}
      data-accepts={target ? item.accepts.join(' ') : undefined}
      data-attention={target ? level ?? undefined : undefined}
      data-about={item.about}
      data-cases={item.cases ? String(casesCount(item.cases)) : undefined}
      data-rv-finished={copy ? undefined : finishedState(view)}
      data-rv-done={view?.done ? (view.asks && view.state !== 'skip' ? 'decided' : '') : undefined}
    >
      {children}
    </Tag>
  );
}

// The whole of an item, folds aside: what a preview shows when the item doesn't say.
export function ItemBody({ item }) {
  return (
    <>
      {item.brief && <Why item={item} />}
      <Blocks blocks={item.blocks.filter((b) => b.lead)} />
      {item.body && <Prose text={item.body} />}
      {!item.brief && <Why item={item} />}
      <Fields fields={item.fields} />
      <Blocks blocks={item.blocks.filter((b) => !b.lead)} />
    </>
  );
}

// Drawn again only when something about this item changed: what it is said
// of it comes as `view`, plain values compared one by one.
const ItemCard = memo(function ItemCard({ item, compact, copy, grouped, view }) {
  const { hasLevels, collapse } = useDocument();
  const inPreview = usePlace() === 'preview';
  const body = (
    <>
      {item.brief ? (
        <Brieffed item={item} compact={compact} copy={copy} />
      ) : (
        <>
          <Blocks blocks={item.blocks.filter((b) => b.lead)} />
          {!compact && item.body && <Prose text={item.body} />}
          <Why item={item} />
          {!compact && <Fields fields={item.fields} />}
          {!compact && <Blocks blocks={item.blocks.filter((b) => !b.lead)} />}
        </>
      )}
      {item.cases && (
        <Cases item={item} copy={copy} view={view}>
          {copy && !inPreview && view?.known && view.level === 'high' && item.accepts.includes('cases') && <ReqBox view={view} />}
        </Cases>
      )}
      {!item.brief && !compact && <CodeFold item={item} />}
    </>
  );
  // inside a copy, everything is a copy: no ids twice on the page
  return (
    <ItemElement item={item} view={view} copy={copy} className={grouped || (hasLevels && !collapse) ? ' doc-lv' : ''}>
      {/* outside the level groups an item folds away to its head in the views that hide its level, unless the document says not to */}
      <ItemHead item={item} view={view} copy={copy} collapsible={hasLevels && collapse && !grouped} />
      {copy && !inPreview ? <PlaceContext.Provider value="copy">{body}</PlaceContext.Provider> : body}
      <ItemControls item={item} view={view} copy={copy} />
    </ItemElement>
  );
}, (a, b) => a.item === b.item && a.compact === b.compact && a.copy === b.copy && a.grouped === b.grouped && sameView(a.view, b.view));

// What the review says of an item: null without a review. One with no address only says whether it is done.
export function useItemView(item) {
  const review = useContext(ReviewContext);
  if (!review) return null;
  return item.target ? viewOf(review, item.target) : { done: review.selection.get(`#${item.dom}`).done };
}

// An item of a list: `entry` is its element id, or { ref, compact } where it is shown again.
const Item = memo(function Item({ entry, grouped }) {
  const item = useDocument().items[entryDom(entry)];
  const place = usePlace();
  const view = useItemView(item);
  const copy = !isOwn(entry) || place !== 'page';
  return <ItemCard item={item} compact={Boolean(entry.compact)} copy={copy} grouped={grouped} view={view} />;
});

// An item with a line to check stays on show, whatever its level.
const hasFlags = (item) => flaggedLines(item).length > 0;

// The words for a group's count: block.noun, [one, many] or a plural.
const nounOf = (noun) => {
  if (Array.isArray(noun)) return (n) => (n === 1 ? noun[0] : noun[1]);
  const many = noun ?? 'items';
  return (n) => (n === 1 ? many.replace(/s$/, '') : many);
};

// Items in three groups by level (group: 'level'): the high ones, and any
// with a line to check, on show; the normal ones in a fold that is open
// unless the view is Must look (a quiet one, its summary hidden, when
// nothing else is beside them); the low ones in a closed fold, "N rated Skip".
function LevelGroups({ block, list }) {
  const { items } = useDocument();
  const rows = block.items.map((entry) => {
    const item = items[entryDom(entry)];
    return { entry, level: item.level ?? 'normal', flagged: hasFlags(item), shown: Boolean(entry.shown || item.shown) };
  });
  // one the document keeps on show (shown: the prose names it as central) is never folded as Skip
  const skipped = (r) => r.level === 'low' && !r.flagged && !r.shown;
  const entriesOf = (f) => rows.filter(f).map((r) => r.entry);
  const high = [...entriesOf((r) => r.level === 'high'), ...entriesOf((r) => r.level !== 'high' && r.flagged)];
  const low = entriesOf(skipped);
  const normal = entriesOf((r) => r.level !== 'high' && !r.flagged && !skipped(r));
  const word = nounOf(block.noun);
  return (
    <div className="doc-level-groups">
      {/* block.empty: what the group says when everything in it is rated Skip */}
      {!high.length && !normal.length && block.empty ? <p className="doc-empty">{block.empty}</p> : null}
      {high.length > 0 && list(high)}
      {/* the rest are on show: a fold of their own (its summary hidden) only so Must look can fold them */}
      {normal.length > 0 && (
        <Fold className="doc-level-fold doc-level-quiet" data-fold="normal" open>
          <summary>
            {normal.length}
            {high.length ? ' more' : ''} {word(normal.length)}
          </summary>
          {list(normal)}
        </Fold>
      )}
      {low.length > 0 && (
        <Fold className="doc-level-fold" data-fold="low">
          <summary>
            <Icon name="skip" />
            {`${low.length} ${word(low.length)} rated Skip`}
          </summary>
          {list(low)}
        </Fold>
      )}
    </div>
  );
}

function Items({ block }) {
  const { items: entries, fold } = block;
  const grouped = block.group === 'level';
  // a copy's key: what it shows again, and which showing of it in this list it is
  const keyOf = (e, i, es) => (isOwn(e) ? e : `copy ${e.ref} ${es.slice(0, i).filter((x) => x.ref === e.ref).length}`);
  const list = (es) => (
    <div className={block.ruled ? 'doc-items doc-ruled' : 'doc-items'}>
      {es.map((e, i) => (
        <Item key={keyOf(e, i, es)} entry={e} grouped={grouped} />
      ))}
    </div>
  );
  if (grouped) return <LevelGroups block={block} list={list} />;
  const open = fold ? entries.slice(0, fold.after) : entries;
  const folded = fold ? entries.slice(fold.after) : [];
  return (
    <>
      {list(open)}
      {folded.length > 0 && (
        <Fold className="doc-fold">
          <summary>{fold.label ?? `${folded.length} more`}</summary>
          {list(folded)}
        </Fold>
      )}
    </>
  );
}

// The hints above a diagram: tap to open it (narrow screens, by the style
// sheet), and scroll sideways when it is wider than its place.
function DiagramHints({ of }) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const measure = () => setWide(of.current.scrollWidth > of.current.clientWidth + 1);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [of]);
  return (
    <div className="rv-hints">
      <p className="rv-tap-hint">Tap the diagram to open it full-screen.</p>
      <p className="rv-scroll-hint" hidden={!wide}>
        Wider than the window: scroll sideways.
      </p>
    </div>
  );
}

// Drawn on the server, as markup. Shown again, its ids go: what they name (an arrow's head) is in the first.
const withoutIds = (markup) => markup.replace(/(<[^>]*?)\sid="[^"]*"/g, '$1');

function Diagram({ drawn }) {
  const svg = useRef(null);
  const own = usePlace() === 'page';
  const hydrated = useHydrated();
  const narrow = useNarrow();
  const markup = useMemo(() => {
    const of = (m) => html(own ? m : withoutIds(m));
    return { svg: of(drawn.svg), legend: drawn.legend ? of(drawn.legend) : null };
  }, [drawn, own]);
  const legend = markup.legend && <ul className="legend" aria-label="Legend" dangerouslySetInnerHTML={markup.legend} />;
  return (
    <figure className="doc-diagram">
      {drawn.key != null && legend ? (
        // folded on a narrow screen
        <Fold className="legend-key" open={drawn.keyOpen !== false && !narrow}>
          <summary>{drawn.key}</summary>
          {legend}
        </Fold>
      ) : (
        legend
      )}
      {own && hydrated && <DiagramHints of={svg} />}
      <div className="diagram" ref={svg} dangerouslySetInnerHTML={markup.svg} />
      {drawn.caption && (
        <figcaption>
          <Prose text={drawn.caption} />
        </figcaption>
      )}
    </figure>
  );
}

// A `fields` block's value: prose, a list of values, or a mapping (a list
// of name: value).
function FactValue({ value }) {
  if (Array.isArray(value))
    return (
      <ul>
        {value.map((v, i) => (
          <li key={i}>
            <FactValue value={v} />
          </li>
        ))}
      </ul>
    );
  if (value !== null && typeof value === 'object')
    return (
      <ul>
        {Object.entries(value).map(([k, v]) => (
          <li key={k}>
            <strong>{`${k}:`}</strong> <FactValue value={v} />
          </li>
        ))}
      </ul>
    );
  return <Prose text={value} />;
}

function FactsBlock({ block }) {
  const fields = (block.fields ?? []).filter((f) => f.value !== undefined);
  if (!fields.length) return null;
  if (block.cols) return <Cols fields={fields} />;
  return (
    <dl className="doc-facts">
      {fields.map((f, i) => [
        <dt key={`t${i}`}>{f.label}</dt>,
        <dd key={`d${i}`}>
          <FactValue value={f.value} />
        </dd>,
      ])}
    </dl>
  );
}

// A row of a `list` block: a tag, prose, a why under it, and lines of its own.
// A row with a `target` says where that item stands (open, decided...), once there is a review.
function ListRow({ row }) {
  const state = useStateOf(row.target);
  return (
    <li data-state-row={row.target} data-state={state}>
      {row.target != null && <span className="doc-state" data-state-of={row.target} data-state={state}>{state && <StateIcon state={state} />}</span>}
      {row.tag != null && (
        <>
          <Tag tag={{ text: row.tag, tone: row.tone, icon: row.icon }} />{' '}
        </>
      )}
      <InlineProse text={row.text} />
      {row.why && (
        <>
          {' '}
          <span className="doc-why">
            <InlineProse text={row.why} />
          </span>
        </>
      )}
      {(row.lines ?? []).length > 0 && (
        <ul className="doc-sublines">
          {row.lines.map((l, i) => (
            <ListRow key={i} row={l} />
          ))}
        </ul>
      )}
    </li>
  );
}

// A `list` block: rows under an optional title (and count); `callout`
// draws it as a tinted box, for what to look at first.
function ListBlock({ block }) {
  const rows = (
    <ul>
      {(block.rows ?? []).map((r, i) => (
        <ListRow key={i} row={r} />
      ))}
    </ul>
  );
  const count = block.count != null && <OpenCount count={block.count} targets={block.targets ?? []} />;
  if (block.callout)
    return (
      <section className="doc-callout" aria-label={block.title ?? undefined}>
        {block.title != null && (
          <p className="doc-callout-title">
            {block.title}
            {count && <> {count}</>}
          </p>
        )}
        {rows}
      </section>
    );
  return (
    <div className="doc-list">
      {block.title != null && (
        <h3>
          {block.title}
          {count && <> {count}</>}
        </h3>
      )}
      {rows}
    </div>
  );
}

// A `steps` block: numbered steps, each a title, prose and a line under it.
function StepsBlock({ block }) {
  return (
    <ol className="doc-steps">
      {(block.steps ?? []).map((st, i) => (
        <li key={i}>
          <h4><Refs text={st.title} /></h4>
          {st.text && <Prose text={st.text} />}
          {st.line && (
            <p className="doc-step-line">
              <InlineProse text={st.line} />
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

const Caption = ({ block }) =>
  block.caption ? (
    <p className="doc-caption">
      <InlineProse text={block.caption} />
    </p>
  ) : null;

// What can be done on a part of the walkthrough (a section, a block, the
// summary), in its heading or ahead of it.
function PartHead({ at, how }) {
  const review = useContext(ReviewContext);
  const view = review && at != null ? viewOf(review, `at:${at}`) : null;
  return view ? <PartActs view={view} how={how} /> : null;
}
const PartActs = memo(function PartActs({ view, how }) {
  return (
    <>
      <Acts view={view} how={how} />
      {view.rated && <LevelPill target={view.target} level={view.rating} />}
    </>
  );
}, (a, b) => sameView(a.view, b.view));

// Approve list, on a part that takes a verdict.
function Approve({ at, accepts }) {
  const review = useContext(ReviewContext);
  const inPreview = usePlace() === 'preview';
  if (!review || inPreview || at == null || !accepts.includes('verdict')) return null;
  const view = viewOf(review, `at:${at}`);
  return view.known ? <ApproveBox view={view} /> : null;
}

const address = (at, accepts) => (at != null ? { 'data-target': `at:${at}`, 'data-accepts': accepts.join(' ') } : {});
const COMMENT = ['comment'];

// A block with an id or an address of its own (block.own) is drawn inside an
// element that has them (inside a copy, without the id). `label` puts a small
// heading over it, and `folded` puts it in a closed fold with that summary.
export function Block({ block }) {
  const inPage = usePlace() === 'page';
  let inner = (
    <>
      <BlockBody block={block} />
      <Caption block={block} />
    </>
  );
  if (block.heading != null)
    inner = (
      <>
        <h4 className="doc-block-heading"><Refs text={block.heading} /></h4>
        {inner}
      </>
    );
  if (block.label != null)
    inner = (
      <div className="doc-labelled">
        <h5 className="doc-block-label"><Refs text={block.label} /></h5>
        {inner}
      </div>
    );
  if (block.folded != null)
    inner = (
      <Fold className="doc-marker">
        <summary><Refs text={block.folded} control /></summary>
        <div className="doc-marker-body">{inner}</div>
      </Fold>
    );
  if (!block.own) return inner;
  const { dom, at } = block.own;
  const accepts = block.accepts ?? COMMENT;
  return (
    <div className={`doc-block doc-block-${block.block}`} id={inPage ? dom : undefined} {...address(at, accepts)} data-target-head={at != null ? 'row' : undefined}>
      <PartHead at={at} how="row" />
      {inner}
      <Approve at={at} accepts={accepts} />
    </div>
  );
}

function BlockBody({ block }) {
  if (block.block === 'prose') return <Prose text={block.text} />;
  if (block.block === 'code')
    return (
      <pre className="doc-pre wrap">
        <Code html={block.html} />
      </pre>
    );
  if (block.block === 'diagram') return <Diagram drawn={block.drawn} />;
  if (block.block === 'items') return <Items block={block} />;
  if (block.block === 'fields') return <FactsBlock block={block} />;
  if (block.block === 'list') return <ListBlock block={block} />;
  if (block.block === 'steps') return <StepsBlock block={block} />;
  return null;
}

export function Section({ section: s }) {
  const inPage = usePlace() === 'page';
  const body = (
    <>
      {s.text && <Prose text={s.text} />}
      <Blocks blocks={s.blocks} />
    </>
  );
  // a section in a group with a heading of its own is a part under that heading
  const H = s.headed ? 'h3' : 'h2';
  return (
    <section className="doc-section" id={inPage ? s.dom : undefined} {...address(s.at, s.accepts)}>
      <H data-target-head={s.at != null ? '' : undefined}>
        <PartHead at={s.at} how="head" />
        {s.num != null && (
          <>
            <span className="num">{s.num}.</span>{' '}
          </>
        )}
        <Refs text={s.title} />
        {s.headed && s.count != null && (
          <>
            {' '}
            <small className="doc-count">{String(s.count)}</small>
          </>
        )}
      </H>
      {/* Approve list is here and again at the end, so the reviewer needn't scroll back up; the same box, from the same answer */}
      <Approve at={s.at} accepts={s.accepts} />
      {s.fold ? (
        <Fold className="doc-section-fold">
          <summary>{s.fold}</summary>
          {body}
        </Fold>
      ) : (
        body
      )}
      <Approve at={s.at} accepts={s.accepts} />
    </section>
  );
}

// `tools`: what the header keeps at its end (the reviewer settings), when there is something.
export const Header = memo(function Header({ tools = null }) {
  const doc = useDocument();
  const { summaryTarget: at } = doc;
  const hydrated = useHydrated();
  return (
    <header className="top" id="top">
      {doc.kicker && (
        <p className="kicker">
          {doc.kindIcon && <Icon name={doc.kindIcon} size={15} />}
          <Refs text={doc.kicker} />
        </p>
      )}
      <div className="doc-title-row">
        <h1>{doc.titleCode ? <code>{doc.title}</code> : <Refs text={doc.title} />}</h1>
        {hydrated && <ReturnOffer name={doc.titleCode ? doc.title.trim() : doc.pageTitle ?? doc.title} />}
        {doc.status && (
          <span className={`doc-status${doc.status.draft ? ' doc-status-draft' : ''}`}>
            <Icon name={doc.status.draft ? 'draft' : 'approved'} />
            {doc.status.text}
          </span>
        )}
        <LeftToDecide />
        <span className="doc-tools" data-head-tools="">{tools}</span>
      </div>
      {(doc.lines ?? []).map((l, i) => (
        <p key={i} className="doc-line">
          {l.label != null && <strong>{l.label}</strong>}
          {l.label != null && l.text ? ' ' : null}
          {l.text != null && <InlineProse text={l.text} />}
        </p>
      ))}
      {doc.summary && (
        <div className="summary" {...address(at, COMMENT)} data-target-head={at != null ? '' : undefined}>
          <PartHead at={at} how="head" />
          <div className="summary-text">
            <Prose text={doc.summary} />
          </div>
          {at != null && <span className="summary-tags" data-chg-slot="" />}
        </div>
      )}
      {doc.summaryLive && <SummaryLive />}
      <Blocks blocks={doc.topBlocks} />
      <p className="counts" data-progress-after="">
        {doc.counts ?? null}
        {doc.countsLink && (
          <>
            {doc.counts ? ' · ' : null}
            <a href={`#${doc.countsLink.dom}`}>{doc.countsLink.text}</a>
          </>
        )}
      </p>
    </header>
  );
});

export const Main = memo(function Main() {
  return (
    <main>
      {useDocument().sections.map((s) => (
        <Fragment key={s.dom}>
          {s.groupHead && <GroupHead head={s.groupHead} />}
          <Section section={s} />
        </Fragment>
      ))}
    </main>
  );
});
export const GroupHead = ({ head }) => (
  <h2 className="doc-group-head" id={usePlace() === 'page' ? head.dom : undefined}>
    {head.title}
  </h2>
);

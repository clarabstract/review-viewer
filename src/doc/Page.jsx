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
//
// What depends on the document alone (prose, fields, code, blocks) is memoized:
// a fold, a verdict or a view draws what it changes, not the text around it.

import { goesAhead } from '../select-review.mjs';
import { EyeOff } from 'lucide-react';
import { Fragment, memo, useContext, useMemo, useState } from 'react';
import { casesCount, entryDom, isOwn, sectionName } from '../document-data.mjs';
import { ReturnOffer } from '../client/ReturnOffer.jsx';
import { Acts } from '../ui/Acts.jsx';
import { CardState, LeftToDecide, OpenCount, StateIcon, SummaryLive, useStateOf } from '../ui/ItemState.jsx';
import { caseMark, sameView, viewOf } from '../ui/item-view.mjs';
import { LevelMark, LevelPill } from '../ui/LevelPill.jsx';
import { ApproveBox, FindingBox, NoteBox, ReqBox, finishedState } from '../ui/NoteControls.jsx';
import { useMark } from '../ui/Marks.jsx';
import { OutcomeBlock } from '../ui/OutcomeBlock.jsx';
import { Markdown } from '../ui/Markdown.jsx';
import { Code, Refs } from '../ui/Refs.jsx';
import { AroundContext, ChangesContext, ComparisonContext, DocumentContext, FiltersContext, FoldActionsContext, FoldsContext, LandedContext, PlaceContext, ReviewContext, ScopeContext, TargetContext, ViewContext, useDocument, usePlace } from './context.mjs';
import { CitedCode } from './CitedCode.jsx';
import { Diagram } from './Diagram.jsx';
import { Details, Fold, useFold } from './Fold.jsx';
import { foldId, hiddenInView, within } from './folds.mjs';
import { HideApproved, KeepPlace } from './HideApproved.jsx';
import { listed, useAcceptedHidden, useHidden, useLeaves } from './hidden.mjs';
import { Gherkin } from './Gherkin.jsx';
import { useHydrated, useNarrow } from './hooks.mjs';
import { usePreview } from './previews.mjs';
import { useLanding, useSpot } from './spots.mjs';
import { Icon } from './icons.jsx';
import { ItemLink } from './ItemLink.jsx';
import { InlineProse, Prose, paragraphsOf } from './Prose.jsx';

// A tag: a chip of text, coloured only when its tone means something; one
// with an `icon` (a kind: library, service, requirement...) is the icon and
// its word, no chip; one with a `dot` (a tone) leads with a dot of that colour.
// `group` marks one that says what the heading of its group in a list does:
// the item's own entry there leaves it out (Item).
// `title` says more on hover; `why` ({ title, text }) says what the tag means
// on hover, focus or a press, as a preview: the tag is then a button, except
// inside a preview.
export function Tag({ tag }) {
  const handlers = usePreview(tag.why ? { why: tag.why } : null, { tap: 'only' });
  const inPreview = usePlace() === 'preview';
  const says = Boolean(tag.why) && !inPreview;
  const Box = says ? 'button' : 'span';
  const button = says ? { type: 'button', 'data-why': '', 'aria-description': plainText(tag.why.text), ...handlers } : {};
  if (tag.icon)
    return (
      <Box {...button} className={`doc-kind${tag.tone ? ` doc-tag-${tag.tone}` : ''}`} title={tag.title ?? undefined}>
        <Icon name={tag.icon} />
        {tag.text ? <span><Refs text={tag.text} /></span> : <span className="doc-sr-only">{tag.title ?? tag.icon}</span>}
      </Box>
    );
  return (
    <Box {...button} className={`doc-tag${tag.tone ? ` doc-tag-${tag.tone}` : ''}${tag.dot ? ' doc-tag-dotted' : ''}`} title={tag.title ?? undefined}>
      {tag.dot && <span className={`doc-dot doc-dot-${tag.dot}`} aria-hidden="true" />}
      <Refs text={tag.text} />
    </Box>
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
export const Fields = memo(function Fields({ fields }) {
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
});

// The lines to check in an item's fields, each with its field's label.
export const flaggedLines = (item) =>
  (item.fields ?? []).flatMap((f) => (Array.isArray(f.value) ? f.value.filter((v) => markOf(v) === 'check').map((v) => ({ v, list: f.label })) : []));

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Whether a fold's body is drawn: from when it has first been open (until
// then an item shown again says where its own entry is, as it does without script).
function useFilled(open) {
  const [opened, setOpened] = useState(false);
  const hydrated = useHydrated();
  if (open && hydrated && !opened) setOpened(true);
  return opened || (open && hydrated);
}
const Elsewhere = ({ item }) => (
  <p>
    <ItemLink to={item.dom}><Refs text={item.title} control /></ItemLink>
  </p>
);

// The fold that holds an item's cases (item.cases): its summary says how
// many, and, when `unreviewed`, whether they are still to check; in it,
// `text` (prose) and the cases themselves (`body`, drawn by Gherkin.jsx).
// `changed`: the names of the cases that changed, when some did: the others fold away.
function Cases({ item, copy, view, changed, children }) {
  const c = item.cases;
  const fold = useFold('cases', { drawn: Boolean(c.open) && !copy });
  const filled = useFilled(fold.open) || !copy;
  const mark = c.unreviewed ? caseMark(view) : null;
  return (
    <Details fold={fold} className="doc-cases" data-cases-fold="">
      <summary>
        {c.summary != null ? <InlineProse text={c.summary} control /> : c.body?.error ? 'cases unavailable' : plural(casesCount(c), 'test case')}
        {mark && <span className="doc-case-state" data-case-state="">{mark}</span>}
      </summary>
      <div className="doc-cases-body">
        {filled ? (
          <>
            {c.text && <Prose text={c.text} />}
            {c.body && <Gherkin body={c.body} changed={changed} />}
          </>
        ) : (
          <Elsewhere item={item} />
        )}
      </div>
      {children}
    </Details>
  );
}

// The line an item's body folds under (item.brief): what it is, how much
// there is behind it, and what in it needs a look.
const Brief = memo(function Brief({ brief }) {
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
});

// A declaration with its doc comments drawn as the Markdown they are, each where it is written.
const CodeWithDocs = memo(function CodeWithDocs({ parts }) {
  return (
    <div className="doc-code-parts">
      {parts.map((p, i) => (p.doc ? (
        <div key={i} className="doc-comment" style={p.indent ? { '--i': p.indent } : undefined}>
          <Markdown tree={p.doc} />
        </div>
      ) : (
        <pre key={i} className="wrap">
          <Code lines={p.lines} />
        </pre>
      )))}
    </div>
  );
});

// An item's declaration, or the code it cites. Drawn open, it is folded on a narrow screen.
function CodeFold({ item }) {
  const narrow = useNarrow();
  if (!item.codeLines && !item.codeCites && !item.codeParts) return null;
  return (
    <Fold kind="code" className="doc-code" drawn={Boolean(item.codeOpen) && !narrow}>
      <summary>{item.codeLabel ?? 'Declaration'}</summary>
      {item.codeCites ? (
        <CitedCode cites={item.codeCites} />
      ) : item.codeParts ? (
        <CodeWithDocs parts={item.codeParts} />
      ) : (
        <pre className="wrap">
          <Code lines={item.codeLines} />
        </pre>
      )}
    </Fold>
  );
}

// `list`: tells one list of an item's blocks from another, for the names of their folds
const Blocks = ({ blocks, list = 'b' }) => blocks.map((b, i) => <Block key={i} block={b} at={`${list}${i}`} />);
const Why = ({ item }) => (item.why ? <div className="doc-why-line"><Prose text={item.why} /></div> : null);

// What an item with a brief folds under it.
const BriefBody = memo(function BriefBody({ item }) {
  return (
    <>
      {item.body && <Prose text={item.body} />}
      <Fields fields={item.fields} />
      <Blocks blocks={item.blocks.filter((b) => !b.lead)} />
      <CodeFold item={item} />
    </>
  );
});

function Brieffed({ item, level, compact }) {
  const fold = useFold('body', { high: level === 'high' });
  const filled = useFilled(fold.open) || !compact;
  const flagged = flaggedLines(item);
  return (
    <>
      <Why item={item} />
      <Blocks blocks={item.blocks.filter((b) => b.lead)} list="lead" />
      <Details fold={fold} className="doc-body">
        <Brief brief={item.brief} />
        <div className="doc-body-inner">{filled ? <BriefBody item={item} /> : <Elsewhere item={item} />}</div>
      </Details>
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
// `onShow`: set when the item is folded away to its head, which then opens it.
// `mark`: what changed, when it did.
export function ItemHead({ item, view, copy = false, onShow = null, collapsible = false, mark = null, tags = item.tags }) {
  const inPreview = usePlace() === 'preview';
  const title = <Refs text={item.title} control={copy} />;
  const named = item.code ? <code>{title}</code> : title;
  return (
    // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-static-element-interactions -- the mouse's way to open it; the keyboard's is the "show" button
    <div
      className={onShow ? 'doc-head doc-opens' : 'doc-head'}
      data-target-head="flex"
      onClick={onShow ? (e) => { if (!e.target.closest('a, input, select, textarea, button')) onShow(); } : undefined}
    >
      {view && <Acts view={view} how="flex" />}
      {view?.asks && !inPreview && <CardState state={view.state} />}
      {view?.rated && <LevelPill target={item.target} level={view.rating} outdated={view.ratedBefore} />}
      {/* it previews nothing: the card is already in view */}
      <h4>{copy ? <ItemLink to={item.dom} icon={!(tags ?? []).some((t) => t.icon)} preview={false}>{named}</ItemLink> : named}</h4>
      <Tags tags={tags} />
      {item.levelMark && <LevelMark mark={item.levelMark} view={view} about={item.about} />}
      {item.where && <span className="doc-where"><Refs text={item.where} /></span>}
      {onShow && (
        // where only the head is the mouse's way to open it (a finished finding in a group), the button shows on focus
        <button type="button" className={collapsible ? 'doc-show' : 'doc-show doc-show-key'} onClick={onShow}>
          show
        </button>
      )}
      {mark}
    </div>
  );
}

// An item shown in more than one place says where else: its own entry names
// the sections its copies are in, and a copy the section of the full card
// (its title links there too). An item inside a copy is part of that copy, and says nothing.
function AlsoIn({ item, copy }) {
  const { document, holders, copies } = useContext(DocumentContext);
  const place = usePlace();
  const where = copies.get(item.dom);
  if (place !== 'page' || !where?.length) return null;
  const section = (dom) => document.sections.find((s) => s.dom === dom);
  if (copy) {
    const own = section(holders.get(item.dom)?.section);
    if (!own) return null;
    return (
      <p className="doc-also-in">
        {'Full card in '}
        <ItemLink to={item.dom} preview={false} icon={false}>{sectionName(own)}</ItemLink>
      </p>
    );
  }
  return (
    <p className="doc-also-in">
      {'Also in '}
      {where.map((dom, i) => (
        <Fragment key={dom}>
          {i > 0 && ', '}
          <ItemLink to={dom} preview={false} icon={false}>{sectionName(section(dom))}</ItemLink>
        </Fragment>
      ))}
    </p>
  );
}

const SAID = { note: NoteBox, finding: FindingBox };

// Under an item, what the reviewer says of it: a note's box wherever the
// note is shown, the others on the item's own entry; then the outcome.
function ItemControls({ item, view, copy }) {
  const inPreview = usePlace() === 'preview';
  if (!view?.known || inPreview) return null;
  const kind = item.target.slice(0, item.target.indexOf(':'));
  // a note with nothing to decide has no box, unless an answer given before is there to read or take back
  const answerable = item.accepts.includes('answer') || Boolean(kind === 'note' && view.answer?.answer);
  if (kind === 'note' && !answerable && !item.accepts.includes('verdict')) return view.outcome ? <OutcomeBlock view={view} /> : null;
  const Box = kind === 'note' || !copy ? SAID[kind] ?? (item.accepts.includes('cases') ? ReqBox : null) : null;
  return (
    <>
      {Box && <Box view={view} answerable={answerable} />}
      {kind !== 'on' && view.outcome && <OutcomeBlock view={view} />}
    </>
  );
}

// The level an item has on the page: its rating's, else the document's. None means unrated.
const levelOf = (item, view) => (view?.rated ? view.page : item.level) ?? null;

// The element around an item, with its address and what is known of it.
export function ItemElement({ item, view, copy = false, inPreview = false, hidden = false, around, className = '', children }) {
  const { target } = item;
  const level = levelOf(item, view);
  const Tag = target && /^(note|finding):/.test(target) ? 'aside' : 'article';
  const landing = useLanding([copy ? null : `dom:${item.dom}`, target && `card:${target}`], { around });
  return (
    <Tag
      className={`doc-item doc-${item.kindSlug}${copy ? ' doc-occurrence' : ''}${className}${item.edge ? ` doc-edge-${item.edge}` : ''}`}
      id={copy || inPreview ? undefined : item.dom}
      hidden={hidden}
      {...landing}
      data-target={target}
      data-card={target ? undefined : `#${item.dom}`}
      data-accepts={target ? item.accepts.join(' ') : undefined}
      data-attention={target ? level ?? undefined : undefined}
      data-about={item.about}
      data-cases={item.cases ? String(casesCount(item.cases)) : undefined}
      data-rv-finished={copy ? undefined : finishedState(view)}
      data-rv-done={view?.done ? (view.asks && !goesAhead(view.state) ? 'decided' : '') : undefined}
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
      <Blocks blocks={item.blocks.filter((b) => b.lead)} list="lead" />
      {item.body && <Prose text={item.body} />}
      {!item.brief && <Why item={item} />}
      <Fields fields={item.fields} />
      <Blocks blocks={item.blocks.filter((b) => !b.lead)} />
    </>
  );
}

// Drawn again only when something about this item changed: what it is said
// of it comes as `view`, plain values compared one by one. `folded`: only its
// head shows ('view': the detail view hides its level; 'done': a finding
// someone finished, whose outcome and controls show too). `row`: what changed in it.
const ItemCard = memo(function ItemCard({ item, compact, copy, grouped, tags, view, scope, folded, hidden, isTarget, row }) {
  const { hasLevels, collapse } = useDocument();
  const inPreview = usePlace() === 'preview';
  const { setFold } = useContext(FoldActionsContext);
  const outside = useContext(AroundContext);
  const shown = foldId(scope, 'shown');
  const around = useMemo(() => [...outside, { id: shown, open: !folded }], [outside, shown, folded]);
  const mark = useMark(row);
  const changedCases = useMemo(() => (row?.change === 'changed' && row.cases?.length ? new Set(row.cases.map((c) => c.label)) : null), [row]);
  const level = levelOf(item, view);
  const body = (
    <>
      {item.brief ? (
        <Brieffed item={item} level={level} compact={compact} />
      ) : (
        <>
          <Blocks blocks={item.blocks.filter((b) => b.lead)} list="lead" />
          {!compact && item.body && <Prose text={item.body} />}
          <Why item={item} />
          {!compact && <Fields fields={item.fields} />}
          {!compact && <Blocks blocks={item.blocks.filter((b) => !b.lead)} />}
        </>
      )}
      {item.cases && (
        <Cases item={item} copy={copy} view={view} changed={changedCases}>
          {copy && !inPreview && view?.known && view.level === 'high' && item.accepts.includes('cases') && <ReqBox view={view} />}
        </Cases>
      )}
      {!item.brief && !compact && <CodeFold item={item} />}
    </>
  );
  const className = [grouped || (hasLevels && !collapse) ? ' doc-lv' : '', folded ? ` doc-folded-${folded}` : '', isTarget ? ' doc-target' : '', mark.className].join('');
  // inside a copy, everything is a copy: no ids twice on the page
  return (
    <AroundContext.Provider value={around}>
      <ScopeContext.Provider value={scope}>
        <ItemElement item={item} view={view} copy={copy} hidden={hidden} around={around} className={className}>
          {/* outside the level groups an item folds away to its head in the views that hide its level, unless the document says not to */}
          <ItemHead item={item} view={view} copy={copy} collapsible={hasLevels && collapse && !grouped} onShow={folded ? () => setFold(shown, true) : null} mark={mark.tag} tags={tags} />
          {mark.box}
          <AlsoIn item={item} copy={copy} />
          {copy && !inPreview ? <PlaceContext.Provider value="copy">{body}</PlaceContext.Provider> : body}
          <ItemControls item={item} view={view} copy={copy} />
        </ItemElement>
      </ScopeContext.Provider>
    </AroundContext.Provider>
  );
}, (a, b) => Object.keys(a).every((k) => (k === 'view' ? sameView(a.view, b.view) : a[k] === b[k])));

// What the review says of an item: null without a review. One with no address only says whether it is done.
export function useItemView(item) {
  const review = useContext(ReviewContext);
  if (!review) return null;
  return item.target ? viewOf(review, item.target) : { done: review.selection.get(`#${item.dom}`).done };
}

// An item of a list: `entry` is its element id, or { ref, compact } where it
// is shown again, for the `nth` time in the list. What the page shows of it
// is worked out here: folded by the detail view or because it is finished,
// left out by Hide approved, Hide finished items or Changed only. What the address names
// shows all the same, and so does what that is in.
const Item = memo(function Item({ entry, grouped, headed = false, nth = 0 }) {
  const { document } = useContext(DocumentContext);
  const { hasLevels, collapse } = document;
  const item = document.items[entryDom(entry)];
  const place = usePlace();
  const view = useItemView(item);
  const detail = useContext(ViewContext);
  const folds = useContext(FoldsContext);
  const leaves = useLeaves();
  const isHidden = useHidden();
  const target = useContext(TargetContext);
  const comparison = useContext(ComparisonContext);
  const outside = useContext(ScopeContext);
  const own = isOwn(entry) && place === 'page';
  const scope = own ? item.dom : within(outside, `${item.dom}${nth ? ` ${nth + 1}` : ''}`);
  const landed = useContext(LandedContext) === scope && place !== 'preview'; // a jump went to it, here
  const isTarget = own && target === item.dom;
  const row = own ? comparison?.rows.get(item.dom) ?? null : null;
  const inPage = place !== 'preview';
  const left = inPage && ((!landed && (own ? isHidden(item.dom) : leaves(item.target) && Boolean(view?.done))) || (Boolean(comparison?.only) && !row));
  const tags = useMemo(() => (own && headed ? (item.tags ?? []).filter((t) => !t.group) : item.tags), [own, headed, item]);
  let folded = null;
  if (!isTarget && !folds[foldId(scope, 'shown')]?.open) {
    if (own && finishedState(view)) folded = 'done';
    if (item.target && hasLevels && collapse && !grouped && hiddenInView(detail, levelOf(item, view))) folded = 'view';
  }
  return <ItemCard item={item} compact={Boolean(entry.compact)} copy={!own} grouped={grouped} tags={tags} view={view} scope={scope} folded={folded} hidden={left} isTarget={isTarget || landed} row={row} />;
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
// A finding nobody has rated yet waits like one rated Look, so it is on show
// after those. A fold whose items are all left out (hidden.mjs) goes too.
function LevelGroups({ block, list }) {
  const { items } = useDocument();
  const review = useContext(ReviewContext);
  const ratings = review?.ratings;
  const isHidden = useHidden();
  const quiet = useContext(ViewContext) !== 'high'; // the fold of the normal ones is always open, so it doesn't show as one
  const rows = block.items.map((entry) => {
    const item = items[entryDom(entry)];
    const finding = Boolean(item.target?.startsWith('finding:'));
    const rated = ratings?.[item.target];
    const unrated = finding && !rated && (item.level == null || Boolean(review));
    const level = rated?.page ?? item.level ?? 'normal';
    // a finding rated Skip that waits all the same isn't folded away
    const waits = finding && level === 'low' && review?.selection?.get(item.target).state === 'open';
    return { entry, unrated, level: waits ? 'normal' : level, flagged: hasFlags(item), shown: Boolean(entry.shown || item.shown) };
  });
  // one the document keeps on show (shown: the prose names it as central) is never folded as Skip
  const skipped = (r) => r.level === 'low' && !r.flagged && !r.shown;
  const entriesOf = (f) => rows.filter(f).map((r) => r.entry);
  const high = [...entriesOf((r) => r.level === 'high'), ...entriesOf((r) => r.level !== 'high' && (r.flagged || r.unrated))];
  const low = entriesOf(skipped);
  const normal = entriesOf((r) => r.level !== 'high' && !r.flagged && !r.unrated && !skipped(r));
  const word = nounOf(block.noun);
  const goes = (entries) => entries.length > 0 && entries.every((e) => isOwn(e) && isHidden(e));
  // of the findings rated Skip, how many go ahead without the reviewer: not those they decided, nor finished ones
  const ahead = low.filter((e) => items[entryDom(e)].target?.startsWith('finding:') && review?.selection.get(items[entryDom(e)].target).state === 'skip').length;
  const lowSays = ahead === 0 ? '' : ahead === low.length ? ` ${ahead === 1 ? 'goes' : 'go'} ahead without you` : `, ${ahead} of them going ahead without you`;
  return (
    <div className="doc-level-groups">
      {/* block.empty: what the group says when everything in it is rated Skip */}
      {!high.length && !normal.length && block.empty ? <p className="doc-empty">{block.empty}</p> : null}
      {high.length > 0 && list(high)}
      {/* the rest are on show: a fold of their own (its summary hidden) only so Must look can fold them */}
      {normal.length > 0 && (
        <Fold kind="normal" className={`doc-level-fold${quiet ? ' doc-level-quiet' : ''}`} data-fold="normal" hidden={goes(normal)}>
          <summary>
            {normal.length}
            {high.length ? ' more' : ''} {word(normal.length)}
          </summary>
          {list(normal)}
        </Fold>
      )}
      {low.length > 0 && (
        <Fold kind="low" className="doc-level-fold" data-fold="low" hidden={goes(low)}>
          <summary>
            <Icon name="skip" />
            {`${low.length} ${word(low.length)} rated Skip${lowSays}`}
          </summary>
          {list(low)}
        </Fold>
      )}
    </div>
  );
}

const PREVIEWED = 6; // how many items of a list a preview shows
function Items({ block }) {
  const { fold } = block;
  const inPreview = usePlace() === 'preview';
  const entries = inPreview ? block.items.slice(0, PREVIEWED) : block.items;
  const grouped = block.group === 'level';
  // a copy's key: what it shows again, and which showing of it in this list it is
  const nth = (e) => (isOwn(e) ? 0 : entries.slice(0, entries.indexOf(e)).filter((x) => x.ref === e.ref).length);
  const list = (es) => (
    <div className={block.ruled ? 'doc-items doc-ruled' : 'doc-items'}>
      {es.map((e) => (
        <Item key={isOwn(e) ? e : `copy ${e.ref} ${nth(e)}`} entry={e} nth={nth(e)} grouped={grouped} headed={block.title != null} />
      ))}
    </div>
  );
  if (grouped && !inPreview) return <LevelGroups block={block} list={list} />;
  if (entries.length < block.items.length) {
    return (
      <>
        {list(entries)}
        <p className="doc-empty">{`and ${block.items.length - entries.length} more`}</p>
      </>
    );
  }
  const open = fold ? entries.slice(0, fold.after) : entries;
  const folded = fold ? entries.slice(fold.after) : [];
  return (
    <>
      {list(open)}
      {folded.length > 0 && (
        <Fold kind="more" className="doc-fold">
          <summary>{fold.label ?? `${folded.length} more`}</summary>
          {list(folded)}
        </Fold>
      )}
    </>
  );
}

// An `items` block with a `title`: one group of a section's items, under a
// heading and what `text` says of them. It goes when all of them are left out.
function ItemGroup({ block }) {
  const inPage = usePlace() === 'page';
  const isHidden = useHidden();
  const comparison = useContext(ComparisonContext);
  const gone = inPage && block.items.every((e) => isOwn(e) && (isHidden(e) || (Boolean(comparison?.only) && !comparison.rows.has(e))));
  return (
    <div className="doc-item-group" hidden={gone}>
      <h3 className="doc-item-group-title"><Refs text={block.title} /></h3>
      {block.text && <Prose text={block.text} />}
      <Items block={block} />
    </div>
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
      <InlineProse text={row.text} afterIcon={Boolean(row.tag != null && row.icon)} />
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
      {view.rated && <LevelPill target={view.target} level={view.rating} outdated={view.ratedBefore} />}
    </>
  );
}, (a, b) => sameView(a.view, b.view));

// The list approval box, on a part that takes a verdict.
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
// `at`: its place among the blocks around it, which names the folds of one without an id.
export const Block = memo(function Block({ block, at: place = 'b' }) {
  const inPage = usePlace() === 'page';
  const outside = useContext(ScopeContext);
  const scope = inPage && block.own ? block.own.dom : within(outside, block.own?.dom ?? place);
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
      <Fold kind="marker" className="doc-marker">
        <summary><Refs text={block.folded} control /></summary>
        <div className="doc-marker-body">{inner}</div>
      </Fold>
    );
  return <ScopeContext.Provider value={scope}>{block.own ? <OwnBlock block={block}>{inner}</OwnBlock> : inner}</ScopeContext.Provider>;
});

function OwnBlock({ block, children }) {
  const inPage = usePlace() === 'page';
  const { dom, at } = block.own;
  const accepts = block.accepts ?? COMMENT;
  const row = useContext(ComparisonContext)?.rows.get(dom);
  const mark = useMark(inPage && row ? row : null, 'block');
  const landing = useLanding([`dom:${dom}`, at != null && `card:at:${at}`]);
  return (
    <div className={`doc-block doc-block-${block.block}${mark.className}`} id={inPage ? dom : undefined} {...landing} {...address(at, accepts)} data-target-head={at != null ? 'row' : undefined}>
      {/* a block has no head of its own: the tag leads it */}
      {mark.tag}
      {mark.box}
      <PartHead at={at} how="row" />
      {children}
      <Approve at={at} accepts={accepts} />
    </div>
  );
}

function BlockBody({ block }) {
  if (block.block === 'prose') return <Prose text={block.text} />;
  if (block.block === 'code')
    return (
      <pre className="doc-pre wrap">
        <Code lines={block.lines} />
      </pre>
    );
  if (block.block === 'diagram') return <Diagram drawn={block.drawn} />;
  if (block.block === 'items') return block.title == null ? <Items block={block} /> : <ItemGroup block={block} />;
  if (block.block === 'fields') return <FactsBlock block={block} />;
  if (block.block === 'list') return <ListBlock block={block} />;
  if (block.block === 'steps') return <StepsBlock block={block} />;
  return null;
}

// Where Must look and Normal leave out choices the reviewer accepted: how
// many, and a button that shows them (the All view).
function AcceptedHidden({ section }) {
  const { document, holders } = useContext(DocumentContext);
  const { chooseView } = useContext(FiltersContext);
  const inSection = useMemo(() => Object.keys(document.items).filter((dom) => holders.get(dom)?.section === section), [document, holders, section]);
  const n = useAcceptedHidden(inSection).length;
  // where focus goes when what was pressed has just gone (KeepPlace)
  const spot = useSpot([`hide:${section}`]);
  if (!n) return null;
  return (
    <p className="doc-accepted-hidden" role="status">
      <EyeOff aria-hidden="true" focusable="false" />
      {`${n} accepted choice${n === 1 ? '' : 's'} hidden: they show under All. `}
      <button type="button" className="rv-btn rv-small" ref={spot} onClick={() => chooseView('all')}>Show all</button>
    </p>
  );
}

export function Section({ section: s }) {
  const place = usePlace();
  const inPage = place === 'page';
  const comparison = useContext(ComparisonContext);
  const has = inPage && Boolean(comparison?.has.has(s.dom));
  const mark = useMark((inPage && comparison?.rows.get(s.dom)) || null);
  const landing = useLanding([`dom:${s.dom}`, s.at != null && `card:at:${s.at}`], { at: s.dom });
  const body = (
    <>
      {s.text && <Prose text={s.text} />}
      {inPage && <AcceptedHidden section={s.dom} />}
      <Blocks blocks={s.blocks} />
    </>
  );
  // a list of findings can leave out those with nothing open, and is one line when that is all of it
  const { document, holders } = useContext(DocumentContext);
  const review = useContext(ReviewContext);
  const isHidden = useHidden();
  const target = useContext(TargetContext);
  const { items, other } = useMemo(() => listed(s.blocks), [s]);
  const findings = items.filter((dom) => document.items[dom].target?.startsWith('finding:'));
  const list = inPage && Boolean(review) && findings.length > 0;
  const hidden = list ? findings.filter(isHidden).length : 0;
  const inside = target !== s.dom && holders.get(target)?.section === s.dom; // the address names something in it
  const short = hidden > 0 && !other && !inside && items.every(isHidden);
  // a section in a group with a heading of its own is a part under that heading
  const H = s.headed ? 'h3' : 'h2';
  return (
    <ScopeContext.Provider value={s.dom}>
    <section className={`doc-section${mark.className}${has ? ' chg-has' : ''}${short ? ' doc-section-short' : ''}`} id={inPage ? s.dom : undefined} hidden={inPage && Boolean(comparison?.only) && !has} {...landing} {...address(s.at, s.accepts)}>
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
        {mark.tag}
      </H>
      {mark.box}
      {/* The list approval box is here and again at the end, so the reviewer needn't scroll back up; the same box, from the same answer */}
      {list ? (
        <div className="doc-list-bar">
          {!short && <Approve at={s.at} accepts={s.accepts} />}
          <HideApproved hidden={hidden} all={short} approved={s.at != null && review.index.answer(`at:${s.at}`)?.verdict === 'accept'} />
        </div>
      ) : <Approve at={s.at} accepts={s.accepts} />}
      {s.fold ? (
        <Fold kind="section" className="doc-section-fold">
          <summary>{s.fold}</summary>
          {body}
        </Fold>
      ) : (
        body
      )}
      {!short && <Approve at={s.at} accepts={s.accepts} />}
    </section>
    </ScopeContext.Provider>
  );
}

// `tools`: what the header keeps at its end (the reviewer settings), when there is something.
export const Header = memo(function Header({ tools = null }) {
  const doc = useDocument();
  const { summaryTarget: at } = doc;
  const hydrated = useHydrated();
  const { nav } = useContext(DocumentContext);
  const changes = useContext(ChangesContext);
  const comparison = useContext(ComparisonContext);
  const mark = useMark(comparison?.rows.get('top') ?? null, 'block'); // the summary's: it has no id of its own
  const here = useMemo(() => comparison && { ...comparison, only: false }, [comparison]); // Changed only is about the sections
  const landing = useLanding([at != null && `card:at:${at}`], { at: 'top' });
  return (
    <header className={`top${mark.className}`} id="top">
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
      {doc.purpose && <div className="doc-purpose"><Prose text={doc.purpose} /></div>}
      {(doc.lines ?? []).map((l, i) => (
        <p key={i} className="doc-line">
          {l.label != null && <strong>{l.label}</strong>}
          {l.label != null && l.text ? ' ' : null}
          {l.text != null && <InlineProse text={l.text} />}
        </p>
      ))}
      {doc.summary && (
        <div className="summary" {...landing} {...address(at, COMMENT)} data-target-head={at != null ? '' : undefined}>
          <PartHead at={at} how="head" />
          <div className="summary-text">
            <Prose text={doc.summary} />
          </div>
          {at != null && <span className="summary-tags">{mark.tag}</span>}
        </div>
      )}
      {mark.box}
      {doc.summaryLive && <SummaryLive />}
      <ScopeContext.Provider value="top">
        <ComparisonContext.Provider value={here}>
          <Blocks blocks={doc.topBlocks} />
        </ComparisonContext.Provider>
      </ScopeContext.Provider>
      <p className="counts" data-progress-after="">
        {doc.counts ?? null}
        {doc.countsLink && (
          <>
            {doc.counts ? ' · ' : null}
            <ItemLink to={doc.countsLink.dom}>{doc.countsLink.text}</ItemLink>
          </>
        )}
      </p>
      {/* a page without contents has the "what changed" control here */}
      {!nav && changes?.control}
    </header>
  );
});

export const Main = memo(function Main() {
  const changes = useContext(ChangesContext);
  return (
    <main>
      <KeepPlace />
      {changes?.strip}
      {useDocument().sections.map((s) => (
        <Fragment key={s.dom}>
          {s.groupHead && <GroupHead head={s.groupHead} />}
          <Section section={s} />
        </Fragment>
      ))}
    </main>
  );
});
export function GroupHead({ head }) {
  const landing = useLanding([`dom:${head.dom}`], { at: head.dom });
  return (
    <h2 className="doc-group-head" id={usePlace() === 'page' ? head.dom : undefined} {...landing}>
      {head.title}
    </h2>
  );
}

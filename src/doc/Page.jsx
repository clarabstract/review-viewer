// A ReviewDoc page's body, drawn with React on the server (review-doc.mjs
// renders it to HTML). The markers the client scripts look for are part of
// it: data-target, data-accepts, data-attention and data-target-head on
// everything that can be answered, data-progress-after in the header.
//
// `view` is what review-doc.mjs worked out from the document: entries (each
// item with its element id), links for {references}, each item's and code
// block's highlighted code, each diagram drawn, and the sidebar's `nav`.

import { Fragment } from 'react';
import { InlineProse, Prose, paragraphsOf } from './Prose.jsx';
import { Sidebar } from './Sidebar.jsx';
import { Gherkin, countCases } from './Gherkin.jsx';
import { Icon } from './icons.jsx';

// how many cases an item has: cases.count, else those in its body
export const casesCount = (c) => c.count ?? (c.body && !c.body.error ? countCases(c.body.items) : 0);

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
        {tag.text ? <span>{tag.text}</span> : <span className="doc-sr-only">{tag.title ?? tag.icon}</span>}
      </span>
    );
  return (
    <span className={`doc-tag${tag.tone ? ` doc-tag-${tag.tone}` : ''}${tag.dot ? ' doc-tag-dotted' : ''}`} title={tag.title ?? undefined}>
      {tag.dot && <span className={`doc-dot doc-dot-${tag.dot}`} aria-hidden="true" />}
      {tag.text}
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
  return /^https?:\/\//i.test(v.href) ? <a href={v.href}>{v.text ?? v.href}</a> : <code>{v.text ?? v.href}</code>;
}

// A marked line in a field's list: { text, mark: 'check' | 'routine', why?, label? }.
const markOf = (v) => (v !== null && typeof v === 'object' && !isLink(v) ? v.mark ?? null : null);

// A line to check: said in words and weight, its why under it; `list` names
// the field it is from (the flagged lines beneath a closed item).
function CheckLine({ v, links, list }) {
  return (
    <li className="doc-line-check">
      <span className="doc-level-mark">{v.label ?? 'Check'}</span>{' '}
      {list != null && (
        <>
          <span className="doc-line-list">{list}:</span>{' '}
        </>
      )}
      <span className="doc-line-text">
        <InlineProse text={v.text} links={links} />
      </span>
      {v.why && (
        <>
          {' '}
          <span className="doc-line-why">
            <InlineProse text={v.why} links={links} />
          </span>
        </>
      )}
    </li>
  );
}

function FieldLine({ v, links }) {
  const mark = markOf(v);
  if (mark === 'check') return <CheckLine v={v} links={links} />;
  // a routine line stays where it is, dimmed, and says so to a screen reader and in its title
  if (mark === 'routine') {
    const label = v.label ?? 'Routine';
    return (
      <li className="doc-line-routine" title={v.why ? `${label}: ${plainText(v.why)}` : label}>
        <span className="doc-sr-only">{label}: </span>
        <InlineProse text={v.text} links={links} />
      </li>
    );
  }
  return <li>{isLink(v) ? <LinkValue v={v} /> : <InlineProse text={v !== null && typeof v === 'object' ? v.text : v} links={links} />}</li>;
}

function FieldValue({ f, links }) {
  if (Array.isArray(f.value))
    return !f.value.length && f.empty != null ? (
      <span className="doc-empty">{f.empty}</span>
    ) : (
      <ul>
        {f.value.map((v, j) => (
          <FieldLine key={j} v={v} links={links} />
        ))}
      </ul>
    );
  return isLink(f.value) ? <LinkValue v={f.value} /> : <InlineProse text={f.value} links={links} />;
}

// Fields side by side, each under its label.
function Cols({ fields, links }) {
  return (
    <div className="doc-cols">
      {fields.map((f, i) => (
        <div key={i} className="doc-col">
          <h5>{f.label}</h5>
          <FieldValue f={f} links={links} />
        </div>
      ))}
    </div>
  );
}

// Fields as labels and values; a run of fields with `col` is drawn side by side instead.
function Fields({ fields, links }) {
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
            <h5>{f.label}</h5>
            <FieldValue f={f} links={links} />
          </div>
        ))}
      </div>
    ) : r.col === 'col' ? (
      <Cols key={k} fields={r.fields} links={links} />
    ) : (
      <dl key={k} className="doc-fields">
        {r.fields.map((f, i) => [
          <dt key={`t${i}`}>{f.label}</dt>,
          <dd key={`d${i}`}>
            <FieldValue f={f} links={links} />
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

// The fold that holds an item's cases (item.cases): its summary says how
// many, and, when `unreviewed`, a marker the review UI keeps up to date
// (data-case-state); in it, `text` (prose) and the cases themselves
// (`body`, drawn by Gherkin.jsx). A copy's fold links to the item's own
// entry instead, and is filled from it when opened (data-fill-from).
function Cases({ entry, view }) {
  const { item, dom, copy } = entry;
  const c = item.cases;
  return (
    <details className="doc-cases" data-fill-from={copy ? dom : undefined} data-cases-fold="" open={Boolean(c.open) && !copy}>
      <summary>
        {c.summary != null ? <InlineProse text={c.summary} links={view.links} /> : c.body?.error ? 'cases unavailable' : plural(casesCount(c), 'test case')}
        {c.unreviewed && (
          <span className="doc-case-state" data-case-state="">
            {' · unchecked'}
          </span>
        )}
      </summary>
      <div className="doc-cases-body">
        {copy ? (
          <p>
            <a href={`#${dom}`}>{item.title}</a>
          </p>
        ) : (
          <>
            {c.text && <Prose text={c.text} links={view.links} />}
            {c.body && <Gherkin body={c.body} />}
          </>
        )}
      </div>
    </details>
  );
}

// The line an item's body folds under (item.brief): what it is, how much
// there is behind it, and what in it needs a look.
function Brief({ brief, links }) {
  return (
    <summary className="doc-brief">
      <span className="doc-brief-text">
        <InlineProse text={brief.text} links={links} />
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

// What a preview of the item shows under its head (item.peek), kept in a
// template the preview takes it from: `tags` join the head, then `text`
// (prose, in bold), `body` (prose), `fields` and `lines` (prose, a paragraph each).
function PeekBody({ peek, links }) {
  return (
    <template data-peek-body="">
      {(peek.tags ?? []).length > 0 && (
        <span className="doc-peek-tags">
          <Tags tags={peek.tags} />
        </span>
      )}
      {peek.text != null && (
        <p className="doc-peek-text">
          <InlineProse text={peek.text} links={links} />
        </p>
      )}
      {peek.body != null && <Prose text={peek.body} links={links} />}
      <Fields fields={peek.fields} links={links} />
      {(peek.lines ?? []).map((l, i) => (
        <p key={i} className="doc-peek-line">
          <InlineProse text={l} links={links} />
        </p>
      ))}
    </template>
  );
}

function Item({ entry, view, inCopy = false }) {
  const { item, target, accepts, code } = entry;
  // inside a copy, everything is a copy: no ids twice on the page
  const copy = entry.copy || inCopy;
  const dom = entry.dom;
  const compact = copy && entry.compact;
  const Tag = target && (target.startsWith('note:') || target.startsWith('finding:')) ? 'aside' : 'article';
  // an item with no level is unrated: every view shows it (a finding, say)
  const level = item.level ?? undefined;
  const title = item.code ? <code>{item.title}</code> : item.title;
  const children = entry.blocks ?? [];
  const lead = children.filter((b) => b.lead);
  const rest = children.filter((b) => !b.lead);
  const why = item.why ? (
    <div className="doc-why-line">
      <Prose text={item.why} links={view.links} />
    </div>
  ) : null;
  const blocks = (list) => list.map((b, i) => <Block key={i} block={b} view={view} inCopy={copy} />);
  const codeFold = code && (
    <details className="doc-code" open={Boolean(item.codeOpen)}>
      <summary>{item.codeLabel ?? 'Declaration'}</summary>
      <pre className="wrap">
        <code dangerouslySetInnerHTML={html(code)} />
      </pre>
    </details>
  );
  const flagged = item.brief ? flaggedLines(item) : [];
  // outside the level groups an item folds away to its head in the views that hide its level, unless the document says not to
  const collapsible = view.hasLevels && view.collapse && !entry.grouped;
  return (
    <Tag
      className={`doc-item doc-${entry.kindSlug}${copy ? ' doc-occurrence' : ''}${entry.grouped || (view.hasLevels && !view.collapse) ? ' doc-lv' : ''}${item.edge ? ` doc-edge-${item.edge}` : ''}`}
      id={copy ? undefined : dom}
      data-target={target ?? undefined}
      data-card={target ? undefined : `#${dom}`}
      data-accepts={target ? accepts.join(' ') : undefined}
      data-attention={target ? level : undefined}
      data-about={item.about != null ? `on:${item.about}` : undefined}
      data-cases={item.cases ? String(casesCount(item.cases)) : undefined}
    >
      <div className="doc-head" data-target-head="flex">
        <h4>{copy ? <a className="ref" href={`#${dom}`}>{title}</a> : title}</h4>
        <Tags tags={item.tags} />
        {item.levelMark && (
          <span className="doc-level-mark" data-level-mark="">
            {item.levelMark}
          </span>
        )}
        {item.where && <span className="doc-where">{item.where}</span>}
        {collapsible && (
          <button type="button" className="doc-show">
            show
          </button>
        )}
      </div>
      {item.peek && !copy && <PeekBody peek={item.peek} links={view.links} />}
      {item.brief ? (
        <>
          {why}
          {blocks(lead)}
          <details className="doc-body" data-body={item.level === 'high' ? 'high' : 'normal'} data-fill-from={compact ? dom : undefined} open={item.level === 'high'}>
            <Brief brief={item.brief} links={view.links} />
            <div className="doc-body-inner">
              {compact ? (
                <p>
                  <a href={`#${dom}`}>{item.title}</a>
                </p>
              ) : (
                <>
                  {item.body && <Prose text={item.body} links={view.links} />}
                  <Fields fields={item.fields} links={view.links} />
                  {blocks(rest)}
                  {codeFold}
                </>
              )}
            </div>
          </details>
          {flagged.length > 0 && (
            <ul className="doc-flags">
              {flagged.map((f, i) => (
                <CheckLine key={i} v={f.v} list={f.list} links={view.links} />
              ))}
            </ul>
          )}
          {item.cases && <Cases entry={{ ...entry, copy }} view={view} />}
        </>
      ) : (
        <>
          {blocks(lead)}
          {!compact && item.body && <Prose text={item.body} links={view.links} />}
          {why}
          {!compact && <Fields fields={item.fields} links={view.links} />}
          {!compact && blocks(rest)}
          {item.cases && <Cases entry={{ ...entry, copy }} view={view} />}
          {!compact && codeFold}
        </>
      )}
    </Tag>
  );
}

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
function LevelGroups({ entries, block, list }) {
  const level = (e) => e.item.level ?? 'normal';
  // an entry the document keeps on show (entry.shown: the prose names it as central) is never folded as Skip
  const skipped = (e) => level(e) === 'low' && !hasFlags(e.item) && !e.shown && !e.item.shown;
  const high = [...entries.filter((e) => level(e) === 'high'), ...entries.filter((e) => level(e) !== 'high' && hasFlags(e.item))];
  const low = entries.filter(skipped);
  const normal = entries.filter((e) => level(e) !== 'high' && !hasFlags(e.item) && !skipped(e));
  const word = nounOf(block.noun);
  return (
    <div className="doc-level-groups">
      {/* block.empty: what the group says when everything in it is rated Skip */}
      {!high.length && !normal.length && block.empty ? <p className="doc-empty">{block.empty}</p> : null}
      {high.length > 0 && list(high)}
      {/* the rest are on show: a fold of their own (its summary hidden) only so Must look can fold them */}
      {normal.length > 0 && (
        <details className="doc-level-fold doc-level-quiet" data-fold="normal" open>
          <summary>
            {normal.length}
            {high.length ? ' more' : ''} {word(normal.length)}
          </summary>
          {list(normal)}
        </details>
      )}
      {low.length > 0 && (
        <details className="doc-level-fold" data-fold="low">
          <summary>
            <Icon name="skip" />
            {`${low.length} ${word(low.length)} rated Skip`}
          </summary>
          {list(low)}
        </details>
      )}
    </div>
  );
}

function Items({ block, view, inCopy }) {
  const { entries, fold } = block;
  const grouped = block.group === 'level';
  const list = (es) => (
    <div className={block.ruled ? 'doc-items doc-ruled' : 'doc-items'}>
      {es.map((e, i) => (
        <Item key={e.copy || inCopy ? `copy${i}` : e.dom} entry={grouped ? { ...e, grouped: true } : e} view={view} inCopy={inCopy} />
      ))}
    </div>
  );
  if (grouped) return <LevelGroups entries={entries} block={block} list={list} />;
  const open = fold ? entries.slice(0, fold.after) : entries;
  const folded = fold ? entries.slice(fold.after) : [];
  return (
    <>
      {list(open)}
      {folded.length > 0 && (
        <details className="doc-fold">
          <summary>{fold.label ?? `${folded.length} more`}</summary>
          {list(folded)}
        </details>
      )}
    </>
  );
}

function Diagram({ drawn, caption, links }) {
  return (
    <figure className="doc-diagram">
      {drawn.key != null ? (
        // open in the markup (no script, wide screens); the browser bundle folds it below 700px
        drawn.legend && (
          <details className="legend-key" open={drawn.keyOpen !== false}>
            <summary>{drawn.key}</summary>
            <ul className="legend" aria-label="Legend" dangerouslySetInnerHTML={html(drawn.legend)} />
          </details>
        )
      ) : (
        drawn.legend && <ul className="legend" aria-label="Legend" dangerouslySetInnerHTML={html(drawn.legend)} />
      )}
      <div className="diagram" dangerouslySetInnerHTML={html(drawn.svg)} />
      {caption && (
        <figcaption>
          <Prose text={caption} links={links} />
        </figcaption>
      )}
    </figure>
  );
}

// A `fields` block's value: prose, a list of values, or a mapping (a list
// of name: value).
function FactValue({ value, links }) {
  if (Array.isArray(value))
    return (
      <ul>
        {value.map((v, i) => (
          <li key={i}>
            <FactValue value={v} links={links} />
          </li>
        ))}
      </ul>
    );
  if (value !== null && typeof value === 'object')
    return (
      <ul>
        {Object.entries(value).map(([k, v]) => (
          <li key={k}>
            <strong>{k}:</strong> <FactValue value={v} links={links} />
          </li>
        ))}
      </ul>
    );
  return <Prose text={value} links={links} />;
}

function FactsBlock({ block, links }) {
  const fields = (block.fields ?? []).filter((f) => f.value !== undefined);
  if (!fields.length) return null;
  if (block.cols) return <Cols fields={fields} links={links} />;
  return (
    <dl className="doc-facts">
      {fields.map((f, i) => [
        <dt key={`t${i}`}>{f.label}</dt>,
        <dd key={`d${i}`}>
          <FactValue value={f.value} links={links} />
        </dd>,
      ])}
    </dl>
  );
}

// A row of a `list` block: a tag, prose, a why under it, and lines of its own.
// A row with a `target` says where that item stands (open, decided...), in a
// marker the browser bundle fills from the review (data-state-of says which item).
function ListRow({ row, links }) {
  return (
    <li data-state-row={row.target ?? undefined}>
      {row.target != null && <span className="doc-state" data-state-of={row.target} />}
      {row.tag != null && (
        <>
          <Tag tag={{ text: row.tag, tone: row.tone, icon: row.icon }} />{' '}
        </>
      )}
      <InlineProse text={row.text} links={links} />
      {row.why && (
        <>
          {' '}
          <span className="doc-why">
            <InlineProse text={row.why} links={links} />
          </span>
        </>
      )}
      {(row.lines ?? []).length > 0 && (
        <ul className="doc-sublines">
          {row.lines.map((l, i) => (
            <ListRow key={i} row={l} links={links} />
          ))}
        </ul>
      )}
    </li>
  );
}

// A `list` block: rows under an optional title (and count); `callout`
// draws it as a tinted box, for what to look at first.
function ListBlock({ block, links }) {
  const rows = (
    <ul>
      {(block.rows ?? []).map((r, i) => (
        <ListRow key={i} row={r} links={links} />
      ))}
    </ul>
  );
  // with rows that name items, the browser bundle says how many of them are still open (data-open-count: the list's key in the page's index)
  const count = block.count != null && (
    <span className="doc-list-count" data-open-count={block.listKey}>
      {String(block.count)}
    </span>
  );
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
function StepsBlock({ block, links }) {
  return (
    <ol className="doc-steps">
      {(block.steps ?? []).map((st, i) => (
        <li key={i}>
          <h4>{st.title}</h4>
          {st.text && <Prose text={st.text} links={links} />}
          {st.line && (
            <p className="doc-step-line">
              <InlineProse text={st.line} links={links} />
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

const Caption = ({ block, links }) =>
  block.caption ? (
    <p className="doc-caption">
      <InlineProse text={block.caption} links={links} />
    </p>
  ) : null;

// A block with an id or an address of its own (block.dom, block.target) is
// drawn inside an element that has them (inside a copy, without the id).
// `label` puts a small heading over it, and `folded` puts it in a closed
// fold with that summary.
function Block({ block, view, inCopy = false }) {
  let inner = (
    <>
      <BlockBody block={block} view={view} inCopy={inCopy} />
      <Caption block={block} links={view.links} />
    </>
  );
  if (block.heading != null)
    inner = (
      <>
        <h4 className="doc-block-heading">{block.heading}</h4>
        {inner}
      </>
    );
  if (block.label != null)
    inner = (
      <div className="doc-labelled">
        <h5 className="doc-block-label">{block.label}</h5>
        {inner}
      </div>
    );
  if (block.folded != null)
    inner = (
      <details className="doc-marker">
        <summary>{block.folded}</summary>
        <div className="doc-marker-body">{inner}</div>
      </details>
    );
  if (!block.own) return inner;
  const { dom, at } = block.own;
  return (
    <div
      className={`doc-block doc-block-${block.block}`}
      id={inCopy ? undefined : dom}
      data-target={at != null ? `at:${at}` : undefined}
      data-accepts={at != null ? (block.accepts ?? ['comment']).join(' ') : undefined}
      data-target-head={at != null ? 'row' : undefined}
    >
      {inner}
    </div>
  );
}

function BlockBody({ block, view, inCopy }) {
  if (block.block === 'prose') return <Prose text={block.text} links={view.links} />;
  if (block.block === 'code')
    return (
      <pre className="doc-pre wrap">
        <code dangerouslySetInnerHTML={html(block.html)} />
      </pre>
    );
  if (block.block === 'diagram') return <Diagram drawn={block.drawn} caption={block.diagram.caption} links={view.links} />;
  if (block.block === 'items') return <Items block={block} view={view} inCopy={inCopy} />;
  if (block.block === 'fields') return <FactsBlock block={block} links={view.links} />;
  if (block.block === 'list') return <ListBlock block={block} links={view.links} />;
  if (block.block === 'steps') return <StepsBlock block={block} links={view.links} />;
  return null;
}

function Section({ s, view }) {
  const body = (
    <>
      {s.section.text && <Prose text={s.section.text} links={view.links} />}
      {s.blocks.map((b, i) => (
        <Block key={i} block={b} view={view} />
      ))}
    </>
  );
  // a section in a group with a heading of its own is a part under that heading
  const H = s.headed ? 'h3' : 'h2';
  return (
    <section className="doc-section" id={s.dom} data-target={s.at != null ? `at:${s.at}` : undefined} data-accepts={s.at != null ? (s.section.accepts ?? ['comment']).join(' ') : undefined}>
      <H data-target-head={s.at != null ? '' : undefined}>
        {s.num != null && (
          <>
            <span className="num">{s.num}.</span>{' '}
          </>
        )}
        {s.section.title}
        {s.headed && s.section.count != null && (
          <>
            {' '}
            <small className="doc-count">{String(s.section.count)}</small>
          </>
        )}
      </H>
      {s.section.fold ? (
        <details className="doc-section-fold">
          <summary>{s.section.fold}</summary>
          {body}
        </details>
      ) : (
        body
      )}
    </section>
  );
}

export function Page({ doc, view }) {
  return (
    <div className="page">
      <header className="top" id="top">
        {doc.kicker && (
          <p className="kicker">
            {doc.kindIcon && <Icon name={doc.kindIcon} size={15} />}
            {doc.kicker}
          </p>
        )}
        {/* the title, the page's status, and (filled in by the browser bundle) how much is left to decide and the settings */}
        <div className="doc-title-row">
          <h1>{doc.titleCode ? <code>{doc.title}</code> : doc.title}</h1>
          {doc.status && (
            <span className={`doc-status${doc.status.draft ? ' doc-status-draft' : ''}`}>
              <Icon name={doc.status.draft ? 'draft' : 'approved'} />
              {doc.status.text}
            </span>
          )}
          <span className="doc-left" data-left-count="" />
          <span className="doc-tools" data-head-tools="" />
        </div>
        {(doc.lines ?? []).map((l, i) => (
          <p key={i} className="doc-line">
            {l.label != null && <strong>{l.label}</strong>}
            {l.label != null && l.text ? ' ' : null}
            {l.text != null && <InlineProse text={l.text} links={view.links} />}
          </p>
        ))}
        {doc.summary && (
          <div
            className="summary"
            data-target={doc.summaryTarget != null ? `at:${doc.summaryTarget}` : undefined}
            data-accepts={doc.summaryTarget != null ? 'comment' : undefined}
            data-target-head={doc.summaryTarget != null ? '' : undefined}
          >
            <div className="summary-text">
              <Prose text={doc.summary} links={view.links} />
            </div>
            {doc.summaryTarget != null && <span className="summary-tags" data-chg-slot="" />}
          </div>
        )}
        {doc.summaryLive && (
          // said only while some of these notes are still to decide: the browser bundle fills it in from the review, not from these attributes
          <p className="summary-live" data-live-left="" data-targets={JSON.stringify(doc.summaryLive.targets.map((k) => `note:${k}`))} data-one={doc.summaryLive.one} data-many={doc.summaryLive.many} hidden />
        )}
        {view.topBlocks.map((b, i) => (
          <Block key={i} block={b} view={view} />
        ))}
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
      <div className="layout">
        {view.nav && (
          <nav className="toc-nav" aria-label="Contents">
            <div className="toc-island" data-island="sidebar">
              <Sidebar nav={view.nav} />
            </div>
          </nav>
        )}
        <main>
          {view.sections.map((s) => (
            <Fragment key={s.dom}>
              {s.groupHead && (
                <h2 className="doc-group-head" id={s.groupHead.dom}>
                  {s.groupHead.title}
                </h2>
              )}
              <Section s={s} view={view} />
            </Fragment>
          ))}
        </main>
      </div>
    </div>
  );
}

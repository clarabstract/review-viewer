// A ReviewDoc page's body, drawn with React on the server (review-doc.mjs
// renders it to HTML). The markers the client scripts look for are part of
// it: data-target, data-accepts, data-attention and data-target-head on
// everything that can be answered, data-progress-after in the header.
//
// `view` is what review-doc.mjs worked out from the document: entries (each
// item with its element id), links for {references}, each item's and code
// block's highlighted code, each diagram drawn, and the sidebar's `nav`.

import { InlineProse, Prose } from './Prose.jsx';
import { Sidebar } from './Sidebar.jsx';

const html = (h) => ({ __html: h });

function Tags({ tags }) {
  return (tags ?? []).map((tag, i) => (
    <span key={i} className={`doc-tag${tag.tone ? ` doc-tag-${tag.tone}` : ''}`}>
      {tag.text}
    </span>
  ));
}

function Fields({ fields, links }) {
  if (!(fields ?? []).length) return null;
  return (
    <dl className="doc-fields">
      {fields.map((f, i) => [
        <dt key={`t${i}`}>{f.label}</dt>,
        <dd key={`d${i}`}>
          {Array.isArray(f.value) ? (
            <ul>
              {f.value.map((v, j) => (
                <li key={j}>
                  <InlineProse text={v} links={links} />
                </li>
              ))}
            </ul>
          ) : (
            <InlineProse text={f.value} links={links} />
          )}
        </dd>,
      ])}
    </dl>
  );
}

function Item({ entry, view }) {
  const { item, dom, target, accepts, code } = entry;
  const Tag = target && (target.startsWith('note:') || target.startsWith('finding:')) ? 'aside' : 'article';
  const level = item.level && item.level !== 'normal' ? item.level : undefined;
  return (
    <Tag
      className={`doc-item doc-${entry.kindSlug}`}
      id={dom}
      data-target={target ?? undefined}
      data-accepts={target ? accepts.join(' ') : undefined}
      data-attention={target ? level : undefined}
    >
      <div className="doc-head" data-target-head="flex">
        <h4>{item.code ? <code>{item.title}</code> : item.title}</h4>
        <Tags tags={item.tags} />
        {item.where && <span className="doc-where">{item.where}</span>}
        {view.hasLevels && (
          <button type="button" className="doc-show">
            show
          </button>
        )}
      </div>
      {item.body && <Prose text={item.body} links={view.links} />}
      <Fields fields={item.fields} links={view.links} />
      {code && (
        <details className="doc-code" open={Boolean(item.codeOpen)}>
          <summary>{item.codeLabel ?? 'Declaration'}</summary>
          <pre className="wrap">
            <code dangerouslySetInnerHTML={html(code)} />
          </pre>
        </details>
      )}
    </Tag>
  );
}

function Items({ entries, fold, view }) {
  const open = fold ? entries.slice(0, fold.after) : entries;
  const folded = fold ? entries.slice(fold.after) : [];
  const list = (es) => (
    <div className="doc-items">
      {es.map((e) => (
        <Item key={e.dom} entry={e} view={view} />
      ))}
    </div>
  );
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
      {drawn.legend && <ul className="legend" aria-label="Legend" dangerouslySetInnerHTML={html(drawn.legend)} />}
      <div className="diagram" dangerouslySetInnerHTML={html(drawn.svg)} />
      {caption && (
        <figcaption>
          <Prose text={caption} links={links} />
        </figcaption>
      )}
    </figure>
  );
}

function Block({ block, view }) {
  if (block.block === 'prose') return <Prose text={block.text} links={view.links} />;
  if (block.block === 'code')
    return (
      <pre className="doc-pre wrap">
        <code dangerouslySetInnerHTML={html(block.html)} />
      </pre>
    );
  if (block.block === 'diagram') return <Diagram drawn={block.drawn} caption={block.diagram.caption} links={view.links} />;
  if (block.block === 'items') return <Items entries={block.entries} fold={block.fold} view={view} />;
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
  return (
    <section className="doc-section" id={s.dom} data-target={`at:${s.section.key}`} data-accepts={(s.section.accepts ?? ['comment']).join(' ')}>
      <h2 data-target-head="">{s.section.title}</h2>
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
        {doc.kicker && <p className="kicker">{doc.kicker}</p>}
        <h1>{doc.title}</h1>
        {doc.summary && (
          <div className="summary">
            <Prose text={doc.summary} links={view.links} />
          </div>
        )}
        <p className="counts" data-progress-after="">
          {doc.counts ?? null}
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
            <Section key={s.dom} s={s} view={view} />
          ))}
        </main>
      </div>
    </div>
  );
}

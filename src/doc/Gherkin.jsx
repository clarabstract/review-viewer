// Cases written in Gherkin, drawn from their parsed shape (an item's
// cases.body; see the README's ReviewDoc section):
//   { tags?, background?, items, error? }
//   a step: { keyword, text, table?: [[cell]], docString? }
//   a case: { kind: 'case', keyword, name?, tags?, description?, steps, examples? }
//     an example table: { name?, tags?, description?, header: [name], rows: [[value]] }
//   a rule: { kind: 'rule', name?, tags?, description?, background?, items }
// Cases are numbered through the whole body, rules included, so "Example 3"
// names one case. Descriptions are plain text, in paragraphs.

import { Fragment } from 'react';
import { paragraphsOf } from './Prose.jsx';

// How many cases there are, in rules too.
export const countCases = (items) => (items ?? []).reduce((n, it) => n + (it.kind === 'rule' ? countCases(it.items) : 1), 0);

const Paragraphs = ({ text }) => paragraphsOf(text).map((p, i) => <p key={i}>{p.replace(/\s*\n\s*/g, ' ')}</p>);

function Tags({ tags }) {
  if (!(tags ?? []).length) return null;
  return (
    <p className="gk-tags">
      {tags.map((t, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <code>{t}</code>
        </Fragment>
      ))}
    </p>
  );
}

function Steps({ steps }) {
  return (
    <ol className="gk-steps">
      {(steps ?? []).map((s, i) => (
        <li key={i}>
          <span className="gk-kw">{s.keyword}</span> {s.text}
          {s.table && (
            <table className="gk-table">
              <tbody>
                {s.table.map((r, j) => (
                  <tr key={j}>
                    {r.map((c, k) => (
                      <td key={k}>{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {s.docString !== undefined && <pre>{s.docString}</pre>}
        </li>
      ))}
    </ol>
  );
}

function Background({ steps }) {
  return (
    <div className="gk-background">
      <h6>Background</h6>
      <Steps steps={steps} />
    </div>
  );
}

function Examples({ ex }) {
  const about = (ex.tags ?? []).length > 0 || Boolean(ex.description);
  return (
    <>
      {about && (
        <div className="gk-examples-about">
          <Tags tags={ex.tags} />
          {ex.description && <Paragraphs text={ex.description} />}
        </div>
      )}
      <table className="gk-table gk-examples">
        <caption>{ex.name ? `Examples: ${ex.name}` : 'Examples'}</caption>
        <thead>
          <tr>
            {(ex.header ?? []).map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(ex.rows ?? []).map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Case({ c, n }) {
  return (
    <section className="gk-case">
      <h5>{c.name ? `${c.keyword}: ${c.name}` : `${c.keyword} ${n}`}</h5>
      <Tags tags={c.tags} />
      {c.description && <Paragraphs text={c.description} />}
      <Steps steps={c.steps} />
      {(c.examples ?? []).map((ex, i) => (
        <Examples key={i} ex={ex} />
      ))}
    </section>
  );
}

// the items with each case's number, counting on through rules
function numbered(items, counter = { n: 0 }) {
  return (items ?? []).map((it) => (it.kind === 'rule' ? { rule: it, items: numbered(it.items, counter) } : { c: it, n: ++counter.n }));
}

function Items({ list }) {
  return list.map((x, i) =>
    x.rule ? (
      <section key={i} className="gk-rule">
        <h5>{x.rule.name ? `Rule: ${x.rule.name}` : 'Rule'}</h5>
        <Tags tags={x.rule.tags} />
        {x.rule.description && <Paragraphs text={x.rule.description} />}
        {x.rule.background && <Background steps={x.rule.background} />}
        <Items list={x.items} />
      </section>
    ) : (
      <Case key={i} c={x.c} n={x.n} />
    ),
  );
}

export function Gherkin({ body }) {
  if (body.error) return <p className="gk-error">This file could not be parsed: {body.error}</p>;
  return (
    <div className="gk">
      <Tags tags={body.tags} />
      {body.background && <Background steps={body.background} />}
      <Items list={numbered(body.items)} />
    </div>
  );
}

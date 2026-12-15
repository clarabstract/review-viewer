// Cases written in Gherkin, drawn from their parsed shape (an item's
// cases.body; see the README's ReviewDoc section):
//   { tags?, background?, items, error? }
//   a step: { keyword, text, table?: [[cell]], docString? }
//   a case: { kind: 'case', keyword, name?, tags?, description?, steps, examples? }
//     an example table: { name?, tags?, description?, header: [name], rows: [[value]] }
//   a rule: { kind: 'rule', name?, tags?, description?, background?, items }
// Cases are numbered through the whole body, rules included, so "Example 3"
// names one case. Descriptions are plain text, in paragraphs.

import { Fragment, memo } from 'react';
import { Refs } from '../ui/Refs.jsx';
import { Fold } from './Fold.jsx';
import { paragraphsOf } from './Prose.jsx';

const Paragraphs = ({ text }) => paragraphsOf(text).map((p, i) => <p key={i}><Refs text={p.replace(/\s*\n\s*/g, ' ')} /></p>);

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
          <span className="gk-kw">{s.keyword}</span> <Refs text={s.text} />
          {s.table && (
            <table className="gk-table">
              <tbody>
                {s.table.map((r, j) => (
                  <tr key={j}>
                    {r.map((c, k) => (
                      <td key={k}><Refs text={c} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {s.docString !== undefined && <pre><Refs text={s.docString} /></pre>}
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
                <td key={j}><Refs text={v} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

// what a case is called, on the page and in a comparison
const nameOf = ({ c, n }) => (c.name ? `${c.keyword}: ${c.name}` : `${c.keyword} ${n}`);

function Case({ c, n }) {
  return (
    <section className="gk-case">
      <h5><Refs text={nameOf({ c, n })} /></h5>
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

// The list with each run of cases that are not in `changed` as one entry, { run: [case] }.
function withRuns(list, changed) {
  const out = [];
  for (const x of list) {
    if (x.rule || changed.has(nameOf(x))) out.push(x);
    else if (out.at(-1)?.run) out.at(-1).run.push(x);
    else out.push({ run: [x] });
  }
  return out;
}

// `changed`: the names of the cases that changed, when only those are to show: the others fold away, a run at a time.
function Items({ list, changed }) {
  return (changed ? withRuns(list, changed) : list).map((x, i) =>
    x.run ? (
      <Fold key={i} kind={`unchanged ${x.run[0].n}`} className="chg-unchanged">
        <summary>{`${x.run.length} unchanged case${x.run.length === 1 ? '' : 's'}`}</summary>
        {x.run.map(({ c, n }) => <Case key={n} c={c} n={n} />)}
      </Fold>
    ) : x.rule ? (
      <section key={i} className="gk-rule">
        <h5>{x.rule.name ? `Rule: ${x.rule.name}` : 'Rule'}</h5>
        <Tags tags={x.rule.tags} />
        {x.rule.description && <Paragraphs text={x.rule.description} />}
        {x.rule.background && <Background steps={x.rule.background} />}
        <Items list={x.items} changed={changed} />
      </section>
    ) : (
      <Case key={`case ${x.n}`} c={x.c} n={x.n} />
    ),
  );
}

export const Gherkin = memo(function Gherkin({ body, changed = null }) {
  if (body.error) return <p className="gk-error">This file could not be parsed: {body.error}</p>;
  return (
    <div className="gk">
      <Tags tags={body.tags} />
      {body.background && <Background steps={body.background} />}
      <Items list={numbered(body.items)} changed={changed} />
    </div>
  );
});

// What a preview shows of something on the page, by its element id: an item
// as its head and its body, unfolded, or what the item says a preview of it
// shows (item.peek); a section or a block whole. Drawn from the document
// with the page's own components, without element ids, and with the actions
// but none of the other controls. Its folds are its own, and start afresh.

import { useContext } from 'react';
import { PlaceContext, PreviewedContext, ScopeContext, ViewContext, usePlaces } from './context.mjs';
import { Folds } from './Folds.jsx';
import { KindIcon } from './icons.jsx';
import { kindOf, kindOfGone } from './kinds.mjs';
import { InlineProse, Prose } from './Prose.jsx';
import { Block, Fields, GroupHead, ItemBody, ItemElement, ItemHead, Section, useItemView } from './Page.jsx';

// What the item says its preview shows: `tags` join the head, then `text`
// (prose, in bold), `body` (prose), `fields` and `lines` (prose, a paragraph each).
function Peek({ peek }) {
  return (
    <>
      {peek.text != null && (
        <p className="doc-peek-text">
          <InlineProse text={peek.text} />
        </p>
      )}
      {peek.body != null && <Prose text={peek.body} />}
      <Fields fields={peek.fields} />
      {(peek.lines ?? []).map((l, i) => (
        <p key={i} className="doc-peek-line">
          <InlineProse text={l} />
        </p>
      ))}
    </>
  );
}

function ItemPreview({ item }) {
  const view = useItemView(item);
  const { peek } = item;
  return (
    <ItemElement item={item} view={view} inPreview className={peek ? ' doc-peeked' : ''}>
      <ItemHead item={item} view={view} tags={peek ? [...(item.tags ?? []), ...(peek.tags ?? [])] : item.tags} />
      {peek ? <Peek peek={peek} /> : <ItemBody item={item} />}
    </ItemElement>
  );
}

// The first line of a preview: what kind of thing it is.
const KindLine = ({ kind }) => (
  <p className="doc-peek-kind">
    <KindIcon kind={kind} />
    <span aria-hidden="true">{kind.words}</span>
  </p>
);

// What a comparison still says of an item that is no longer there (README,
// "A comparison"): its name, and what it said when the comparison has that.
export function GonePreview({ row }) {
  const was = row.was ?? {};
  const item = { title: row.title, code: row.code, tags: was.tags };
  return (
    <PlaceContext.Provider value="preview">
      <KindLine kind={{ ...kindOfGone(row), words: `${kindOfGone(row).words}, removed` }} />
      <div className="doc-item">
        <ItemHead item={item} view={null} />
        {was.body && <Prose text={was.body} />}
        <Fields fields={was.fields} />
        {!was.body && !was.fields?.length && <p className="doc-empty">What it said is not in this comparison.</p>}
      </div>
    </PlaceContext.Provider>
  );
}

// What a tag means (item.tags[].why).
export const WhyPreview = ({ why }) => (
  <PlaceContext.Provider value="preview">
    <p className="doc-peek-text">{why.title}</p>
    <Prose text={why.text} />
  </PlaceContext.Provider>
);

export function Preview({ dom }) {
  const what = usePlaces().get(dom);
  const view = useContext(ViewContext);
  if (!what) return null;
  return (
    <PlaceContext.Provider value="preview">
      <PreviewedContext.Provider value={dom}>
        <ScopeContext.Provider value={dom}>
          <KindLine kind={kindOf(what)} />
          <Folds view={view}>
            {what.item ? <ItemPreview item={what.item} /> : what.section ? <Section section={what.section} /> : what.block ? <Block block={what.block} /> : <GroupHead head={{ title: what.heading }} />}
          </Folds>
        </ScopeContext.Provider>
      </PreviewedContext.Provider>
    </PlaceContext.Provider>
  );
}

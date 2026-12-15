// What a preview shows of something on the page, by its element id: an item
// as its head and its body, unfolded, or what the item says a preview of it
// shows (item.peek); a section or a block whole. Drawn from the document
// with the page's own components, without element ids, and with the actions
// but none of the other controls. Its folds are its own, and start afresh.

import { useContext } from 'react';
import { PlaceContext, PreviewedContext, ScopeContext, ViewContext, usePlaces } from './context.mjs';
import { Folds } from './Folds.jsx';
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

export function Preview({ dom }) {
  const what = usePlaces().get(dom);
  const view = useContext(ViewContext);
  if (!what) return null;
  return (
    <PlaceContext.Provider value="preview">
      <PreviewedContext.Provider value={dom}>
        <ScopeContext.Provider value={dom}>
        <Folds view={view}>
        {what.item ? <ItemPreview item={what.item} /> : what.section ? <Section section={what.section} /> : what.block ? <Block block={what.block} /> : <GroupHead head={{ title: what.heading }} />}
        </Folds>
        </ScopeContext.Provider>
      </PreviewedContext.Provider>
    </PlaceContext.Provider>
  );
}

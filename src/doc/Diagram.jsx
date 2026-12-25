// A diagram of the document, where it is on the page: its key, the hints
// above it, the drawing (Diagrams.jsx) and its caption. On a narrow screen a
// tap opens it full-screen (src/client/DiagramViewer.jsx), drawn there by the
// same Drawing.

import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ComparisonContext, DiagramContext, ReviewContext, useDocument, usePlace } from './context.mjs';
import { ComponentMap, DecisionChart, SequenceFlow } from './Diagrams.jsx';
import { Fold } from './Fold.jsx';
import { useHydrated, useNarrow } from './hooks.mjs';
import { Legend, encodingsIn } from './Legend.jsx';
import { Prose } from './Prose.jsx';

const NONE = {};
// A map's cells, each with its item's level as it is rated now: a correction draws the map again.
function useCells({ cells = NONE }) {
  const { items } = useDocument();
  const ratings = useContext(ReviewContext)?.ratings;
  return useMemo(() => {
    if (!ratings) return cells;
    const levelOf = ({ href, level }) => ratings[items[href.slice(1)]?.target]?.page ?? level;
    return Object.fromEntries(Object.entries(cells).map(([id, cell]) => [id, { ...cell, level: levelOf(cell) }]));
  }, [cells, items, ratings]);
}

// The diagram itself; `size`, `previews` and `onFollow` are Diagrams.jsx's.
export function Drawing({ diagram, ...shown }) {
  const cells = useCells(diagram);
  const { kind, label, steps, layout, highlight, states, questions } = diagram;
  if (kind === 'flow') return <SequenceFlow steps={steps} label={label} {...shown} />;
  if (kind === 'decision') return <DecisionChart layout={layout} questions={questions} label={label} size={shown.size} />;
  return <ComponentMap layout={layout} cells={cells} highlight={highlight} states={states} label={label} {...shown} />;
}

// The labels of the encodings the map uses, in a fold where the document says what to call it.
function Key({ map, narrow }) {
  const used = encodingsIn(map, useCells(map));
  const entries = map.legend.filter(([encoding]) => used.has(encoding));
  if (!entries.length) return null;
  if (map.key == null) return <Legend entries={entries} />;
  return (
    // folded on a narrow screen
    <Fold kind="key" className="legend-key" drawn={map.keyOpen !== false && !narrow}>
      <summary>{map.key}</summary>
      <Legend entries={entries} />
    </Fold>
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

// `drawn`: diagramData's (src/review-doc.mjs).
export function Diagram({ drawn }) {
  const at = useRef(null);
  const own = usePlace() === 'page';
  const hydrated = useHydrated();
  const narrow = useNarrow();
  const openDiagram = useContext(DiagramContext);
  // redrawn with what was taken out of it, while the page shows what changed
  const redrawn = useContext(ComparisonContext)?.maps.get(drawn);
  const diagram = own && redrawn ? redrawn : drawn;
  // on a narrow screen a tap opens it full-screen, before anything in it takes the tap
  const opens = narrow && openDiagram;
  const onTap = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openDiagram({ diagram, label: drawn.label, from: at.current });
  };
  return (
    <figure className="doc-diagram">
      {drawn.legend && <Key map={drawn} narrow={narrow} />}
      {own && hydrated && <DiagramHints of={at} />}
      <div className={own && redrawn ? 'diagram chg-ghostmap' : 'diagram'} ref={at} tabIndex={opens ? -1 : undefined} onClickCapture={opens ? onTap : undefined}>
        <Drawing diagram={diagram} />
      </div>
      {drawn.caption && (
        <figcaption>
          <Prose text={drawn.caption} />
        </figcaption>
      )}
    </figure>
  );
}

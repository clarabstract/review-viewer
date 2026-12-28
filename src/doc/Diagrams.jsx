// The component map, the decision chart and the sequence flow, as SVG
// elements. Each is drawn from its props alone: a map from its layout and its
// cells (mapDiagram in src/diagrams.mjs), a chart from its layout
// (decisionDiagram), a flow from its steps. All take `size`, and the map and
// the flow, whose boxes are links, the rest:
//
//   size      'fit' (its own width at most, scaled down to its container), or
//             a number: that many times its own width
//   previews  whether its boxes and badges preview what they name (previews.mjs)
//   onFollow  called when a link in it is followed

import { EyeOff } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { HEAD_ICON, HEAD_LINE, HEAD_W, LABEL_LINE, layoutFlow } from '../diagrams.mjs';
import { NAME_LINE, fmt } from '../map-layout.mjs';
import { useDocument, usePlaces } from './context.mjs';
import { ICONS, Icon } from './icons.jsx';
import { kindOf } from './kinds.mjs';
import { usePreview } from './previews.mjs';

// A diagram scales down with its container until its text would drop below
// about 9px (the smallest text is 11px), and scrolls beyond that.
const MIN_SCALE = 0.82;

const cls = (...names) => names.filter(Boolean).join(' ');

function Canvas({ className, label, width, height, size, children }) {
  const style = size === 'fit'
    ? { maxWidth: `${fmt(width)}px`, minWidth: `${fmt(width * MIN_SCALE)}px` }
    : { width: `${Math.round(width * size)}px` };
  return (
    <svg className={className} role="group" aria-label={label} viewBox={`0 0 ${fmt(width)} ${fmt(height)}`} style={style}>
      {children}
    </svg>
  );
}

const Rect = ({ x, y, w, h, rx, className }) => <rect className={className} x={fmt(x)} y={fmt(y)} width={fmt(w)} height={fmt(h)} rx={rx} />;

// Text on one or more lines, `step` apart.
const Lines = ({ lines, step, x, y, className, textAnchor = 'middle' }) => (
  <text className={className} x={fmt(x)} y={fmt(y)} textAnchor={textAnchor}>
    {lines.map((line, i) => (i ? <tspan key={i} x={fmt(x)} dy={step}>{line}</tspan> : line))}
  </text>
);

function ArrowHead({ tip, from }) {
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const bx = tip.x - ux * 9;
  const by = tip.y - uy * 9;
  const points = [tip, { x: bx - uy * 4.5, y: by + ux * 4.5 }, { x: bx + uy * 4.5, y: by - ux * 4.5 }];
  return <polygon className="head" points={points.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' ')} />;
}

// the element id a link on the page goes to
const idIn = (href) => (href?.startsWith('#') ? href.slice(1) : null);

// The handlers of a box or a badge that previews the element id `peek`, or
// where its link goes when that is not on the page.
function useBoxPreview({ peek, href, previews, onFollow }, tap) {
  const places = usePlaces();
  const dom = previews && peek != null ? [peek, idIn(href)].find((id) => id && places.has(id)) : null;
  return usePreview(dom ? { dom } : null, { tap, big: true, to: idIn(href), onClick: onFollow });
}

// Two sets of handlers as one: where both have a handler, each is called.
const both = (a, b) => ({ ...a, ...Object.fromEntries(Object.entries(b).map(([k, f]) => [k, a?.[k] ? (e) => { a[k](e); f(e); } : f])) });

// ---- Map -----------------------------------------------------------------

function Shape({ box: { x, y, w, h }, shape }) {
  const whole = { x, y, w, h };
  if (shape === 'build') return <Rect {...whole} rx={12} className="shape shape-build" />;
  if (shape === 'external') return <Rect {...whole} rx={3} className="shape shape-external" />;
  if (shape !== 'modify') return <Rect {...whole} rx={3} className="shape shape-reuse" />;
  return (
    <>
      <Rect {...whole} rx={3} className="shape shape-modify" />
      <Rect x={x + 4} y={y + 4} w={w - 8} h={h - 8} rx={1} className="shape-inner" />
    </>
  );
}

// A box's name and what is under it.
function BoxText({ box, className, nameY }) {
  const x = box.x + box.w / 2;
  const names = box.names ?? [box.name];
  const under = box.y + 39 + NAME_LINE * (names.length - 1);
  return (
    <>
      <Lines className={className} lines={names} step={NAME_LINE} x={x} y={box.y + nameY} />
      {box.lines.map((line, i) => <Lines key={i} className="box-sub" lines={[line]} x={x} y={under + i * 14} />)}
    </>
  );
}

const PlainBox = ({ box, states, dim }) => (
  <g className={cls('outside', dim && 'dim')}>
    <Rect x={box.x} y={box.y} w={box.w} h={box.h} rx={Math.min(20, box.h / 2)} className={cls('shape shape-plain', states && 'shape-state')} />
    <BoxText box={box} className="plain-name" nameY={24} />
  </g>
);

// A box's kind of component under its name: its icon, then the words.
const KIND_CHAR_W = 5.6; // about, for the 11px sans, to centre the pair
const KIND_ICONS = { 'mobile app': 'mobile' }; // kinds whose words aren't the icon's name
function KindLine({ box, kind, shape }) {
  const words = [kind, shape].filter(Boolean).join(' · ');
  const y = box.y + box.h - 10;
  const name = KIND_ICONS[kind] ?? kind;
  if (!Object.hasOwn(ICONS, name ?? '')) return <Lines className="box-kind" lines={[words]} x={box.x + box.w / 2} y={y} />;
  const left = box.x + box.w / 2 - (17 + words.length * KIND_CHAR_W) / 2;
  return (
    <>
      <svg x={fmt(left)} y={fmt(y - 10.5)} width="13" height="13"><Icon name={name} size={13} className="box-icon" /></svg>
      <Lines className="box-kind" lines={[words]} x={left + 17} y={y} textAnchor="start" />
    </>
  );
}

// A box for an item: a link to it. `lit`: an arrow at it is pointed at; `light`: the handlers that light its own arrows.
function ItemBox({ box, cell, dim, lit, light, previews, onFollow }) {
  const { shape = '', kind, about, level = 'normal', href, peek } = cell;
  const preview = useBoxPreview({ peek, href, previews, onFollow });
  return (
    <a href={href} className={cls('box', level !== 'normal' && `lvl-${level}`, dim && 'dim', lit && 'lit')} {...both(light, preview)}>
      <title>{about ? `${box.id}: ${about}` : box.id}</title>
      <Shape box={box} shape={shape} />
      <BoxText box={box} className="box-key" nameY={23} />
      <KindLine box={box} kind={kind} shape={shape} />
    </a>
  );
}

// How its item is rated, on a box's corner.
function LevelBadge({ box, level }) {
  if (level === 'low') {
    return (
      <EyeOff className="skip-mark" x={fmt(box.x + 5)} y={fmt(box.y + 5)} size={13.2}>
        <title>Rated Skip</title>
      </EyeOff>
    );
  }
  if (level !== 'high') return null;
  return (
    <g className="high-flag">
      <title>Rated Look</title>
      <circle cx={fmt(box.x)} cy={fmt(box.y)} r="9" />
      <text x={fmt(box.x)} y={fmt(box.y + 4)} textAnchor="middle">!</text>
    </g>
  );
}

// How many notes a box has, on its other corner: a link to them, which a tap previews.
function NoteBadge({ box, notes: { count, href, peek }, previews, onFollow }) {
  const preview = useBoxPreview({ peek, href, previews, onFollow }, 'only');
  const x = fmt(box.x + box.w);
  return (
    <a href={href} className="badge" aria-label={`${count} note${count === 1 ? '' : 's'} on ${box.id}`} {...preview}>
      <circle cx={x} cy={fmt(box.y)} r={count > 1 ? 10 : 7} />
      {count > 1 && <text x={x} y={fmt(box.y + 4)} textAnchor="middle">{count}</text>}
    </a>
  );
}

const Edge = ({ route: { points, d, both }, title, dim }) => (
  <g className={cls('edge', dim && 'dim')}>
    <title>{title}</title>
    <path d={d} fill="none" />
    <ArrowHead tip={points.at(-1)} from={points.at(-2)} />
    {both && <ArrowHead tip={points[0]} from={points[1]} />}
  </g>
);

// An arrow that is a link to what it stands for, and previews it.
// `on`: whether it is lit (true), or something else is (false); null when nothing is.
function EdgeLink({ route: { points, d, both: twoWay, href }, name, on, light, previews, onFollow }) {
  const preview = useBoxPreview({ peek: idIn(href), href, previews, onFollow });
  return (
    <a href={href} className={cls('edge edge-link', on === true && 'lit', on === false && 'unlit')} aria-label={name} {...both(light, preview)}>
      <path className="edge-reach" d={d} fill="none" />
      <path className="edge-line" d={d} fill="none" />
      <ArrowHead tip={points.at(-1)} from={points.at(-2)} />
      {twoWay && <ArrowHead tip={points[0]} from={points[1]} />}
    </a>
  );
}

const EdgeLabel = ({ text, at: { x, y, box }, dim }) => (
  <g className={cls('edge-label-group', dim && 'dim')}>
    <Rect x={box.x} y={box.y} w={box.w} h={box.h} rx={3} className="label-bg" />
    <Lines className="edge-label" lines={[text]} x={x} y={y} />
  </g>
);

// `cells`: what each box for an item shows, by its id. `highlight`: the ids
// in focus; with any, the rest is dimmed. `states`: the plain boxes are states.
export function ComponentMap({ layout, cells, highlight = [], states = false, label, size = 'fit', previews = true, onFollow }) {
  const { frames, boxes, routes } = layout;
  const focus = new Set(highlight);
  const dimmed = (ids) => focus.size > 0 && !ids.some((id) => focus.has(id));
  const frameOf = new Map(frames.map((f) => [f.id, f]));
  const boxOf = new Map(boxes.map((b) => [b.id, b]));
  const members = (id) => frameOf.get(id)?.members ?? [id];
  const titleOf = (id) => frameOf.get(id)?.title ?? boxOf.get(id)?.name ?? id;
  const edges = routes.map((route) => ({ route, dim: dimmed([...members(route.from), ...members(route.to)]) }));
  const links = { previews, onFollow };
  // what is pointed at or has focus, on a map whose arrows are links: an arrow lights itself and its boxes, a box its arrows
  const [pointed, setPointed] = useState(null);
  const [focused, setFocused] = useState(null);
  const at = pointed ?? focused;
  const linked = routes.some((r) => r.href);
  const light = (what) => (linked ? { onPointerEnter: () => setPointed(what), onPointerLeave: () => setPointed(null), onFocus: () => setFocused(what), onBlur: () => setFocused(null) } : null);
  const lights = (r) => at.route === r || at.box === r.from || at.box === r.to;
  const anyLit = at != null && routes.some(lights);
  const onOf = (r) => (anyLit ? lights(r) : null);
  return (
    <Canvas className="map" label={label} width={layout.width} height={layout.height} size={size}>
      {frames.map((f) => (
        <g key={f.id} className={cls('frame', dimmed(f.members) && 'dim')}>
          <Rect x={f.x} y={f.y} w={f.w} h={f.h} rx={8} />
        </g>
      ))}
      {edges.map(({ route, dim }, i) => {
        const name = `${route.keys.join(', ')}: ${titleOf(route.from)} to ${titleOf(route.to)}`;
        return route.href
          ? <EdgeLink key={i} route={route} name={name} on={onOf(route)} light={light({ route })} {...links} />
          : <Edge key={i} route={route} dim={dim} title={name} />;
      })}
      {boxes.map((box) => {
        const dim = dimmed([box.id]);
        const cell = cells[box.id];
        return cell ? <ItemBox key={box.id} box={box} cell={cell} dim={dim} lit={Boolean(at?.route && [at.route.from, at.route.to].includes(box.id))} light={light({ box: box.id })} {...links} /> : <PlainBox key={box.id} box={box} states={states} dim={dim} />;
      })}
      {/* over the boxes and arrows: titles, labels and marks */}
      {frames.map((f) => (
        <g key={f.id} className={cls('frame', dimmed(f.members) && 'dim')}>
          <text x={fmt(f.x + 10)} y={fmt(f.y + 16)}>{f.title}</text>
        </g>
      ))}
      {edges.map(({ route, dim }, i) => route.label && <EdgeLabel key={i} text={route.label} at={route.labelAt} dim={dim} />)}
      {boxes.filter((box) => cells[box.id]).map((box) => {
        const { level, notes } = cells[box.id];
        return (
          <Fragment key={box.id}>
            <LevelBadge box={box} level={level} />
            {notes && <NoteBadge box={box} notes={notes} {...links} />}
          </Fragment>
        );
      })}
    </Canvas>
  );
}

// ---- Decision chart --------------------------------------------------------

// `questions`: the ids of the boxes that ask something; the rest are what it can end in.
export function DecisionChart({ layout: { width, height, boxes, routes }, questions, label, size = 'fit' }) {
  if (!boxes.length) return <p className="empty">This chart has no questions.</p>;
  const nameOf = new Map(boxes.map((b) => [b.id, b.name]));
  return (
    <Canvas className="decision" label={label} width={width} height={height} size={size}>
      {routes.map((r) => <Edge key={r.keys[0]} route={r} title={`${nameOf.get(r.from)} ${r.label}: ${nameOf.get(r.to)}`} />)}
      {boxes.map(({ id, name, names = [name], x, y, w, h }) => {
        const asks = questions.includes(id);
        return (
          <g key={id}>
            <Rect x={x} y={y} w={w} h={h} rx={asks ? 3 : Math.min(20, h / 2)} className={asks ? 'shape shape-question' : 'shape'} />
            <Lines className="plain-name" lines={names} step={NAME_LINE} x={x + w / 2} y={y + h / 2 + 4.5 - ((names.length - 1) * NAME_LINE) / 2} />
          </g>
        );
      })}
      {routes.map((r) => <EdgeLabel key={r.keys[0]} text={r.label} at={r.labelAt} />)}
    </Canvas>
  );
}

// ---- Flow ----------------------------------------------------------------

// Who takes part, at the top of its line: an item is a link to it.
function Head({ party: { component, href, peek }, lines, x, width, rowHeight, previews, onFollow }) {
  const preview = useBoxPreview({ peek, href, previews, onFollow });
  const h = 32 + HEAD_LINE * (lines.length - 1);
  const y = 8 + (rowHeight - h) / 2;
  // a component's icon, as its links have it, left of its name
  const item = useDocument().items[idIn(href)];
  const icon = component ? (item ? kindOf({ item }).icon : 'component') : null;
  const nameX = icon ? x + HEAD_ICON / 2 : x;
  const nameLeft = nameX - (Math.max(...lines.map((l) => l.length)) * HEAD_W) / 2;
  const drawn = (
    <>
      <Rect className={component ? 'shape shape-head' : 'shape shape-plain'} x={x - width / 2} y={y} w={width} h={h} rx={component ? 4 : 16} />
      {icon && (
        <svg x={fmt(nameLeft - HEAD_ICON)} y={fmt(y + h / 2 - 7)} width="14" height="14">
          <Icon name={icon} className="box-icon" />
        </svg>
      )}
      <Lines className={component ? 'box-key' : 'plain-name'} lines={lines} step={HEAD_LINE} x={nameX} y={y + 21} />
    </>
  );
  if (!component) return <g>{drawn}</g>;
  return (
    <a href={href} className="box" {...preview}>
      <title>{component}</title>
      {drawn}
    </a>
  );
}

// An arrow from one line to another, or a loop back to its own.
function Step({ number, y, from, to, lines }) {
  const loops = from === to;
  const up = LABEL_LINE * (lines.length - 1);
  const points = loops
    ? [{ x: from, y }, { x: from + 30, y }, { x: from + 30, y: y + 18 }, { x: from, y: y + 18 }]
    : [{ x: from, y }, { x: to, y }];
  return (
    <g className="edge">
      <text className="step-no" x="4" y={fmt(y + 4)}>{number}</text>
      <path d={points.map((p, i) => `${i ? 'L' : 'M'}${fmt(p.x)} ${fmt(p.y)}`).join(' ')} fill="none" />
      <ArrowHead tip={points.at(-1)} from={points.at(-2)} />
      {loops ? (
        <Lines className="edge-label" lines={lines} step={LABEL_LINE} x={from + 38} y={y + 13 - up} textAnchor="start" />
      ) : (
        <Lines className="edge-label" lines={lines} step={LABEL_LINE} x={(from + to) / 2} y={y - 6 - up} />
      )}
    </g>
  );
}

function Flow({ steps, label, size = 'fit', previews = true, onFollow }) {
  const lay = useMemo(() => layoutFlow(steps), [steps]);
  const xOf = (party) => lay.xs[lay.index.get(lay.key(party))];
  return (
    <Canvas className="flow" label={label} width={lay.width} height={lay.height} size={size}>
      {lay.order.map((party, i) => (
        <Fragment key={lay.key(party)}>
          <line className="lifeline" x1={fmt(lay.xs[i])} y1={fmt(8 + lay.headH)} x2={fmt(lay.xs[i])} y2={fmt(lay.height - 8)} />
          <Head party={party} lines={lay.heads[i]} x={lay.xs[i]} width={lay.hw[i]} rowHeight={lay.headH} previews={previews} onFollow={onFollow} />
        </Fragment>
      ))}
      {steps.map((s, n) => (
        <Step key={n} number={n + 1} y={lay.ys[n]} from={xOf(s.from)} to={xOf(s.to)} lines={lay.labels[n]} />
      ))}
    </Canvas>
  );
}

// `steps`: [{ from, to, label }], each end { component, href, peek? } (an item) or { name }.
export const SequenceFlow = ({ steps, ...shown }) => (steps.length ? <Flow steps={steps} {...shown} /> : <p className="empty">This flow has no steps.</p>);

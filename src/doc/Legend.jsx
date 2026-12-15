// The key to a map: a small sample of each encoding it uses, and what it means.

import { EyeOff } from 'lucide-react';

const Sample = ({ width = 34, className, children }) => (
  <svg width={width} height="18" viewBox={`0 0 ${width} 18`} aria-hidden="true" className={className}>
    {children}
  </svg>
);

const Arrow = ({ both = false }) => (
  <Sample className="legend-arrow">
    <path d={both ? 'M8 9 L26 9' : 'M2 9 L26 9'} />
    <path className="head" d="M32 9 L25 5 L25 13 Z" />
    {both && <path className="head" d="M2 9 L9 5 L9 13 Z" />}
  </Sample>
);

const Box = ({ shape, rx = 2, className, children }) => (
  <Sample className={className}>
    <rect className={`shape ${shape}`} x="2" y="2" width="30" height="14" rx={rx} />
    {children}
  </Sample>
);

const Dot = ({ r, className, children }) => (
  <Sample width={18} className={className}>
    <circle cx="9" cy="9" r={r} />
    {children}
  </Sample>
);

const SAMPLES = {
  arrows: <Arrow />,
  both: <Arrow both />,
  frames: <Sample className="legend-frame"><rect x="1.5" y="1.5" width="31" height="15" rx="4" /></Sample>,
  build: <Box shape="shape-build" rx={6} />,
  modify: <Box shape="shape-modify"><rect className="shape-inner" x="5" y="5" width="24" height="8" /></Box>,
  reuse: <Box shape="shape-reuse" />,
  external: <Box shape="shape-external" />,
  outside: <Box shape="shape-plain" rx={7} />,
  states: <Box shape="shape-plain shape-state" rx={7} />,
  high: <Dot r={8} className="legend-flag"><text x="9" y="13" textAnchor="middle">!</text></Dot>,
  low: <EyeOff size={18} className="legend-skip" />,
  notes: <Dot r={6} className="legend-note" />,
  dim: <Box shape="shape-build" rx={6} className="legend-dim" />,
};

const SHAPES = ['build', 'modify', 'reuse', 'external'];

// The names of the encodings a map uses.
export function encodingsIn({ layout, states = false, highlight = [] }, cells) {
  const all = Object.values(cells);
  const used = {
    ...Object.fromEntries(SHAPES.map((shape) => [shape, all.some((c) => c.shape === shape)])),
    arrows: layout.routes.length > 0,
    both: layout.routes.some((r) => r.both),
    frames: layout.frames.length > 0,
    outside: !states && layout.boxes.some((b) => b.outside),
    states,
    high: all.some((c) => c.level === 'high'),
    low: all.some((c) => c.level === 'low'),
    notes: all.some((c) => c.notes),
    dim: highlight.length > 0,
  };
  return new Set(Object.keys(used).filter((name) => used[name]));
}

// `entries`: [encoding, label], in order.
export const Legend = ({ entries }) => (
  <ul className="legend" aria-label="Legend">
    {entries.map(([encoding, label]) => (
      <li key={encoding}>
        {SAMPLES[encoding]}
        {label}
      </li>
    ))}
  </ul>
);

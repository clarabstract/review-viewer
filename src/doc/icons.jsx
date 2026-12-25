// The page's icons, from lucide-react, by the names a ReviewDoc uses for
// them (a tag's `icon`, an item's state, a rating). Drawn on the server into
// the page's markup and by the browser bundle alike; each is decoration
// beside words that say the same, so it is hidden from screen readers. Only
// a link's says what is in no words there: the kind of thing it goes to (KindIcon).

import {
  AppWindow, Archive, BadgeCheck, Ban, Blocks, BookOpen, Braces, Cable, CheckCheck, Circle, CircleCheck, CircleDot, CircleSlash, Component, Database, Diamond,
  DoorOpen, ExternalLink, Eye, EyeOff, FileText, Flag, Gavel, Handshake, Hash, Heading, Info, ListChecks, Lock, LogIn, LogOut, MessageSquare, Network,
  OctagonAlert, Package, PencilLine, PenLine, RefreshCw, Repeat, Route, Scale, Search, Send, Server, Settings, Shapes, Signpost, Smartphone, SquareTerminal, StickyNote, TextQuote,
  TriangleAlert, Type, Variable, Workflow, Zap,
} from 'lucide-react';
import { memo } from 'react';

export const ICONS = {
  // kinds of component
  library: Package,
  package: Package,
  service: Server,
  server: Server,
  script: SquareTerminal,
  skill: Blocks,
  ui: AppWindow,
  mobile: Smartphone,
  workflow: Workflow,
  external: ExternalLink,
  component: Component,
  // kinds of item
  requirement: ListChecks,
  constraint: Lock,
  'no-go': Ban,
  note: StickyNote,
  decision: Gavel,
  choice: Signpost,
  provisional: Signpost,
  finding: TriangleAlert,
  connection: Cable,
  export: Braces,
  entity: Database,
  lifecycle: RefreshCw,
  rule: Scale,
  definition: BookOpen,
  scalar: Hash,
  'value-type': Shapes,
  type: Type,
  operation: Zap,
  call: Send,
  flow: Route,
  error: OctagonAlert,
  argument: Flag,
  variable: Variable,
  input: LogIn,
  output: LogOut,
  'exit-code': DoorOpen,
  promise: Handshake,
  document: FileText,
  // an operation's kind and marks, as the admin page (graphql-admin-ui) draws them
  query: Search,
  command: PenLine,
  idempotent: Repeat,
  destructive: TriangleAlert,
  // parts of the page
  section: Heading,
  diagram: Network,
  'page-part': TextQuote,
  'chosen-here': CircleDot,
  // ratings
  review: Eye,
  maybe: Eye,
  skip: EyeOff,
  info: Info,
  // item states
  open: Circle,
  decided: CircleCheck,
  fixed: CheckCheck,
  moot: CircleSlash,
  logged: Archive,
  answer: MessageSquare,
  // page status
  approved: BadgeCheck,
  draft: PencilLine,
  // controls
  comment: MessageSquare,
  settings: Settings,
};

// An icon by name, or nothing for a name it doesn't know.
export function Icon({ name, size = 14, className = 'rv-icon', ...rest }) {
  const C = Object.hasOwn(ICONS, name ?? '') ? ICONS[name] : null;
  return C ? <C size={size} className={className} aria-hidden="true" focusable="false" strokeWidth={2} {...rest} /> : null;
}

// The icon of the kind of thing a link goes to ({ icon, words }: kinds.mjs),
// which it says in words; a kind with no icon of its own has a plain one. A
// page has thousands of them, so each only names a drawing the page has once (KindIcons).
const drawing = (name) => `icon:${name}`; // no element id of the document has a colon
export function KindIcon({ kind }) {
  return (
    <span className="kind-icon" role="img" aria-label={kind.words}>
      <svg>
        <use href={`#${drawing(Object.hasOwn(ICONS, kind.icon) ? kind.icon : 'other')}`} />
      </svg>
    </span>
  );
}

export const KindIcons = memo(function KindIcons() {
  return (
    <svg width="0" height="0" className="kind-icons" aria-hidden="true">
      {Object.entries({ ...ICONS, other: Diamond }).map(([name, C]) => (
        <symbol key={name} id={drawing(name)} viewBox="0 0 24 24"><C /></symbol>
      ))}
    </svg>
  );
});

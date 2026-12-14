// The page's icons, from lucide-react, by the names a ReviewDoc uses for
// them (a tag's `icon`, an item's state, a rating). Drawn on the server into
// the page's markup and by the browser bundle alike; each is decoration
// beside words that say the same, so it is hidden from screen readers.

import {
  Ban, BadgeCheck, Blocks, Braces, Cable, CheckCheck, Circle, CircleCheck, CircleDot, CircleSlash, ExternalLink, Eye, EyeOff, FileText,
  Info, ListChecks, Lock, MessageSquare, Package, PencilLine, Server, Settings, SquareTerminal, StickyNote, TriangleAlert, Workflow, AppWindow,
} from 'lucide-react';

export const ICONS = {
  // kinds
  library: Package,
  package: Package,
  service: Server,
  server: Server,
  script: SquareTerminal,
  skill: Blocks,
  ui: AppWindow,
  workflow: Workflow,
  external: ExternalLink,
  requirement: ListChecks,
  constraint: Lock,
  'no-go': Ban,
  note: StickyNote,
  decision: StickyNote,
  choice: StickyNote,
  finding: TriangleAlert,
  connection: Cable,
  export: Braces,
  document: FileText,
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
  // page status
  approved: BadgeCheck,
  draft: PencilLine,
  // controls
  comment: MessageSquare,
  settings: Settings,
};

// An icon by name, or nothing for a name it doesn't know.
export function Icon({ name, size = 14, className = 'rv-icon', ...rest }) {
  const C = ICONS[name];
  return C ? <C size={size} className={className} aria-hidden="true" focusable="false" strokeWidth={2} {...rest} /> : null;
}

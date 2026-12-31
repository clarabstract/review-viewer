// Built by scripts/build.mjs (npm run build). Do not edit.

// src/doc/App.jsx
import { useCallback as useCallback7, useContext as useContext22, useMemo as useMemo12, useRef as useRef8, useState as useState11 } from "react";
import useLocalStorageState3 from "use-local-storage-state";

// src/ui/Menu.jsx
import { useCallback, useContext as useContext2, useEffect, useRef, useState } from "react";

// src/doc/context.mjs
import { createContext, useContext } from "react";

// src/select-review.mjs
var reviewedNow = (a) => Boolean(a && a.cases === "reviewed" && !a.casesChanged);
var goesAhead = (state) => state === "skip" || state === "maybe";
var STATE_LABEL = { open: "Open", decided: "Decided", fixed: "Fixed", moot: "Moot", logged: "Logged for later", skip: "Rated Skip", maybe: "Rated Maybe", specialist: "With a specialist", answer: "Needs an answer" };
var UNRECORDED = "recorded before findings’ wording was kept, so it can’t be matched";
var NOTHING = Object.freeze({ state: "decided", level: null, needsCases: false, listId: null, done: true });

// src/document-data.mjs
var entryDom = (entry) => typeof entry === "string" ? entry : entry.ref;
var isOwn = (entry) => typeof entry === "string";
function linkOf(document2, name) {
  if (!Object.hasOwn(document2.links, name)) return null;
  const dom = document2.links[name];
  return { dom, label: document2.items[dom].title };
}
var countCases = (items) => (items ?? []).reduce((n, it) => n + (it.kind === "rule" ? countCases(it.items) : 1), 0);
var casesCount = (c) => c.count ?? (c.body && !c.body.error ? countCases(c.body.items) : 0);
function navOf(document2) {
  if (!document2.sections.length) return null;
  return {
    view: document2.hasLevels ? "ctl" : "none",
    sections: document2.sections.map((s) => ({
      dom: s.dom,
      title: s.title,
      count: s.count ?? null,
      num: s.num ?? null,
      group: s.group ?? null,
      items: s.blocks.filter((b) => b.block === "items").flatMap((b) => b.items.filter(isOwn)).map((dom) => ({ dom, title: document2.items[dom].title, code: Boolean(document2.items[dom].code) }))
    }))
  };
}
function placesOf(document2) {
  const places = /* @__PURE__ */ new Map();
  const blocks = (list) => {
    for (const block of list ?? []) if (block.own && !places.has(block.own.dom)) places.set(block.own.dom, { block });
  };
  blocks(document2.topBlocks);
  for (const section of document2.sections) {
    if (section.groupHead) places.set(section.groupHead.dom, { heading: section.groupHead.title });
    places.set(section.dom, { section });
    blocks(section.blocks);
  }
  for (const item of Object.values(document2.items)) {
    places.set(item.dom, { item });
    blocks(item.blocks);
  }
  return places;
}
function holdersOf(document2) {
  const holders = /* @__PURE__ */ new Map();
  const blocks = (list, section, items) => {
    for (const block of list ?? []) {
      if (block.own && !holders.has(block.own.dom)) holders.set(block.own.dom, { section, items });
      if (block.block !== "items") continue;
      for (const dom of block.items.filter(isOwn)) {
        holders.set(dom, { section, items });
        blocks(document2.items[dom].blocks, section, [...items, dom]);
      }
    }
  };
  blocks(document2.topBlocks, null, []);
  for (const s of document2.sections) {
    holders.set(s.dom, { section: s.dom, items: [] });
    blocks(s.blocks, s.dom, []);
  }
  return holders;
}
function copiesOf(document2) {
  const copies = /* @__PURE__ */ new Map();
  const holders = holdersOf(document2);
  const blocks = (list, section) => {
    for (const block of list ?? []) {
      if (block.block !== "items") continue;
      for (const entry of block.items) {
        if (isOwn(entry)) blocks(document2.items[entry].blocks, section);
        else {
          const dom = entryDom(entry);
          if (holders.get(dom)?.section === section) continue;
          const list2 = copies.get(dom) ?? [];
          if (!list2.includes(section)) list2.push(section);
          copies.set(dom, list2);
        }
      }
    }
  };
  for (const s of document2.sections) blocks(s.blocks, s.dom);
  return copies;
}
var sectionName = (s) => s.num != null ? `section ${s.num}` : s.group != null && s.group !== s.title ? `${s.group}: ${s.title}` : s.title;

// src/doc/context.mjs
var DocumentContext = createContext(null);
var useDocument = () => useContext(DocumentContext).document;
var usePlaces = () => useContext(DocumentContext).places;
var documentValue = (document2) => ({ document: document2, places: placesOf(document2), holders: holdersOf(document2), copies: copiesOf(document2), nav: navOf(document2) });
var ReviewContext = createContext(null);
var ActionsContext = createContext(null);
var OffContext = createContext("");
var OpenPillContext = createContext(null);
var ViewContext = createContext(null);
var PreviewedContext = createContext(null);
var PreviewsContext = createContext(null);
var ShownPreviewContext = createContext(null);
var PlaceContext = createContext("page");
var usePlace = () => useContext(PlaceContext);
var nothing = () => {
};
var FoldsContext = createContext({});
var FoldActionsContext = createContext({ setFold: nothing, openFolds: nothing, moveFolds: nothing, putFolds: nothing });
var ScopeContext = createContext("");
var NONE = [];
var AroundContext = createContext(NONE);
var SpotsContext = createContext(null);
var FiltersContext = createContext({ openOnly: false, setOpenOnly: nothing, hideApproved: false, setHideApproved: nothing, chooseView: nothing, held: /* @__PURE__ */ new Set() });
var nothingHidden = () => false;
var HiddenContext = createContext(nothingHidden);
var TargetContext = createContext(null);
var LandedContext = createContext(null);
var DiagramContext = createContext(null);
var ComparisonContext = createContext(null);
var ChangesContext = createContext(null);
var JumpContext = createContext(nothing);
var FollowContext = createContext(nothing);
var TravelledContext = createContext(null);
var LayerContext = createContext(null);
var TopmostContext = createContext(null);
var OverlaysContext = createContext({ open: { progress: false, panel: false }, setOpen: nothing, thread: null, setThread: nothing });
var OpenThreadContext = createContext({ openPanel: nothing, openThread: nothing });
var DraftsContext = createContext(null);

// src/doc/hooks.mjs
import { useMemo, useSyncExternalStore } from "react";
var never = () => () => {
};
var useHydrated = () => useSyncExternalStore(never, () => true, () => false);
function useMediaQuery(query, server = false) {
  const [subscribe, matches] = useMemo(() => {
    const list = typeof window === "undefined" || !window.matchMedia ? null : window.matchMedia(query);
    return [
      (changed) => {
        list?.addEventListener("change", changed);
        return () => list?.removeEventListener("change", changed);
      },
      () => list ? list.matches : server
    ];
  }, [query, server]);
  return useSyncExternalStore(subscribe, matches, () => server);
}
var watchViewport = (changed) => {
  const vv = window.visualViewport;
  for (const type of ["resize", "scroll"]) {
    window.addEventListener(type, changed, { passive: true });
    vv?.addEventListener(type, changed);
  }
  return () => {
    for (const type of ["resize", "scroll"]) {
      window.removeEventListener(type, changed);
      vv?.removeEventListener(type, changed);
    }
  };
};
var useViewport = (read, server = 0) => useSyncExternalStore(watchViewport, read, () => server);
var aboveKeyboard = () => {
  const vv = window.visualViewport;
  return vv && vv.scale <= 1.01 && window.innerHeight - vv.height > 120 ? Math.round(vv.height) : 0;
};
var useAboveKeyboard = () => useViewport(aboveKeyboard);
var useNarrow = () => useMediaQuery("(max-width: 700px)");

// src/ui/Menu.jsx
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
function useInMenu() {
  const beside = useMediaQuery("(min-width: 61em)", true);
  const hydrated = useHydrated();
  return hydrated && !beside && typeof HTMLDialogElement === "function" && typeof HTMLDialogElement.prototype.showModal === "function";
}
var VIEW = { high: "Must look", all: "All shown", default: "Normal" };
function menuEffect({ view, first, changes }) {
  const out = [];
  if (view) out.push(`${VIEW[view] || VIEW.default}${view === "high" && first ? `: ${first} to look at first` : ""}`);
  if (changes) out.push(`Changes: ${changes.tally}${changes.only ? " (changed only)" : ""}`);
  return out.join(" · ");
}
var BarIcon = () => /* @__PURE__ */ jsx("svg", { width: "22", height: "22", viewBox: "0 0 22 22", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ jsx("path", { d: "M3 6h16M3 11h16M3 16h16", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round" }) });
var keepEscape = (e) => {
  if (e.key === "Escape") e.stopPropagation();
};
function Menu({ inMenu = false, where = "", view = null, first = null, changes = null, reading, children }) {
  const [dlg, setDlg] = useState(null);
  const body = useRef(null);
  const closeBtn = useRef(null);
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const height = useAboveKeyboard();
  const openMenu = () => {
    if (!dlg || dlg.open) return;
    setUsed(true);
    setOpen(true);
    dlg.showModal();
    closeBtn.current.focus({ preventScroll: true });
    if (!reading.current) return;
    const at = reading.current.getBoundingClientRect();
    const box = body.current.getBoundingClientRect();
    body.current.scrollBy(0, at.top - box.top - (box.height - at.height) / 2);
  };
  const close = useCallback(() => dlg?.close(), [dlg]);
  const travelled = useContext2(TravelledContext);
  useEffect(() => {
    if (travelled) close();
  }, [travelled, close]);
  const onClick = (e) => {
    if (e.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  };
  if (open && !inMenu) setOpen(false);
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsxs("div", { className: inMenu ? "menu-bar menu-on" : "menu-bar", children: [
      /* @__PURE__ */ jsx("button", { type: "button", className: "menu-btn", "aria-label": "Menu", "aria-haspopup": "dialog", "aria-expanded": open, onClick: openMenu, children: /* @__PURE__ */ jsx(BarIcon, {}) }),
      /* @__PURE__ */ jsx("span", { className: "menu-where", "aria-hidden": "true", children: where })
    ] }),
    open && /* @__PURE__ */ jsx("style", { children: "html { overflow: hidden; scrollbar-gutter: stable; }" }),
    inMenu && // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions -- a press on the backdrop closes it; the keyboard has Escape and the close button
    /* @__PURE__ */ jsx("dialog", { className: "menu-dialog", "aria-label": "Contents", ref: setDlg, style: height ? { height } : void 0, onClick, onKeyDown: keepEscape, onClose: () => setOpen(false), children: /* @__PURE__ */ jsxs(LayerContext.Provider, { value: dlg, children: [
      /* @__PURE__ */ jsxs("div", { className: "menu-head", children: [
        /* @__PURE__ */ jsx("span", { className: "menu-title", children: "Contents" }),
        /* @__PURE__ */ jsx("button", { type: "button", className: "menu-close", "aria-label": "Close menu", ref: closeBtn, onClick: close, children: "×" }),
        /* @__PURE__ */ jsx("p", { className: "menu-effect", "aria-live": "polite", children: used ? menuEffect({ view, first, changes }) : "" })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "menu-body", ref: body, children: children(close) })
    ] }) })
  ] });
}

// src/doc/Contents.jsx
import { Fragment as Fragment2, memo as memo2, useCallback as useCallback3, useContext as useContext6, useEffect as useEffect2, useMemo as useMemo2, useRef as useRef2, useState as useState2 } from "react";

// src/doc/hidden.mjs
import { useCallback as useCallback2, useContext as useContext3 } from "react";

// src/doc/folds.mjs
var FOLLOWS = /* @__PURE__ */ new Set(["shown", "body", "normal", "low", "more", "marker", "section"]);
var within = (scope, name) => `${scope} > ${name}`;
var domOf = (scope) => scope.split(" ")[0];
var foldId = (scope, kind) => `${scope}|${kind}`;
var kindOf = (id) => id.slice(id.lastIndexOf("|") + 1);
function openInView(kind, view, { drawn = false, high = false } = {}) {
  if (kind === "body") return high || view === "all";
  if (kind === "low") return view === "all";
  if (kind === "normal") return view !== "high";
  return drawn || view === "all" && FOLLOWS.has(kind);
}
var hiddenInView = (view, level) => view === "default" ? level === "low" : view === "high" ? Boolean(level) && level !== "high" : false;
var forView = (folds) => Object.fromEntries(Object.entries(folds).filter(([id]) => !FOLLOWS.has(kindOf(id))).map(([id, { open }]) => [id, { open }]));

// src/doc/hidden.mjs
var useHidden = () => useContext3(HiddenContext);
var leavesAccepted = (view) => view === "high" || view === "default";
var accepted = (review, target) => Boolean(target?.startsWith("note:")) && review?.index.answer(target)?.verdict === "accept" && review.selection.get(target).state !== "open";
function pending(review, target) {
  if (!review || !target) return false;
  const { index, selection } = review;
  const a = index.answer(target);
  return index.outcomeNew(target) || index.questions(target).some((q) => q.status !== "answered" || index.isNew(q)) || Boolean(selection.get(target).unanswered) || Boolean(target.startsWith("note:") && a?.comment && !a.outcome && !a.outcomeTree);
}
function pendingTargets(review) {
  const ids = /* @__PURE__ */ new Set([...Object.keys(review.index.answers), ...(review.index.review.questions ?? []).filter((q) => q && typeof q === "object").map((q) => q.target ?? targetOfQuestion(q))]);
  return [...ids].filter((t) => pending(review, t));
}
var targetOfQuestion = (q) => q.note != null ? `note:${q.note}` : q.finding != null ? `finding:${q.finding}` : q.at != null ? `at:${q.at}` : `on:${q.on}`;
function useLeaves() {
  const { openOnly, hideApproved, held } = useContext3(FiltersContext);
  const view = useContext3(ViewContext);
  const review = useContext3(ReviewContext);
  return useCallback2(
    (target) => (openOnly || hideApproved && Boolean(target?.startsWith("finding:")) || leavesAccepted(view) && accepted(review, target)) && !pending(review, target) && !held?.has(target),
    [openOnly, hideApproved, view, review, held]
  );
}
function useHiding() {
  const { document: document2, holders } = useContext3(DocumentContext);
  const review = useContext3(ReviewContext);
  const { openOnly, hideApproved } = useContext3(FiltersContext);
  const view = useContext3(ViewContext);
  const leaves = useLeaves();
  const target = useContext3(TargetContext);
  const landed = useContext3(LandedContext);
  const selection = review?.selection;
  const hidden = useCallback2((dom) => {
    const item = document2.items[dom];
    if (!leaves(item.target) || !selection.get(item.target ?? `#${dom}`).done) return false;
    return ![target, landed && domOf(landed)].some((to) => to && (to === dom || holders.get(to)?.items.includes(dom)));
  }, [selection, document2, holders, target, landed, leaves]);
  const anyAccepted = leavesAccepted(view) && Boolean(review) && Object.keys(review.index.answers).some((t) => accepted(review, t));
  return (openOnly || hideApproved || anyAccepted) && selection ? hidden : nothingHidden;
}
function useAcceptedHidden(doms) {
  const review = useContext3(ReviewContext);
  const view = useContext3(ViewContext);
  const { openOnly } = useContext3(FiltersContext);
  const isHidden = useHidden();
  const { document: document2 } = useContext3(DocumentContext);
  if (!leavesAccepted(view) || !review || openOnly) return [];
  return doms.filter((dom) => accepted(review, document2.items[dom].target) && isHidden(dom));
}
function listed(blocks) {
  const items = [];
  let other = false;
  for (const b of blocks ?? []) {
    if (b.block !== "items") other = true;
    else for (const e of b.items) {
      if (isOwn(e)) items.push(e);
      else other = true;
    }
  }
  return { items, other };
}

// src/doc/ItemLink.jsx
import { useContext as useContext5 } from "react";

// src/doc/icons.jsx
import {
  AppWindow,
  Archive,
  BadgeCheck,
  Ban,
  Blocks,
  BookOpen,
  Braces,
  Cable,
  CheckCheck,
  Circle,
  CircleCheck,
  CircleDot,
  CircleSlash,
  Component,
  Database,
  Diamond,
  DoorOpen,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Gavel,
  Handshake,
  Hash,
  Heading,
  Info,
  ListChecks,
  Lock,
  LogIn,
  LogOut,
  MessageSquare,
  Network,
  OctagonAlert,
  Package,
  PencilLine,
  PenLine,
  RefreshCw,
  Repeat,
  Route,
  Scale,
  Search,
  Send,
  Server,
  Settings,
  Shapes,
  Signpost,
  Smartphone,
  SquareTerminal,
  StickyNote,
  TextQuote,
  TriangleAlert,
  Type,
  Variable,
  Workflow,
  Zap
} from "lucide-react";
import { memo } from "react";
import { jsx as jsx2 } from "react/jsx-runtime";
var ICONS = {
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
  "no-go": Ban,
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
  "value-type": Shapes,
  type: Type,
  operation: Zap,
  call: Send,
  flow: Route,
  error: OctagonAlert,
  argument: Flag,
  variable: Variable,
  input: LogIn,
  output: LogOut,
  "exit-code": DoorOpen,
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
  "page-part": TextQuote,
  "chosen-here": CircleDot,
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
  settings: Settings
};
function Icon({ name, size = 14, className = "rv-icon", ...rest }) {
  const C = Object.hasOwn(ICONS, name ?? "") ? ICONS[name] : null;
  return C ? /* @__PURE__ */ jsx2(C, { size, className, "aria-hidden": "true", focusable: "false", strokeWidth: 2, ...rest }) : null;
}
var drawing = (name) => `icon:${name}`;
function KindIcon({ kind }) {
  return /* @__PURE__ */ jsx2("span", { className: "kind-icon", role: "img", "aria-label": kind.words, children: /* @__PURE__ */ jsx2("svg", { children: /* @__PURE__ */ jsx2("use", { href: `#${drawing(Object.hasOwn(ICONS, kind.icon) ? kind.icon : "other")}` }) }) });
}
var KindIcons = memo(function KindIcons2() {
  return /* @__PURE__ */ jsx2("svg", { width: "0", height: "0", className: "kind-icons", "aria-hidden": "true", children: Object.entries({ ...ICONS, other: Diamond }).map(([name, C]) => /* @__PURE__ */ jsx2("symbol", { id: drawing(name), viewBox: "0 0 24 24", children: /* @__PURE__ */ jsx2(C, {}) }, name)) });
});

// src/doc/kinds.mjs
var WORDS = {
  mobile: "mobile app",
  provisional: "provisional choice",
  argument: "argument or option",
  variable: "environment variable",
  "page-part": "part of the page"
};
var wordsOf = (kind) => Object.hasOwn(WORDS, kind) ? WORDS[kind] : kind.replace(/-/g, " ");
function kindOfItem({ kindSlug, tags }) {
  const tag = (tags ?? []).find((t) => t.icon);
  if (kindSlug === "component") return tag ? { icon: tag.icon, words: `${wordsOf(tag.icon)} component` } : { icon: "component", words: "component" };
  if (kindSlug === "note" && tag?.icon === "note" && tag.text && !/note/i.test(tag.text)) return { icon: "note", words: `${tag.text.toLowerCase()} note` };
  if (kindSlug === "operation" && (tag?.icon === "query" || tag?.icon === "command")) return { icon: tag.icon, words: tag.icon };
  return { icon: kindSlug, words: wordsOf(kindSlug) };
}
function kindOf2(what) {
  if (what.item) return kindOfItem(what.item);
  if (what.block) return what.block.block === "diagram" ? { icon: "diagram", words: "diagram" } : { icon: "page-part", words: WORDS["page-part"] };
  return { icon: "section", words: "section" };
}

// src/doc/previews.mjs
import { useContext as useContext4 } from "react";
function isInside(scope, dom, holders) {
  if (!scope) return false;
  const around = scope.split(" > ").map((s) => s.split(" ")[0]);
  const held = holders.get(around[0]);
  return around.includes(dom) || held?.section === dom || Boolean(held?.items.includes(dom));
}
function usePreview(what, { tap = "preview", big = false, to = null, onClick } = {}) {
  const follow = useContext4(FollowContext);
  const previews = useContext4(PreviewsContext);
  const holders = useContext4(DocumentContext)?.holders;
  const scope = useContext4(ScopeContext);
  const inPreview = usePlace() === "preview";
  const go = (e) => {
    onClick?.(e);
    if (to != null) follow(e, to);
  };
  if (!previews || !what || inPreview) return onClick || to != null ? { onClick: go } : {};
  const when3 = (f) => (e) => {
    if (what.dom == null || !isInside(scope, what.dom, holders)) f(e);
  };
  return {
    onPointerEnter: when3((e) => previews.enter(e, what, big)),
    ...big ? { onPointerMove: previews.move } : {},
    onPointerLeave: previews.leave,
    onPointerDown: previews.press,
    onFocus: when3((e) => previews.focus(e, what)),
    onBlur: previews.blur,
    onKeyDown: previews.key,
    onClick: (e) => {
      when3(() => previews.click(e, what, { tap, big }))(e);
      go(e);
    }
  };
}

// src/doc/ItemLink.jsx
import { jsx as jsx3, jsxs as jsxs2 } from "react/jsx-runtime";
function ItemLink({ to, icon = true, preview = true, tap, onClick, className = "", children, ...rest }) {
  const what = useContext5(DocumentContext)?.places.get(to);
  const handlers = usePreview(preview && what ? { dom: to } : null, { tap, to, onClick });
  const kind = what ? kindOf2(what) : null;
  const drawn = Boolean(kind && icon);
  return /* @__PURE__ */ jsxs2("a", { className: `ref${className && ` ${className}`}`, href: `#${to}`, "aria-description": kind && !icon ? kind.words : void 0, ...rest, ...handlers, children: [
    drawn && /* @__PURE__ */ jsx3(KindIcon, { kind }),
    children
  ] });
}

// src/doc/Contents.jsx
import { Fragment as Fragment3, jsx as jsx4, jsxs as jsxs3 } from "react/jsx-runtime";
var VIEWS = [
  ["high", "Must look"],
  ["default", "Normal"],
  ["all", "All"]
];
var HIDES = {
  high: "Hides the detail of items rated Maybe or Skip (folded away, or cut down to a heading with a Show button), and choices you accepted.",
  default: "Hides the detail of items rated Skip (folded away, or cut down to a heading with a Show button), and choices you accepted.",
  all: "Hides nothing: every fold of items and notes is open, and choices you accepted show."
};
function ViewControl({ live, view }) {
  const { chooseView: choose } = useContext6(FiltersContext);
  const buttons = useRef2({});
  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = VIEWS.findIndex(([v]) => v === view);
    const next = VIEWS[(i + step + VIEWS.length) % VIEWS.length][0];
    choose(next);
    buttons.current[next].focus();
  };
  return (
    // eslint-disable-next-line jsx-a11y-x/interactive-supports-focus -- focus is on the radios (a roving tabindex); the group only hears their arrow keys
    /* @__PURE__ */ jsx4("div", { className: "view-ctl", role: "radiogroup", "aria-label": "Detail", hidden: !live, onKeyDown, children: VIEWS.map(([v, label]) => /* @__PURE__ */ jsx4("button", { type: "button", role: "radio", "aria-checked": String(v === view), tabIndex: live ? v === view ? 0 : -1 : void 0, "data-view": v, ref: (el) => {
      buttons.current[v] = el;
    }, onClick: () => choose(v), children: label }, v)) })
  );
}
var Title = ({ item }) => item.code ? /* @__PURE__ */ jsx4("code", { children: item.title }) : item.title;
var Section = memo2(function Section2({ s, current, item, open, onToggle, inMenu, onGo, reading }) {
  const isHidden = useHidden();
  const items = s.items.filter((it) => !isHidden(it.dom));
  const head = /* @__PURE__ */ jsxs3(Fragment3, { children: [
    /* @__PURE__ */ jsxs3(ItemLink, { to: s.dom, icon: false, preview: false, onClick: onGo, ref: current && !item ? reading : void 0, "aria-current": current ? "location" : void 0, children: [
      s.num != null && /* @__PURE__ */ jsxs3(Fragment3, { children: [
        /* @__PURE__ */ jsxs3("span", { className: "num", children: [
          s.num,
          "."
        ] }),
        " "
      ] }),
      s.title
    ] }),
    s.count != null && /* @__PURE__ */ jsxs3(Fragment3, { children: [
      " ",
      /* @__PURE__ */ jsx4("span", { className: "doc-count", children: String(s.count) })
    ] })
  ] });
  if (!items.length) return /* @__PURE__ */ jsx4("li", { children: head });
  return /* @__PURE__ */ jsx4("li", { children: /* @__PURE__ */ jsxs3("details", { suppressHydrationWarning: true, className: "toc-sec", open, onToggle: (e) => onToggle(s.dom, e.currentTarget.open), children: [
    /* @__PURE__ */ jsx4("summary", { children: head }),
    /* @__PURE__ */ jsx4("ul", { children: items.map((it) => /* @__PURE__ */ jsx4("li", { children: /* @__PURE__ */ jsx4(ItemLink, { to: it.dom, preview: !inMenu, tap: "follow", onClick: onGo, ref: it.dom === item ? reading : void 0, "aria-current": it.dom === item ? "true" : void 0, children: /* @__PURE__ */ jsx4(Title, { item: it }) }) }, it.dom)) })
  ] }) });
});
function whereNow(sections, spots) {
  const elementOf = (dom) => spots.find(`dom:${dom}`)?.el;
  const line = window.innerHeight * 0.3;
  let cur = null;
  for (const s of sections) {
    const n = elementOf(s.dom);
    if (n && n.getBoundingClientRect().top < line) cur = s;
  }
  if (!cur) cur = sections[0] ?? null;
  let item = null;
  for (const it of cur?.items ?? []) {
    const n = elementOf(it.dom);
    if (n && n.offsetParent !== null && n.getBoundingClientRect().top < line) item = it.dom;
  }
  return { section: cur?.dom ?? null, item };
}
function runsOf(sections) {
  const runs = [];
  for (const s of sections) {
    const g = s.group ?? null;
    if (!runs.length || runs[runs.length - 1].group !== g) runs.push({ group: g, sections: [] });
    runs[runs.length - 1].sections.push(s);
  }
  return runs.length ? runs : [{ group: null, sections: [] }];
}
function useContents(nav) {
  const live = useHydrated();
  const spots = useContext6(SpotsContext);
  const [where, setWhere] = useState2({ section: null, item: null });
  const [opened, setOpened] = useState2({});
  const [listOpen, setListOpen] = useState2(true);
  useEffect2(() => {
    if (!live || !nav) return void 0;
    let queued = false;
    let reading = null;
    const mark = () => {
      queued = false;
      const now = whereNow(nav.sections, spots);
      setWhere((was) => was.section === now.section && was.item === now.item ? was : now);
      if (now.section && now.section !== reading) setOpened((o) => ({ ...o, [now.section]: true }));
      reading = now.section;
    };
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(mark);
    };
    mark();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [live, nav, spots]);
  const onToggle = useCallback3((dom, isOpen) => setOpened((o) => Boolean(o[dom]) === isOpen ? o : { ...o, [dom]: isOpen }), []);
  return useMemo2(() => ({ where, opened, onToggle, listOpen, setListOpen }), [where, opened, onToggle, listOpen]);
}
var Contents = memo2(function Contents2({ nav, contents, indexHref = null, inMenu = false, onGo, reading }) {
  const { where, opened, onToggle, listOpen, setListOpen } = contents;
  const detail = useContext6(ViewContext);
  const changes = useContext6(ChangesContext);
  const live = detail !== null;
  const view = detail ?? "default";
  const side = useRef2(null);
  useEffect2(() => {
    const el = side.current;
    if (inMenu || !where.item || !reading.current || el.scrollHeight <= el.clientHeight || getComputedStyle(el).position !== "sticky") return;
    const r = reading.current.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) el.scrollBy(0, r.top - b.top - el.clientHeight / 3);
  }, [where.item, inMenu, reading]);
  return /* @__PURE__ */ jsxs3("nav", { className: "toc-nav", "aria-label": "Contents", ref: side, children: [
    indexHref && /* @__PURE__ */ jsx4("p", { className: "toc-index", children: /* @__PURE__ */ jsx4("a", { href: indexHref, children: "← All reviews" }) }),
    nav.view === "ctl" ? /* @__PURE__ */ jsxs3(Fragment3, { children: [
      /* @__PURE__ */ jsx4(ViewControl, { live, view }),
      /* @__PURE__ */ jsx4("p", { className: "view-hint", hidden: !live, children: HIDES[view] })
    ] }) : /* @__PURE__ */ jsx4("p", { className: "view-none", children: "No attention ratings yet, so there is no detail filter and every item shows in full." }),
    /* @__PURE__ */ jsx4("div", { className: "chg-slot", children: changes?.control }),
    /* @__PURE__ */ jsxs3("details", { suppressHydrationWarning: true, className: "toc", open: listOpen, onToggle: (e) => {
      if (e.target === e.currentTarget) setListOpen(e.currentTarget.open);
    }, children: [
      /* @__PURE__ */ jsx4("summary", { children: "Contents" }),
      runsOf(nav.sections).map((run, i) => /* @__PURE__ */ jsxs3(Fragment2, { children: [
        run.group != null && /* @__PURE__ */ jsx4("p", { className: "toc-group", children: run.group }),
        /* @__PURE__ */ jsx4("ul", { children: run.sections.map((s) => /* @__PURE__ */ jsx4(
          Section,
          {
            s,
            current: where.section === s.dom,
            item: where.section === s.dom ? where.item : null,
            open: Boolean(opened[s.dom]),
            onToggle,
            inMenu,
            onGo,
            reading
          },
          s.dom
        )) })
      ] }, i))
    ] })
  ] });
});

// src/doc/Folds.jsx
import { useMemo as useMemo3, useState as useState3 } from "react";
import { jsx as jsx5 } from "react/jsx-runtime";
var changeAll = (folds, change) => Object.fromEntries(Object.entries(folds).map(([id, f]) => [id, change(f)]));
function Folds({ view, children }) {
  const [folds, setFolds] = useState3({});
  const [seen, setSeen] = useState3(view);
  if (seen !== view) {
    setSeen(view);
    if (seen !== null) setFolds(forView);
  }
  const actions = useMemo3(() => ({
    // the reader opened or closed one: it is no jump's any more
    setFold: (id, open) => setFolds((f) => ({ ...f, [id]: { open } })),
    // opens these, for the jump `by` when there is one; an item a jump shows whole stays so, whatever Back does
    openFolds: (ids, by) => setFolds((f) => ({ ...f, ...Object.fromEntries(ids.map((id) => [id, by && kindOf(id) !== "shown" ? { open: true, by } : { open: true }])) })),
    // Back and Forward: what the jumps `undone` opened closes, what those `redone` opened opens again
    moveFolds: (undone, redone) => setFolds((f) => changeAll(f, (x) => undone.includes(x.by) ? { ...x, open: false } : redone.includes(x.by) ? { ...x, open: true } : x)),
    // those kept from before a reload
    putFolds: (kept) => setFolds((f) => ({ ...f, ...kept }))
  }), []);
  return /* @__PURE__ */ jsx5(FoldActionsContext.Provider, { value: actions, children: /* @__PURE__ */ jsx5(FoldsContext.Provider, { value: folds, children }) });
}

// src/doc/Page.jsx
import { EyeOff as EyeOff4 } from "lucide-react";
import { Fragment as Fragment15, memo as memo7, useContext as useContext21, useMemo as useMemo11, useState as useState10 } from "react";

// src/client/ReturnOffer.jsx
import { useContext as useContext7, useEffect as useEffect3, useEffectEvent, useState as useState4 } from "react";
import useLocalStorageState from "use-local-storage-state";

// src/client/place.mjs
var shown = (el) => el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0;
function scrollAnchor(spots) {
  let best = null;
  for (const { id, el } of spots.parts()) {
    const r = el.getBoundingClientRect();
    if (!r.height || r.top > 1 || best && r.top <= best.top) continue;
    if (!shown(el) || getComputedStyle(el).position === "sticky") continue;
    best = { id, top: r.top };
  }
  return best ? { id: best.id, offset: -best.top } : null;
}

// src/client/ReturnOffer.jsx
import { jsx as jsx6, jsxs as jsxs4 } from "react/jsx-runtime";
var RETURN_AFTER = 2e4;
var usable = (r) => r && typeof r.id === "string" && typeof r.at === "number" ? r : null;
function ReturnOffer({ name }) {
  const [kept, keep] = useLocalStorageState(`review-return:${name}`);
  const { holders } = useContext7(DocumentContext);
  const places = usePlaces();
  const spots = useContext7(SpotsContext);
  const titleOf = (id) => {
    const s = places.get(holders.get(id)?.section)?.section;
    return s ? `${s.num != null ? `${s.num}. ` : ""}${s.title}`.slice(0, 80) : "";
  };
  const [offer, setOffer] = useState4(null);
  const [gone, setGone] = useState4(null);
  const remember = useEffectEvent(() => {
    const a = scrollAnchor(spots);
    if (a) keep({ id: a.id, title: titleOf(a.id), y: window.scrollY, at: Date.now() });
  });
  useEffect3(() => {
    let moved = false;
    let timer = 0;
    const now = () => {
      if (moved) remember();
    };
    const onScroll = () => {
      moved = true;
      clearTimeout(timer);
      timer = setTimeout(now, 500);
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") now();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", now);
    window.addEventListener("visibilitychange", onHidden);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", now);
      window.removeEventListener("visibilitychange", onHidden);
    };
  }, []);
  const check = useEffectEvent(() => {
    if (location.hash || window.scrollY > window.innerHeight / 2) return;
    const r = usable(kept);
    if (!r || !spots.find(`dom:${r.id}`) || Date.now() - r.at < RETURN_AFTER || !(r.y > window.innerHeight)) return;
    setOffer({ id: r.id, title: r.title, from: window.scrollY });
  });
  useEffect3(() => {
    let timer = 0;
    const onLoad = () => {
      timer = setTimeout(() => check(), 60);
    };
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("load", onLoad);
    };
  }, []);
  useEffect3(() => {
    if (!offer || gone) return void 0;
    const onScroll = () => {
      if (Math.abs(window.scrollY - offer.from) > window.innerHeight) setGone("away");
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [offer, gone]);
  if (!offer) return null;
  const close = () => setGone("closed");
  return /* @__PURE__ */ jsxs4("p", { className: "rv-return", hidden: gone === "closed", style: gone === "away" ? { visibility: "hidden" } : void 0, children: [
    /* @__PURE__ */ jsx6(ItemLink, { className: "rv-go", to: offer.id, tap: "follow", onClick: close, children: `Back to where you were${offer.title ? `: ${offer.title}` : ""}` }),
    /* @__PURE__ */ jsx6("button", { type: "button", className: "rv-x", "aria-label": "Dismiss: back to where you were", onClick: close, children: "×" })
  ] });
}

// src/ui/Acts.jsx
import { useContext as useContext9 } from "react";

// src/doc/spots.mjs
import { useCallback as useCallback4, useContext as useContext8, useLayoutEffect, useState as useState5 } from "react";
var inPageOrder = (a, b) => a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
function createSpots() {
  const spots = /* @__PURE__ */ new Map();
  return {
    add(name, spot) {
      spots.set(name, [...spots.get(name) ?? [], spot]);
      return () => {
        const left = spots.get(name).filter((s) => s !== spot);
        if (left.length) spots.set(name, left);
        else spots.delete(name);
      };
    },
    // { el, around, at, own }, or null. One a filter hides is still there to go to, when its own entry is: the address then names it, and it shows.
    find(name) {
      const all = [...spots.get(name) ?? []].sort(inPageOrder);
      return all.find((s) => !s.el.closest("[hidden]")) ?? all.find((s) => s.own) ?? all[0] ?? null;
    },
    // of this name, the one that `el` is in, and the first that is in `el`, or null
    around: (name, el) => spots.get(name)?.find((s) => s.el.contains(el)) ?? null,
    inside: (name, el) => [...spots.get(name) ?? []].sort(inPageOrder).find((s) => el.contains(s.el)) ?? null,
    // every part of the page with an element id, in page order: [{ id, el, land }]
    parts: () => [...spots].filter(([name]) => name.startsWith("dom:")).flatMap(([name, all]) => all.map(({ el, land }) => ({ id: name.slice(4), el, land }))).sort(inPageOrder)
  };
}
function useSpot(names, { around, at, land } = {}) {
  const spots = useContext8(SpotsContext);
  const here = useContext8(AroundContext);
  const place = usePlace();
  const scope = useContext8(ScopeContext);
  const folds = around ?? here;
  const dom = at ?? domOf(scope);
  const key = names.filter(Boolean).map((name) => place === "preview" ? `preview:${name}` : name).join("\n");
  return useCallback4((el) => {
    if (!el || !spots || !key) return void 0;
    const offs = key.split("\n").map((name) => spots.add(name, { el, around: folds, at: dom, own: place === "page", land }));
    return () => {
      for (const off of offs) off();
    };
  }, [spots, key, folds, dom, place, land]);
}
function useLanding(names, opts) {
  const [landing, land] = useState5(null);
  const ref = useSpot(names, { ...opts, land });
  useLayoutEffect(() => {
    if (!landing) return;
    landing.el.focus({ preventScroll: true });
    if (landing.pass) landing.el.blur();
  }, [landing]);
  return {
    ref,
    tabIndex: landing ? -1 : void 0,
    onBlur: landing ? (e) => {
      if (e.target === e.currentTarget) land(null);
    } : void 0
  };
}
function focusOn({ el, land }, { pass = false } = {}) {
  if (land) {
    land({ el, pass });
    return;
  }
  el.focus({ preventScroll: true });
  if (pass) el.blur();
}

// src/ui/Acts.jsx
import { jsx as jsx7, jsxs as jsxs5 } from "react/jsx-runtime";
function Acts({ view, how }) {
  const { openPanel } = useContext9(OpenThreadContext);
  const preview = useContext9(PreviewedContext);
  const { target, name, comments, outcome, questions, waiting, fresh } = view;
  const anchor = useSpot([`bubble:${target}`]);
  if (!view.known || preview && target.startsWith("at:")) return null;
  const total = comments + (outcome && !comments ? 1 : 0) + questions;
  const parts = [];
  if (comments) parts.push("your comment");
  if (outcome) parts.push("the outcome");
  if (questions) parts.push(`${questions} question${questions === 1 ? "" : "s"}${waiting ? ` (${waiting} waiting)` : ""}`);
  if (fresh) parts.push(`${fresh} new`);
  return (
    // a press here is for the panel it opens, which a press elsewhere closes (Panel.jsx)
    /* @__PURE__ */ jsx7("span", { className: `ia-acts ia-${how}`, "data-target": target, onPointerDown: (e) => e.stopPropagation(), children: /* @__PURE__ */ jsxs5(
      "button",
      {
        type: "button",
        ref: anchor,
        className: `ia-bubble ia-mark${total ? " ia-has" : ""}${fresh ? " ia-new" : ""}`,
        "aria-haspopup": "dialog",
        "aria-label": total ? `Show ${parts.join(", ")} on ${name}` : `Ask or comment on ${name}`,
        title: total ? void 0 : "Ask or comment",
        onClick: (e) => {
          e.preventDefault();
          openPanel(target, e.currentTarget, preview);
        },
        children: [
          /* @__PURE__ */ jsx7(Icon, { name: "comment", size: 15 }),
          total ? /* @__PURE__ */ jsx7("span", { className: "ia-count", children: String(total) }) : null,
          fresh ? /* @__PURE__ */ jsx7("span", { className: "ia-new-tag", children: "new" }) : null
        ]
      }
    ) })
  );
}

// src/ui/ItemState.jsx
import { useContext as useContext10 } from "react";
import { Fragment as Fragment4, jsx as jsx8, jsxs as jsxs6 } from "react/jsx-runtime";
var useSelection = () => useContext10(ReviewContext)?.selection ?? null;
var useStateOf = (target) => {
  const selection = useSelection();
  return selection?.targets[target]?.state;
};
function StateIcon({ state }) {
  return /* @__PURE__ */ jsxs6(Fragment4, { children: [
    /* @__PURE__ */ jsx8(Icon, { name: state, size: 15 }),
    /* @__PURE__ */ jsx8("span", { className: "doc-sr-only", children: STATE_LABEL[state] })
  ] });
}
var CardState = ({ state }) => /* @__PURE__ */ jsx8("span", { className: "doc-state doc-card-state", "data-state": state, title: STATE_LABEL[state], children: /* @__PURE__ */ jsx8(StateIcon, { state }) });
var leftText = ({ left }) => left ? `${left} left to decide` : "All decided";
function LeftToDecide() {
  const selection = useSelection();
  return /* @__PURE__ */ jsx8("span", { className: "doc-left", "data-left-count": "", "data-done": selection && !selection.left ? "" : void 0, children: selection && /* @__PURE__ */ jsxs6(Fragment4, { children: [
    selection.left ? null : /* @__PURE__ */ jsx8(Icon, { name: "decided" }),
    leftText(selection)
  ] }) });
}
function OpenCount({ count, targets }) {
  const selection = useSelection();
  const { open, total } = selection && targets.length ? selection.count(targets) : {};
  return /* @__PURE__ */ jsx8("span", { className: "doc-list-count", "data-open-count": targets.length ? "" : void 0, children: total === void 0 ? String(count) : open ? `${open} of ${total} left` : /* @__PURE__ */ jsxs6(Fragment4, { children: [
    /* @__PURE__ */ jsx8(Icon, { name: "decided" }),
    " all decided"
  ] }) });
}
function SummaryLive() {
  const { targets, one, many } = useDocument().summaryLive;
  const selection = useSelection();
  const open = selection ? selection.count(targets).open : 0;
  return /* @__PURE__ */ jsx8("p", { className: "summary-live", "data-live-left": "", hidden: !open, children: open ? (open === 1 ? one : many).replace("{n}", String(open)) : null });
}

// src/ui/item-view.mjs
var isDecision = (target) => /^(note|finding):/.test(target);
function viewOf(review, target) {
  const { index, selection, ratings, fails } = review;
  const answer = index.answer(target);
  const questions = index.questions(target);
  const { state, level, needsCases, listId, because = null, specialist = null, unanswered = false, specialists = 0 } = selection.get(target);
  const rating = ratings[target];
  const outcomeNew = index.outcomeNew(target);
  return {
    target,
    known: index.known(target),
    // whether there is, or was, something to decide on it: it gets a state icon, and fades once decided
    asks: Boolean(selection.targets[target]) && (isDecision(target) || needsCases),
    name: index.label(target),
    answer,
    state,
    level,
    listId,
    because,
    specialist,
    unanswered,
    specialists,
    ignored: index.ignored(target),
    // why a decision on record for a finding isn't used
    done: Boolean(selection.targets[target]?.done),
    // nothing in it is open, so Hide approved leaves it out
    rated: Boolean(rating),
    rating: rating ? rating.level : null,
    holds: rating?.holds ?? null,
    // why a finding's level doesn't let it go ahead
    ratedBefore: Boolean(rating?.outdated),
    // rated Skip, and its words changed since
    page: rating ? rating.page : null,
    // the level the rating gives it on the page, over the document's
    comments: answer && answer.comment ? 1 : 0,
    outcome: Boolean(answer && answer.outcomeTree),
    outcomeNew,
    questions: questions.length,
    waiting: questions.filter((q) => q.status !== "answered").length,
    fresh: questions.filter(index.isNew).length + (outcomeNew ? 1 : 0),
    fail: fails[target] ?? null
  };
}
function sameView(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return Object.keys(a).every((k) => Object.is(a[k], b[k]));
}
function caseMark(view) {
  const a = view && view.answer;
  if (reviewedNow(a)) return null;
  return a && a.casesChanged ? " · changed since checked" : " · unchecked";
}

// src/ui/LevelPill.jsx
import { useContext as useContext11, useId } from "react";
import { jsx as jsx9, jsxs as jsxs7 } from "react/jsx-runtime";
var LABEL = { review: "Look", maybe: "Maybe", skip: "Skip" };
var levelText = (level) => LABEL[level] || level;
function PillButton({ target, mark, className, title, spot = null, children, ...rest }) {
  const { togglePill } = useContext11(ActionsContext);
  const key = useId();
  const open = useContext11(OpenPillContext)?.key === key;
  const ref = useSpot([spot]);
  return /* @__PURE__ */ jsx9(
    "button",
    {
      type: "button",
      ref,
      className,
      "aria-haspopup": "dialog",
      "aria-expanded": open,
      title,
      onClick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        togglePill({ key, id: target, el: e.currentTarget, mark });
      },
      ...rest,
      children
    }
  );
}
function LevelPill({ target, level, outdated = false }) {
  const says = `${levelText(level)}${outdated ? ", rating out of date" : ""}`;
  return /* @__PURE__ */ jsxs7(PillButton, { target, spot: `pill:${target}`, className: "rv-att-pill", "data-level": level || "", title: `Attention: ${says}. Click for why.`, children: [
    /* @__PURE__ */ jsx9(Icon, { name: level === "skip" ? "skip" : "review", size: 13 }),
    /* @__PURE__ */ jsx9("span", { children: levelText(level) ? says : "?" }),
    /* @__PURE__ */ jsx9(Icon, { name: "info", size: 12, className: "rv-icon rv-att-info" })
  ] });
}
function LevelMark({ mark, view, about }) {
  if (!view?.target) return /* @__PURE__ */ jsx9("span", { className: "doc-level-mark", "data-level-mark": "", children: mark });
  if (view.rated) return null;
  return /* @__PURE__ */ jsx9(PillButton, { target: about ?? view.target, mark, className: "doc-level-mark rv-att-mark", "data-level-mark": "", title: `Attention: ${mark}. Click for why.`, children: mark });
}

// src/ui/NoteControls.jsx
import { useActionState, useCallback as useCallback6, useContext as useContext15, useEffect as useEffect4, useEffectEvent as useEffectEvent3, useId as useId2, useMemo as useMemo5, useRef as useRef4, useState as useState6 } from "react";

// src/doc/Fold.jsx
import { useCallback as useCallback5, useContext as useContext12, useEffectEvent as useEffectEvent2, useLayoutEffect as useLayoutEffect2, useMemo as useMemo4, useRef as useRef3 } from "react";
import { jsx as jsx10 } from "react/jsx-runtime";
function useFold(kind, { drawn = false, high = false } = {}) {
  const id = foldId(useContext12(ScopeContext), kind);
  const view = useContext12(ViewContext);
  const folds = useContext12(FoldsContext);
  const { setFold } = useContext12(FoldActionsContext);
  return { id, open: folds[id]?.open ?? openInView(kind, view, { drawn, high }), set: (open) => setFold(id, open) };
}
function Details({ fold, children, ...props }) {
  const { id, open, set } = fold;
  const ref = useRef3(null);
  const outside = useContext12(AroundContext);
  const around = useMemo4(() => [...outside, { id, open }], [outside, id, open]);
  const spot = useSpot([`fold:${id}`], { around });
  const hold = useCallback5((el) => {
    ref.current = el;
    return spot(el);
  }, [spot]);
  const takeUp = useEffectEvent2(() => {
    if (ref.current.open !== open) set(ref.current.open);
  });
  useLayoutEffect2(() => takeUp(), []);
  return /* @__PURE__ */ jsx10(
    "details",
    {
      ...props,
      ref: hold,
      open,
      suppressHydrationWarning: true,
      onToggle: (e) => {
        if (e.target === e.currentTarget && e.currentTarget.open !== open) set(e.currentTarget.open);
      },
      children: /* @__PURE__ */ jsx10(AroundContext.Provider, { value: around, children })
    }
  );
}
function Fold({ kind, drawn, high, ...props }) {
  return /* @__PURE__ */ jsx10(Details, { fold: useFold(kind, { drawn, high }), ...props });
}

// src/live/keys.mjs
function isSendKey(e, single) {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229 || e.repeat) return false;
  return Boolean(single || e.ctrlKey || e.metaKey);
}
function keyHint(single, verb, platform = typeof navigator !== "undefined" && navigator.platform || "") {
  const mod = /Mac|iPhone|iPad/.test(platform) ? "Cmd" : "Ctrl";
  return `${single ? "Enter" : `${mod}+Enter`} to ${verb}`;
}

// src/live/live-context.mjs
import { createContext as createContext2, useContext as useContext13 } from "react";

// src/live/connection.mjs
var initial = { status: "connected", since: null, recovered: false };
var noticeInitial = { content: null, build: null, dismissed: false };

// src/live/live-context.mjs
var LiveContext = createContext2({
  connection: initial,
  notice: noticeInitial,
  unreadable: false,
  pageVersion: null,
  dismiss() {
  },
  reload() {
  }
});
var useLive = () => useContext13(LiveContext);

// src/ui/NoteControls.jsx
import { Square, SquareCheckBig, SquareMinus } from "lucide-react";

// src/ui/drafts.jsx
import { useContext as useContext14 } from "react";
import { jsx as jsx11, jsxs as jsxs8 } from "react/jsx-runtime";
var asKept = (s) => (s || "").replace(/\r\n?/g, "\n").trim();
var typed = (text, base = null, about = null) => (was) => ({ text, base: was ? was.base : base, sent: was?.sent ?? [], about: was ? was.about : about });
var dropped = () => null;
function sameField(key) {
  const [, panel] = /^ia:(note:.*)\|comment$/.exec(key) ?? [];
  const [, overrule] = /^(note:.*)\|overrule$/.exec(key) ?? [];
  return panel ? [key, `${panel}|overrule`] : overrule ? [key, `ia:${overrule}|comment`] : [key];
}
var each = (f) => (drafts, key, text) => {
  for (const k of sameField(key)) drafts.change(k, (d) => d && f(d, text, k === key));
};
var notOnItsWay = (d, text) => {
  const i = d.sent.indexOf(text);
  return i < 0 ? d.sent : d.sent.toSpliced(i, 1);
};
var onItsWay = each((d, text) => ({ ...d, sent: [...d.sent, text] }));
var notSaved = each((d, text) => ({ ...d, sent: notOnItsWay(d, text) }));
var nowSaved = each((d, text, own) => {
  const sent = notOnItsWay(d, text);
  const nothing2 = d.text === text || d.base == null && !d.text;
  return own && nothing2 && !sent.length ? null : { ...d, base: d.base == null ? null : text, sent };
});
var isNewer = (d, saved) => Boolean(d) && d.base != null && ![d.base, d.text, ...d.sent].some((x) => asKept(x) === asKept(saved));
function useDraft(key, saved = null, { fresh = saved == null, about } = {}) {
  const drafts = useContext14(DraftsContext);
  const d = drafts.useDraftOf(key);
  const now = saved ?? "";
  return {
    draft: d ? d.text : null,
    text: d ? d.text : fresh ? "" : now,
    sending: Boolean(d?.sent.includes(d.text)),
    newer: saved != null && isNewer(d, now) ? now : null,
    type(text) {
      const none = fresh ? !text : text === now;
      drafts.change(key, (was) => none && !was?.sent.length ? null : typed(text, saved, was ? null : about?.())(was));
    },
    takeSaved() {
      if (fresh) drafts.change(key, (was) => ({ ...was, text: now, base: now }));
      else drafts.change(key, dropped);
    },
    keepMine: () => drafts.change(key, (was) => was && { ...was, base: now })
  };
}
var CHOOSE_FIRST = "Choose between the saved text and yours first";
function NewerSaved({ box, button = "rv-btn rv-small" }) {
  if (box.newer == null) return null;
  return /* @__PURE__ */ jsxs8("div", { className: "rv-newer", role: "alert", children: [
    /* @__PURE__ */ jsx11("p", { children: box.newer ? "Something newer was saved here since you started typing:" : "What was saved here was removed since you started typing." }),
    box.newer && /* @__PURE__ */ jsx11("blockquote", { children: box.newer }),
    /* @__PURE__ */ jsxs8("p", { children: [
      /* @__PURE__ */ jsx11("button", { type: "button", className: button, onClick: box.takeSaved, children: box.newer ? "Use the saved text" : "Remove mine too" }),
      " ",
      /* @__PURE__ */ jsx11("button", { type: "button", className: button, onClick: box.keepMine, children: "Keep mine" })
    ] })
  ] });
}

// src/ui/NoteControls.jsx
import { jsx as jsx12, jsxs as jsxs9 } from "react/jsx-runtime";
var changedText = (a) => a.casesChanged === "unrecorded" ? "Marked checked before the page recorded what was read. Read the cases again, then tick the box." : "Changed since you marked the cases checked. Read them again, then tick the box.";
var FINISHED = { moot: "Moot: nothing to decide", fixed: "Fixed: nothing to decide", logged: "Left as it is and logged: nothing to decide" };
var finishedState = (view) => view?.target?.startsWith("finding:") && FINISHED[view.state] ? view.state : void 0;
var WAITS = {
  broken: "The findings can’t all be read, so nothing goes ahead. ",
  "handed-back": "Handed back to you. ",
  before: "You dismissed this before, in an earlier wording. ",
  unrated: "Not rated yet. ",
  approval: "A specialist’s decision needs your approval. ",
  undecided: "The specialist couldn’t decide. "
};
function findingText(a, { because, listId, specialist, unanswered, ignored, holds }) {
  const by = `the ${specialist ? `${specialist} ` : ""}specialist`;
  const says = {
    dismissed: "Dismissed",
    agreed: "Agreed",
    list: "Agreed with the list",
    ...FINISHED,
    specialist: `Waits for ${by}, not for you`,
    decided: `Decided by ${by}: goes ahead unless you dismiss it`,
    skip: "Rated Skip: goes ahead unless you dismiss it",
    maybe: "Rated Maybe: goes ahead unless you dismiss it",
    comment: "Your comment has no answer yet. Nothing is done here until it has, and there’s nothing for you to do",
    question: "Your question has no answer yet. Nothing is done here until it has, and there’s nothing for you to do"
  }[because];
  const unused = ignored && !["approval", "dismissed", "fixed", "moot", "logged"].includes(because) ? `. A decision on record isn’t used: ${ignored}` : "";
  if (says) return `${says}${FINISHED[because] && unanswered ? ". What you wrote has no answer yet" : ""}${unused}`;
  const lost = (what) => a.outdated?.includes(`unrecorded:${what}`);
  const again = !a.outdated?.includes("outcome") || !FINISHED[a.status] ? "" : lost("outcome") ? `The outcome below was ${UNRECORDED}. ` : "Found again since the outcome below. ";
  const why = because === "before" && lost("verdict") ? `You dismissed this, but that was ${UNRECORDED}. ` : because === "doubt" ? `Waits for you: ${holds}. ` : WAITS[because] ?? "";
  return `${again}${why}${listId ? "Agreed when you approve the list" : "Not decided"}${unused}`;
}
function said({ box, saved, fresh, sending, result, landed, fail }) {
  if (box.draft != null ? box.sending : sending) return "Saving…";
  if (result?.error && fail) return box.text === result.text ? `Not saved: ${result.error}.` : "";
  return landed != null && box.draft == null && (fresh || asKept(saved) === asKept(landed)) ? "Saved" : "";
}
function TextBox({ view, label, button, change, check = () => "", onSaved, savedIn = null, about, single = false, fresh = false, draft, className = "", answer = false, spot = null, opened = false }) {
  const off = useContext15(OffContext);
  const { save } = useContext15(ActionsContext);
  const drafts = useContext15(DraftsContext);
  const id = `rv-${useId2()}`;
  const saved = savedIn ? savedIn(view.answer ?? {}) ?? "" : null;
  const box = useDraft(draft, saved, { fresh, about: () => `${about} ${view.name}` });
  const spotted = useSpot([spot]);
  const el = useRef4(null);
  const ref = useMemo5(() => (n) => {
    el.current = n;
    return spotted(n);
  }, [spotted]);
  const start = useEffectEvent3(() => {
    if (!opened) return;
    el.current.focus({ preventScroll: true });
    el.current.setSelectionRange(el.current.value.length, el.current.value.length);
  });
  useEffect4(() => start(), []);
  const [inUse, setInUse] = useState6(false);
  const [caughtUp, setCaughtUp] = useState6(box.text);
  useEffect4(() => {
    const t = setTimeout(() => setCaughtUp(box.text), 200);
    return () => clearTimeout(t);
  }, [box.text]);
  const [refused, setRefused] = useState6("");
  const [landed, setLanded] = useState6(null);
  const done = (text) => {
    setLanded(text);
    onSaved?.();
  };
  const [result, send, sending] = useActionState(async (_was, text) => {
    const error = await save(view.target, null, { box: { draft, text, change, check, savedIn, onSaved: done, asFilled: !drafts.now(draft) } });
    return { text, error };
  }, null);
  const action = useCallback6(() => send(drafts.now(draft)?.text ?? (fresh ? "" : saved ?? "")), [send, drafts, draft, fresh, saved]);
  const onSubmit = (e) => {
    const why = off || (box.newer != null ? CHOOSE_FIRST : check(box.text));
    setRefused(why);
    if (why || (box.draft != null ? box.sending : sending)) e.preventDefault();
    else onItsWay(drafts, draft, box.text);
  };
  const Box2 = single ? "input" : "textarea";
  return /* @__PURE__ */ jsxs9("form", { className: `rv-field${className ? ` ${className}` : ""}`, onSubmit, action, children: [
    /* @__PURE__ */ jsx12("label", { htmlFor: id, children: label }),
    /* @__PURE__ */ jsx12(
      Box2,
      {
        id,
        className: "rv-text",
        ref,
        type: single ? "text" : void 0,
        rows: single ? void 0 : 3,
        value: inUse || box.draft == null ? box.text : caughtUp,
        onFocus: () => setInUse(true),
        onBlur: () => {
          setInUse(false);
          setCaughtUp(box.text);
        },
        "data-rv-answer": answer ? "" : void 0,
        onChange: (e) => {
          setInUse(true);
          box.type(e.target.value);
          setRefused("");
        },
        onKeyDown: (e) => {
          if (!isSendKey(e, single)) return;
          e.preventDefault();
          e.currentTarget.form.requestSubmit();
        }
      }
    ),
    /* @__PURE__ */ jsx12(NewerSaved, { box }),
    /* @__PURE__ */ jsxs9("div", { className: "rv-row", children: [
      /* @__PURE__ */ jsx12("button", { type: "submit", className: "rv-btn", disabled: off ? true : void 0, title: off || void 0, children: button }),
      /* @__PURE__ */ jsx12("span", { className: "rv-status", "aria-live": "polite", children: refused || said({ box, saved, fresh, sending, result, landed, fail: view.fail }) }),
      /* @__PURE__ */ jsx12("span", { className: "rv-hint", children: keyHint(single, /^Send/.test(button) ? "send" : "save") })
    ] })
  ] });
}
function Wrap({ view, cls: cls2, children }) {
  const { target: id, fail } = view;
  const { retry } = useContext15(ActionsContext);
  const { reload } = useLive();
  const box = fail?.opts.box;
  const typed2 = useDraft(box?.draft ?? null, box?.savedIn ? box.savedIn(view.answer ?? {}) ?? "" : null);
  const refused = typed2.newer != null ? CHOOSE_FIRST : typed2.draft != null && box?.check?.(typed2.text) || "";
  return /* @__PURE__ */ jsxs9("div", { className: `rv ${cls2}`, "data-rv": id, children: [
    children,
    fail ? /* @__PURE__ */ jsxs9("p", { className: "rv-fail", role: "alert", children: [
      /* @__PURE__ */ jsx12("span", { children: `Not saved: ${fail.message}. What you entered is kept. ` }),
      fail.reload ? /* @__PURE__ */ jsx12("button", { type: "button", className: "rv-btn rv-small", onClick: () => reload(), children: "Reload" }) : /* @__PURE__ */ jsx12("button", { type: "button", className: "rv-btn rv-small", disabled: Boolean(refused), title: refused || void 0, onClick: () => retry(id, fail), children: "Retry" })
    ] }) : null
  ] });
}
function Sender({ why = "", title, ...props }) {
  const off = useContext15(OffContext) || why;
  return /* @__PURE__ */ jsx12("button", { type: "button", className: "rv-btn", disabled: off ? true : void 0, title: off || title, ...props });
}
function NoteBox({ view, answerable }) {
  const { save, judge } = useContext15(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  const reworded = view.because === "reworded";
  const verdictNow = reworded ? null : a.verdict;
  const [asking, setAsking] = useState6(false);
  const drafts = useContext15(DraftsContext);
  const draft = `${id}|overrule`;
  const typing = Boolean(drafts.useDraftOf(draft));
  const open = asking || typing;
  const overrule = useRef4(null);
  const close = () => {
    if (document.activeElement?.closest("[data-rv-overrule]")) overrule.current?.focus({ preventScroll: true });
    setAsking(false);
  };
  if (answerable) {
    return /* @__PURE__ */ jsx12(Wrap, { view, cls: "rv-note", children: /* @__PURE__ */ jsx12(TextBox, { view, label: "Your answer", button: "Save answer", answer: true, about: "Your answer to", spot: `answer:${id}`, savedIn: (x) => x.answer, draft: `${id}|answer`, change: (answer) => ({ answer }) }) });
  }
  const verdict = (v) => {
    const same = verdictNow === v;
    setAsking(false);
    if (v === "accept" && !same) judge(id, v);
    else save(id, { verdict: same ? "" : v });
  };
  const ahead = goesAhead(view.state);
  const overruled = verdictNow === "overrule";
  return /* @__PURE__ */ jsxs9(Wrap, { view, cls: "rv-note", children: [
    ahead ? /* @__PURE__ */ jsxs9("p", { className: "rv-skip", "data-rv-skip": "", children: [
      STATE_LABEL[view.state],
      ": ",
      view.specialist === null ? "goes ahead as chosen unless you overrule it" : `waits for the ${view.specialist ? `${view.specialist} ` : ""}specialist, not for you`
    ] }) : null,
    /* @__PURE__ */ jsxs9("div", { className: "rv-row", role: "group", "aria-label": "Verdict", children: [
      /* @__PURE__ */ jsx12(Sender, { "data-verdict": "accept", "aria-pressed": String(verdictNow === "accept"), onClick: () => verdict("accept"), children: "Accept" }),
      /* @__PURE__ */ jsx12(Sender, { ref: overrule, "data-verdict": "overrule", "aria-pressed": String(overruled), "aria-expanded": String(open), onClick: () => setAsking(true), children: "Overrule" }),
      /* @__PURE__ */ jsx12("span", { className: "rv-state", "data-rv-state": "", "aria-live": "polite", children: reworded ? "Changed since you accepted it: accept it again, or overrule it" : a.verdict === "accept" ? "Accepted" : a.verdict === "overrule" ? "Overruled" : "Not decided" })
    ] }),
    open ? /* @__PURE__ */ jsxs9("div", { className: "rv-overrule", "data-rv-overrule": "", children: [
      /* @__PURE__ */ jsx12(
        TextBox,
        {
          view,
          label: overruled ? "What to do instead" : "To overrule, say what to do instead",
          button: overruled ? "Save" : "Overrule",
          about: "What to do instead of",
          savedIn: (x) => x.comment,
          draft,
          check: (text) => text.trim() ? "" : "Say what to do instead first: an overrule needs it.",
          change: (text) => ({ verdict: "overrule", comment: text.trim() }),
          onSaved: close,
          opened: asking
        }
      ),
      /* @__PURE__ */ jsx12("button", { type: "button", className: "rv-btn rv-small", onClick: () => {
        drafts.change(draft, dropped);
        close();
      }, children: "Cancel" })
    ] }) : overruled ? /* @__PURE__ */ jsxs9("div", { className: "rv-instead", "data-rv-instead": "", children: [
      a.comment ? /* @__PURE__ */ jsx12("blockquote", { children: a.comment }) : /* @__PURE__ */ jsx12("p", { children: "Nothing said yet about what to do instead." }),
      /* @__PURE__ */ jsxs9("div", { className: "rv-row", children: [
        /* @__PURE__ */ jsx12("button", { type: "button", className: "rv-btn rv-small", onClick: () => setAsking(true), children: a.comment ? "Edit" : "Say what" }),
        /* @__PURE__ */ jsx12(Sender, { className: "rv-btn rv-small", onClick: () => verdict("overrule"), children: "Take back overrule" })
      ] })
    ] }) : null
  ] });
}
function FindingBox({ view }) {
  const { judge } = useContext15(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  const dismissed = view.because === "dismissed";
  return /* @__PURE__ */ jsx12(Wrap, { view, cls: "rv-finding", children: /* @__PURE__ */ jsxs9("div", { className: "rv-row", role: "group", "aria-label": "Finding", children: [
    /* @__PURE__ */ jsx12(Sender, { why: view.state === "moot" ? "Moot: there is nothing to dismiss" : "", title: view.state === "fixed" ? "Not a problem after all: the fix is taken back" : void 0, "data-verdict": "overrule", "aria-pressed": String(dismissed), onClick: () => judge(id, dismissed ? "" : "overrule"), children: "Dismiss" }),
    /* @__PURE__ */ jsx12("span", { className: "rv-state", "data-rv-state": "", "aria-live": "polite", children: findingText(a, view) })
  ] }) });
}
var when = (iso) => {
  const t = iso ? new Date(iso) : null;
  if (!t || Number.isNaN(t.getTime())) return "";
  return ` ${new Intl.DateTimeFormat(void 0, { dateStyle: "medium", timeStyle: "short" }).format(t)}`;
};
var findings = (n) => `${n} finding${n === 1 ? "" : "s"}`;
function approval(a, { state, specialists }, withSpecialist) {
  const accepted2 = a.verdict === "accept";
  const missed = (a.outdated ?? []).filter((x) => !x.startsWith("unrecorded:") && !withSpecialist(x)).length;
  const others = specialists ? ` ${findings(specialists)} ${specialists === 1 ? "is" : "are"} with a specialist, so not yours to approve.` : "";
  if (accepted2 && state !== "open") {
    return { box: "true", said: `Approved${when(a.verdictAt)}, covering the findings listed then. A finding added or changed later needs a new approval.${others}` };
  }
  if (accepted2 && a.outdated?.includes("unrecorded:verdict")) return { box: "mixed", said: `Approved, but that was ${UNRECORDED}: tick it to approve the list as it is now, or take the approval back.` };
  if (accepted2) return { box: "mixed", said: `Approved${when(a.verdictAt)}, but ${missed ? `${findings(missed)} came or changed since and ${missed === 1 ? "isn’t" : "aren’t"}` : "what came or changed since isn’t"} covered: tick it to approve the list as it is now, or take the approval back.${others}` };
  if (state !== "open") return { box: "false", said: `Not approved. Nothing here waits for you.${others}` };
  return { box: "false", said: "Not approved yet. Ticking it agrees with every finding here you haven’t dismissed." };
}
var BOX = { true: SquareCheckBig, mixed: SquareMinus, false: Square };
function ApproveBox({ view }) {
  const { judge } = useContext15(ActionsContext);
  const off = useContext15(OffContext);
  const review = useContext15(ReviewContext);
  const { target: id } = view;
  const a = view.answer || {};
  const { box, said: said2 } = approval(a, view, (finding) => review?.selection.get(`finding:${finding}`).state === "specialist");
  const Icon2 = BOX[box];
  const saidId = useId2();
  return /* @__PURE__ */ jsx12(Wrap, { view, cls: "rv-approve", children: /* @__PURE__ */ jsxs9("div", { className: "rv-approve-row", children: [
    /* @__PURE__ */ jsxs9(
      "button",
      {
        type: "button",
        role: "checkbox",
        className: "rv-approve-box",
        "data-verdict": "accept",
        "aria-checked": box,
        "aria-describedby": saidId,
        disabled: off ? true : void 0,
        title: off || void 0,
        onClick: () => judge(id, box === "true" ? "" : "accept"),
        children: [
          /* @__PURE__ */ jsx12(Icon2, { "aria-hidden": "true", focusable: "false", className: "rv-approve-icon" }),
          /* @__PURE__ */ jsxs9("span", { className: "rv-approve-label", children: [
            "List approved: ",
            /* @__PURE__ */ jsx12("span", { className: "rv-approve-what", children: "every finding not dismissed is agreed" })
          ] })
        ]
      }
    ),
    /* @__PURE__ */ jsx12("span", { className: "rv-state rv-approve-said", id: saidId, "data-rv-state": "", "aria-live": "polite", children: said2 }),
    box === "mixed" ? /* @__PURE__ */ jsx12(Sender, { className: "rv-btn rv-small", "data-take-back": "", onClick: () => judge(id, ""), children: "Take back approval" }) : null
  ] }) });
}
function ReqBox({ view }) {
  const { save, tickCases } = useContext15(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  const high = view.level === "high";
  const off = useContext15(OffContext);
  const add = (text) => ({ missing: missing2 }) => ({ missing: missing2?.includes(text) ? missing2 : [...missing2 ?? [], text] });
  const remove = (i, text) => save(id, ({ missing: missing2 }) => {
    const list = (missing2 ?? []).slice();
    const at = list[i] === text ? i : list.indexOf(text);
    if (at >= 0) list.splice(at, 1);
    return { missing: list };
  });
  const missing = (a.missing || []).map((m, i) => /* @__PURE__ */ jsxs9("li", { children: [
    /* @__PURE__ */ jsx12("span", { children: m }),
    " ",
    /* @__PURE__ */ jsx12(Sender, { className: "rv-btn rv-small", "aria-label": `Remove missing case: ${m}`, onClick: () => remove(i, m), children: "remove" })
  ] }, `${i}:${m}`));
  const changed = /* @__PURE__ */ jsx12("p", { className: "rv-changed", "data-rv-changed": "", hidden: !a.casesChanged, children: changedText(a) });
  if (!high) {
    return /* @__PURE__ */ jsxs9(Wrap, { view, cls: "rv-req rv-req-routine", children: [
      /* @__PURE__ */ jsx12("p", { className: "rv-reviewed", "data-rv-reviewed": "", hidden: !reviewedNow(a), children: "Cases checked" }),
      changed,
      /* @__PURE__ */ jsx12("ul", { className: "rv-missing", "data-rv-missing": "", "aria-label": "Missing cases", children: missing })
    ] });
  }
  return /* @__PURE__ */ jsxs9(Wrap, { view, cls: "rv-req", children: [
    /* @__PURE__ */ jsx12("div", { className: "rv-row", children: /* @__PURE__ */ jsxs9("label", { className: "rv-check", children: [
      /* @__PURE__ */ jsx12(
        "input",
        {
          type: "checkbox",
          "data-rv-cases": "",
          checked: reviewedNow(a),
          disabled: off ? true : void 0,
          title: off || void 0,
          onChange: (e) => tickCases(id, e.target.checked)
        }
      ),
      "Cases checked"
    ] }) }),
    changed,
    /* @__PURE__ */ jsx12("ul", { className: "rv-missing", "data-rv-missing": "", children: missing }),
    /* @__PURE__ */ jsxs9(Fold, { kind: "missing", className: "rv-more", children: [
      /* @__PURE__ */ jsx12("summary", { children: "add a missing case" }),
      /* @__PURE__ */ jsx12(
        TextBox,
        {
          view,
          label: "Add a missing case",
          button: "Add",
          single: true,
          fresh: true,
          about: "A missing case of",
          className: "rv-add-case",
          draft: `${id}|missing`,
          check: (text) => text.trim() ? "" : "Say what the case is first",
          change: (text) => add(text.trim())
        }
      )
    ] })
  ] });
}

// src/ui/Marks.jsx
import { Fragment as Fragment6, useEffect as useEffect5, useEffectEvent as useEffectEvent4, useRef as useRef5, useState as useState7 } from "react";

// src/ui/Refs.jsx
import { createContext as createContext3, Fragment as Fragment5, memo as memo3, useContext as useContext16, useMemo as useMemo6 } from "react";

// src/ui/git-refs.mjs
var BEFORE = "(?<![\\w/@#-]|(?<!\\.)\\.)";
var AFTER = "(?![\\w/-])";
var SOME = "(?:ORIG_)?HEAD(?:[~^]\\d*)+|ORIG_HEAD|v\\d+(?:\\.\\d+)+|[0-9a-f]{7,40}";
var ANYWHERE = new RegExp(`${BEFORE}(?:${SOME})${AFTER}`, "g");
var COMPARED = new RegExp(`${BEFORE}(?:${SOME}|HEAD)${AFTER}`, "g");
var reOf = (compared) => compared ? COMPARED : ANYWHERE;
function refsIn(text, compared = false) {
  return (text.match(reOf(compared)) || []).filter((r) => !/^[0-9]+$/.test(r));
}
function segments(text, compared, commitOf) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(reOf(compared))) {
    if (!commitOf(m[0])) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push({ ref: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// src/ui/Refs.jsx
import { jsx as jsx13 } from "react/jsx-runtime";
var CommitsContext = createContext3(null);
var marked = (text, { commitOf, CommitRef, compared = false, control = false }) => segments(text, compared, commitOf).map((p, i) => typeof p === "string" ? p : /* @__PURE__ */ jsx13(CommitRef, { name: p.ref, commit: commitOf(p.ref), control }, i));
function Marked({ text, refs, compared, control }) {
  const { useCommits, CommitRef } = useContext16(CommitsContext);
  return marked(text, { commitOf: useCommits(refs), CommitRef, compared, control });
}
var Refs = memo3(function Refs2({ text, compared = false, control = false }) {
  const served = useContext16(CommitsContext);
  const s = text == null ? "" : String(text);
  if (!served) return s;
  const refs = refsIn(s, compared).join(",");
  return refs ? /* @__PURE__ */ jsx13(Marked, { text: s, refs, compared, control }) : s;
});
var drawTokens = (tokens, draw) => tokens.map((token, i) => {
  if (typeof token === "string") return /* @__PURE__ */ jsx13(Fragment5, { children: draw(token) }, i);
  if (!Array.isArray(token)) return /* @__PURE__ */ jsx13(ItemLink, { to: token.to, children: token.text }, i);
  const [className, ...inside] = token;
  return /* @__PURE__ */ jsx13("span", { className, children: drawTokens(inside, draw) }, i);
});
var asText = (text) => text;
var CodeLines = ({ lines, draw = asText }) => /* @__PURE__ */ jsx13("code", { children: lines.map(({ tokens, indent, mark }, i) => /* @__PURE__ */ jsx13("span", { className: mark ? "cl cl-mark" : "cl", style: indent ? { "--i": indent } : void 0, children: drawTokens(tokens, draw) }, i)) });
var refsInTokens = (tokens) => tokens.flatMap((t) => typeof t === "string" ? refsIn(t) : Array.isArray(t) ? refsInTokens(t.slice(1)) : []);
function MarkedCode({ lines, refs }) {
  const { useCommits, CommitRef } = useContext16(CommitsContext);
  const commitOf = useCommits(refs);
  return /* @__PURE__ */ jsx13(CodeLines, { lines, draw: (text) => marked(text, { commitOf, CommitRef }) });
}
var Code = memo3(function Code2({ lines }) {
  const served = useContext16(CommitsContext);
  const refs = useMemo6(() => served ? lines.flatMap((l) => refsInTokens(l.tokens)).join(",") : "", [served, lines]);
  return refs ? /* @__PURE__ */ jsx13(MarkedCode, { lines, refs }) : /* @__PURE__ */ jsx13(CodeLines, { lines });
});

// src/ui/Marks.jsx
import { Fragment as Fragment7, jsx as jsx14, jsxs as jsxs10 } from "react/jsx-runtime";
var SYMBOL = { added: "+", changed: "•", removed: "−" };
var VERDICT = { major: "breaking", check: "check for callers" };
var VERDICT_TEXT = { major: "Breaks callers", check: "May break callers", minor: "Additive" };
function Words({ list }) {
  return /* @__PURE__ */ jsx14("span", { className: "chg-words", children: (list || []).map((w, i) => /* @__PURE__ */ jsxs10(Fragment6, { children: [
    i ? " " : null,
    w[0] === "+" ? /* @__PURE__ */ jsx14("ins", { className: "chg-ins", children: /* @__PURE__ */ jsx14(Refs, { text: w[1] }) }) : w[0] === "-" ? /* @__PURE__ */ jsx14("del", { className: "chg-del", children: /* @__PURE__ */ jsx14(Refs, { text: w[1] }) }) : /* @__PURE__ */ jsx14(Refs, { text: w[1] })
  ] }, i)) });
}
function Entries({ list }) {
  return /* @__PURE__ */ jsx14("ul", { className: "chg-sub", children: list.map((e, i) => /* @__PURE__ */ jsxs10("li", { children: [
    /* @__PURE__ */ jsx14(Refs, { text: e.t }),
    e.words ? /* @__PURE__ */ jsxs10(Fragment7, { children: [
      ": ",
      /* @__PURE__ */ jsx14(Words, { list: e.words })
    ] }) : null,
    e.sub && e.sub.length ? /* @__PURE__ */ jsx14(Entries, { list: e.sub }) : null
  ] }, i)) });
}
function Lines({ list, all }) {
  return /* @__PURE__ */ jsx14("ul", { className: "chg-lines", children: (list || []).filter((l) => all || l[0] !== "=").map((l, i) => /* @__PURE__ */ jsx14("li", { className: l[0] === "+" ? "op-add" : l[0] === "-" ? "op-del" : "op-same", children: `${l[0] === "=" ? "  " : l[0] === "+" ? "+ " : "− "}${Array.isArray(l[1]) ? `| ${l[1].join(" | ")} |` : l[1]}` }, i)) });
}
function CaseChanges({ cases }) {
  return cases.map((c, i) => /* @__PURE__ */ jsxs10("div", { className: "chg-case", children: [
    /* @__PURE__ */ jsxs10("p", { children: [
      /* @__PURE__ */ jsx14("span", { className: `chg-mark chg-mark-${c.change}`, children: SYMBOL[c.change] }),
      " ",
      c.label,
      c.oldLabel ? ` (was ${c.oldLabel})` : "",
      /* @__PURE__ */ jsx14("span", { className: "chg-why", children: ` ${c.change}` })
    ] }),
    c.description ? /* @__PURE__ */ jsx14(Words, { list: c.description }) : null,
    c.steps ? /* @__PURE__ */ jsx14(Lines, { list: c.steps, all: c.change === "changed" }) : null,
    (c.tables || []).map((t, j) => /* @__PURE__ */ jsxs10(Fragment6, { children: [
      /* @__PURE__ */ jsx14("p", { className: "chg-table", children: t.label }),
      /* @__PURE__ */ jsx14(Lines, { list: t.rows, all: true })
    ] }, j))
  ] }, i));
}
function ChangeBox({ row, open, close }) {
  const onKey = useEffectEvent4((e) => {
    if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
    e.preventDefault();
    close();
  });
  useEffect5(() => {
    if (!open) return void 0;
    const key = (e) => onKey(e);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  return /* @__PURE__ */ jsxs10("div", { className: "chg-box", hidden: !open, children: [
    /* @__PURE__ */ jsxs10("dl", { children: [
      row.breaking ? /* @__PURE__ */ jsxs10(Fragment7, { children: [
        /* @__PURE__ */ jsx14("dt", { children: "For callers" }),
        /* @__PURE__ */ jsx14("dd", { children: /* @__PURE__ */ jsx14(Refs, { text: `${VERDICT_TEXT[row.breaking.verdict]}: ${row.breaking.why}` }) })
      ] }) : null,
      (row.fields || []).map((f, i) => /* @__PURE__ */ jsxs10(Fragment6, { children: [
        /* @__PURE__ */ jsx14("dt", { children: f.label }),
        /* @__PURE__ */ jsxs10("dd", { children: [
          f.note ? /* @__PURE__ */ jsx14(Refs, { text: f.note }) : f.words ? /* @__PURE__ */ jsx14(Words, { list: f.words }) : null,
          f.sub && f.sub.length ? /* @__PURE__ */ jsx14(Entries, { list: f.sub }) : null
        ] })
      ] }, i))
    ] }),
    row.cases && row.cases.length ? /* @__PURE__ */ jsx14(CaseChanges, { cases: row.cases }) : null
  ] });
}
function Tag({ row, open, toggle, tagRef }) {
  const verdict = row.breaking && row.breaking.verdict !== "minor" ? row.breaking : null;
  return /* @__PURE__ */ jsxs10("span", { className: "chg-host", children: [
    /* @__PURE__ */ jsx14("button", { type: "button", ref: tagRef, className: `chg-tag chg-tag-${row.change}`, "aria-expanded": toggle ? open : void 0, "aria-label": `${row.change}: ${row.change === "added" ? "new since the comparison" : "what changed?"}`, title: row.change === "added" ? "New since the comparison" : "What changed?", onClick: toggle, children: `${SYMBOL[row.change]} ${row.change}` }),
    verdict ? /* @__PURE__ */ jsx14("button", { type: "button", className: `chg-tag chg-tag-${verdict.verdict}`, "aria-expanded": toggle ? open : void 0, title: verdict.why, onClick: toggle, children: VERDICT[verdict.verdict] }) : null
  ] });
}
var NO_MARK = { className: "", tag: null, box: null };
function useMark(row, as = "item") {
  const [opened, setOpened] = useState7(null);
  const tag = useRef5(null);
  const open = Boolean(row) && opened === row;
  const close = () => {
    setOpened(null);
    tag.current?.focus({ preventScroll: true });
  };
  if (!row) return NO_MARK;
  const changed = row.change === "changed";
  return {
    className: as === "block" ? ` chg-has chg-block-${row.change}` : ` chg chg-${row.change}`,
    tag: /* @__PURE__ */ jsx14(Tag, { row, open, toggle: changed ? () => setOpened(open ? null : row) : void 0, tagRef: tag }),
    box: changed ? /* @__PURE__ */ jsx14(ChangeBox, { row, open, close }) : null
  };
}

// src/ui/OutcomeBlock.jsx
import { useContext as useContext18, useEffect as useEffect6, useEffectEvent as useEffectEvent5, useRef as useRef6 } from "react";

// src/ui/ThreadView.jsx
import { createContext as createContext4, useContext as useContext17, useMemo as useMemo7 } from "react";

// src/ui/Markdown.jsx
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import { memo as memo4 } from "react";
import { Fragment as Fragment8, jsx as jsx15, jsxs as jsxs11 } from "react/jsx-runtime";
import { jsx as jsx16 } from "react/jsx-runtime";
function Link({ href = "", children }) {
  if (href.startsWith("#")) return /* @__PURE__ */ jsx16(ItemLink, { to: href.slice(1), children });
  return /^https?:/i.test(href) ? /* @__PURE__ */ jsx16("a", { href, target: "_blank", rel: "noopener noreferrer", children }) : children;
}
var Table = ({ children }) => /* @__PURE__ */ jsx16("div", { className: "md-table", children: /* @__PURE__ */ jsx16("table", { children }) });
var SpecAnnotation = ({ children }) => /* @__PURE__ */ jsx16("code", { className: "spec-annotation", children });
var components = { a: Link, table: Table, "spec-annotation": SpecAnnotation, "named-commits": ({ control = false, children }) => /* @__PURE__ */ jsx16(Refs, { text: children, control: Boolean(control) }) };
var Markdown = memo4(function Markdown2({ tree, className }) {
  return /* @__PURE__ */ jsx16("div", { className, children: tree && toJsxRuntime(tree, { Fragment: Fragment8, jsx: jsx15, jsxs: jsxs11, components }) });
});

// src/ui/thread-plan.mjs
function when2(iso, now) {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (Number.isNaN(t)) return "";
  const s = Math.max(0, ((now == null ? Date.now() : now) - t) / 1e3);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString(void 0, { month: "short", day: "numeric", year: "numeric" });
}

// src/ui/words.mjs
var wordsOf2 = (cfg) => {
  const w = cfg && cfg.words || {};
  return { agent: w.agent || "planner", work: w.work || "plan" };
};

// src/ui/ThreadView.jsx
import { Fragment as Fragment9, jsx as jsx17, jsxs as jsxs12 } from "react/jsx-runtime";
var cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
var pageWords = () => wordsOf2(typeof window !== "undefined" ? window.REVIEW_SERVER : null);
function Label({ who, iso, now, fresh }) {
  const w = when2(iso, now);
  return /* @__PURE__ */ jsxs12("p", { className: "th-k", children: [
    /* @__PURE__ */ jsx17("span", { className: "th-who", children: who }),
    w ? /* @__PURE__ */ jsx17("span", { className: "th-when", children: w }) : null,
    fresh ? /* @__PURE__ */ jsx17("span", { className: "th-new", children: "new" }) : null
  ] });
}
var Meta = ({ text }) => text ? /* @__PURE__ */ jsx17("p", { className: "th-meta", children: text }) : null;
function Outcome({ tree, resolved, fresh, now }) {
  return /* @__PURE__ */ jsxs12("section", { className: "th-blk th-them th-outcome", children: [
    /* @__PURE__ */ jsx17(Label, { who: "Outcome", iso: resolved, now, fresh }),
    /* @__PURE__ */ jsx17(Markdown, { className: "th-body", tree })
  ] });
}
var FIELD = { verdict: "Verdict", answer: "Answer", comment: "Comment", quote: "Your words", date: "Said on" };
var VERDICT2 = { accept: "Accept", overrule: "Overrule" };
function Fields({ f }) {
  return /* @__PURE__ */ jsx17("dl", { className: "th-prop-fields", children: ["verdict", "answer", "comment", "quote", "date"].filter((k) => f && f[k]).map((k) => [
    /* @__PURE__ */ jsx17("dt", { children: FIELD[k] }, `${k}t`),
    /* @__PURE__ */ jsx17("dd", { className: "th-text", children: k === "verdict" ? VERDICT2[f[k]] || f[k] : f[k] }, `${k}d`)
  ]) });
}
var PropContext = createContext4(null);
function PropBtn({ action, q, p, text, primary, off }) {
  const onProp = useContext17(PropContext);
  const records = action !== "edit" && off;
  return /* @__PURE__ */ jsx17("button", { type: "button", className: `th-prop-btn${primary ? " th-prop-main" : ""}`, "data-prop": action, "data-q": q.id, "data-fp": p.fp, disabled: records ? true : void 0, title: records ? off : void 0, onClick: onProp ? () => onProp(q.id, action, p.fp) : void 0, children: text });
}
function Status({ text }) {
  return text ? /* @__PURE__ */ jsx17("span", { className: "th-prop-status", role: "alert", children: text }) : /* @__PURE__ */ jsx17("span", { className: "th-prop-status", "aria-live": "polite" });
}
function Proposal({ item, now, readOnly, off }) {
  const { q } = item;
  const p = q.proposalView;
  const status = /* @__PURE__ */ jsx17(Status, { text: item.propStatus });
  if (p.status === "dismissed") {
    return /* @__PURE__ */ jsx17("section", { className: "th-prop th-prop-off", "aria-label": "Proposed answer, dismissed", children: /* @__PURE__ */ jsxs12("p", { className: "th-prop-row", children: [
      "Proposed answer dismissed.",
      readOnly ? null : /* @__PURE__ */ jsxs12(Fragment9, { children: [
        " ",
        /* @__PURE__ */ jsx17(PropBtn, { action: "restore", q, p, text: "Show it again", off }),
        status
      ] })
    ] }) });
  }
  if (p.kind === "decision") return /* @__PURE__ */ jsx17(Decision, { item, q, p, status, now, readOnly, off });
  const hasRecorded = p.recorded && Object.keys(p.recorded).length;
  const used = p.used && when2(p.used, now);
  return /* @__PURE__ */ jsxs12("section", { className: `th-prop th-prop-${p.status}`, "aria-label": "Proposed answer", children: [
    /* @__PURE__ */ jsx17(Label, { who: "Proposed answer" }),
    /* @__PURE__ */ jsxs12("p", { className: "th-prop-on", children: [
      `${p.status === "used" || p.status === "changed" ? "For " : "Would record on "}${p.targetName}`,
      p.elsewhere ? /* @__PURE__ */ jsxs12(Fragment9, { children: [
        " ",
        /* @__PURE__ */ jsx17("strong", { children: "(not what you asked about)" })
      ] }) : null,
      ":"
    ] }),
    /* @__PURE__ */ jsx17(Fields, { f: p.fields }),
    p.status === "open" && p.replace ? /* @__PURE__ */ jsxs12(Fragment9, { children: [
      /* @__PURE__ */ jsx17("p", { className: "th-prop-on", children: "Recorded there now, which this would replace:" }),
      /* @__PURE__ */ jsx17(Fields, { f: p.recorded })
    ] }) : null,
    p.status === "stale" ? /* @__PURE__ */ jsxs12(Fragment9, { children: [
      /* @__PURE__ */ jsx17("p", { className: "th-prop-warn", children: `Out of date: ${p.reason}. ${p.gone ? "It can no longer be used." : "Check it with Edit first."}` }),
      hasRecorded ? /* @__PURE__ */ jsxs12(Fragment9, { children: [
        /* @__PURE__ */ jsx17("p", { className: "th-prop-on", children: "Recorded there now:" }),
        /* @__PURE__ */ jsx17(Fields, { f: p.recorded })
      ] }) : null
    ] }) : null,
    p.status === "used" ? /* @__PURE__ */ jsx17("p", { className: "th-prop-done", children: `Recorded${used ? ` ${used}` : ""}. Nothing else was changed.` }) : null,
    p.status === "changed" ? /* @__PURE__ */ jsx17("p", { className: "th-prop-done", children: "Recorded from this proposal, then changed by you." }) : null,
    !readOnly && (p.status === "open" || p.status === "stale") ? /* @__PURE__ */ jsxs12("div", { className: "th-prop-btns", children: [
      p.status === "open" ? /* @__PURE__ */ jsx17(PropBtn, { action: "use", q, p, text: item.propRetry === "use" ? "Retry" : p.replace ? "Replace" : "Use this", primary: true, off }) : null,
      p.gone ? null : /* @__PURE__ */ jsx17(PropBtn, { action: "edit", q, p, text: "Edit first", off }),
      /* @__PURE__ */ jsx17(PropBtn, { action: "dismiss", q, p, text: item.propRetry === "dismiss" ? "Retry dismiss" : "Dismiss", off }),
      status
    ] }) : null
  ] });
}
function Decision({ item, q, p, status, now, readOnly, off }) {
  const used = p.used && when2(p.used, now);
  return /* @__PURE__ */ jsxs12("section", { className: `th-prop th-prop-${p.status}`, "aria-label": "Where you decided it", children: [
    /* @__PURE__ */ jsx17(Label, { who: "Where you decided it" }),
    /* @__PURE__ */ jsx17(Fields, { f: p.fields }),
    p.status === "stale" ? /* @__PURE__ */ jsx17("p", { className: "th-prop-warn", children: `Out of date: ${p.reason}. It can no longer be used.` }) : null,
    p.status === "used" ? /* @__PURE__ */ jsx17("p", { className: "th-prop-done", children: `Recorded as decided by you${used ? ` ${used}` : ""}.` }) : null,
    !readOnly && p.status === "open" ? /* @__PURE__ */ jsxs12("div", { className: "th-prop-btns", children: [
      /* @__PURE__ */ jsx17(PropBtn, { action: "use", q, p, text: item.propRetry === "use" ? "Retry" : "That’s it", primary: true, off }),
      /* @__PURE__ */ jsx17(PropBtn, { action: "dismiss", q, p, text: item.propRetry === "dismiss" ? "Retry dismiss" : "Not this", off }),
      status
    ] }) : null
  ] });
}
function Question({ item, now, readOnly, off, words, entryRef }) {
  const { q } = item;
  const ref = useMemo7(() => entryRef?.(q.id), [entryRef, q.id]);
  return /* @__PURE__ */ jsxs12("div", { className: "th-qa", "data-qid": q.id, ref, children: [
    /* @__PURE__ */ jsxs12("section", { className: "th-blk th-you th-question", children: [
      /* @__PURE__ */ jsx17(Label, { who: "You asked", iso: q.asked, now }),
      /* @__PURE__ */ jsx17("p", { className: "th-text", children: q.text })
    ] }),
    q.replyTree ? /* @__PURE__ */ jsxs12(Fragment9, { children: [
      /* @__PURE__ */ jsxs12("section", { className: `th-blk th-them th-reply${item.fresh ? " th-fresh" : ""}`, children: [
        /* @__PURE__ */ jsx17(Label, { who: `${cap(words.agent)} replied`, iso: q.replied, now, fresh: item.fresh }),
        /* @__PURE__ */ jsx17(Meta, { text: q.replyHead }),
        /* @__PURE__ */ jsx17(Markdown, { className: "th-body", tree: q.replyTree }),
        /* @__PURE__ */ jsx17(Meta, { text: q.replyFoot })
      ] }),
      q.proposalView ? /* @__PURE__ */ jsx17(Proposal, { item, now, readOnly, off }) : q.proposalDropped ? /* @__PURE__ */ jsx17("p", { className: "th-prop-note", children: `A proposed answer came with this reply and was left out: ${q.proposalDropped}.` }) : null
    ] }) : /* @__PURE__ */ jsx17("p", { className: "th-wait", role: "status", children: item.waiting || "Waiting for a reply" })
  ] });
}
function ThreadView({ comment, outcomeTree, resolved, outcomeFresh, questions = [], now, readOnly = false, propsOff = "", onProp = null, words = pageWords(), entryRef }) {
  const ref = useMemo7(() => entryRef?.(null), [entryRef]);
  if (!comment && !outcomeTree && !questions.length) return null;
  return /* @__PURE__ */ jsxs12("div", { className: "th", children: [
    comment || outcomeTree ? (
      // the comment and what was done about it are one group
      /* @__PURE__ */ jsxs12("div", { className: "th-qa", ref, children: [
        comment ? /* @__PURE__ */ jsxs12("section", { className: "th-blk th-you th-comment", children: [
          /* @__PURE__ */ jsx17(Label, { who: "You commented" }),
          /* @__PURE__ */ jsx17("p", { className: "th-text", children: comment })
        ] }) : null,
        outcomeTree ? /* @__PURE__ */ jsx17(Outcome, { tree: outcomeTree, resolved, fresh: outcomeFresh, now }) : null
      ] })
    ) : null,
    /* @__PURE__ */ jsx17(PropContext.Provider, { value: onProp, children: questions.map((x, i) => /* @__PURE__ */ jsx17(Question, { item: x, now, readOnly, off: propsOff, words, entryRef }, x.q.id || i)) })
  ] });
}

// src/ui/OutcomeBlock.jsx
import { jsx as jsx18 } from "react/jsx-runtime";
function OutcomeBlock({ view }) {
  const { markSeen } = useContext18(ActionsContext);
  const a = view.answer;
  const ref = useRef6(null);
  const key = `${a.outcome}|${a.resolved || ""}`;
  const read = useEffectEvent5(() => {
    if (view.outcomeNew) markSeen({ [`o:${view.target}`]: a.resolved || "yes" });
  });
  useEffect6(() => {
    if (typeof IntersectionObserver !== "function") {
      read();
      return void 0;
    }
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((x) => x.isIntersecting)) return;
      watch.disconnect();
      read();
    });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [key]);
  return /* @__PURE__ */ jsx18("div", { className: "ia-outcome", ref, children: /* @__PURE__ */ jsx18(ThreadView, { outcomeTree: a.outcomeTree, resolved: a.resolved, outcomeFresh: false }) });
}

// src/doc/CitedCode.jsx
import { useMemo as useMemo8 } from "react";
import useLocalStorageState2 from "use-local-storage-state";
import { jsx as jsx19, jsxs as jsxs13 } from "react/jsx-runtime";
var WHERE = [
  ["editor", "Editor"],
  ["github", "GitHub"]
];
var KEPT = { storageSync: true, serializer: { parse: String, stringify: String } };
function useOpenIn() {
  const coarse = useMediaQuery("(pointer: coarse)");
  const [kept, keep] = useLocalStorageState2("review-open-in", KEPT);
  const where = kept === "editor" || kept === "github" ? kept : coarse ? "github" : "editor";
  return [where, keep, !coarse || kept === "editor"];
}
function OpenIn({ where, choose, has }) {
  return /* @__PURE__ */ jsxs13("span", { className: "doc-open-in", role: "radiogroup", "aria-label": "Open cited files in", children: [
    /* @__PURE__ */ jsx19("span", { "aria-hidden": "true", children: "Open in:" }),
    WHERE.map(([v, label]) => /* @__PURE__ */ jsx19("button", { type: "button", role: "radio", "aria-checked": String(v === where), disabled: !has[v], title: has[v] ? void 0 : v === "editor" ? "None of these files is on this machine, or no editor link is set (editorUrl in the reviewer settings)" : "No GitHub repository and commit are known for these files", onClick: () => choose(v), children: label }, v))
  ] });
}
function Cite({ cite, where, editorOk }) {
  const lines = useMemo8(() => cite.lines?.map((l, k) => {
    const n = cite.shown.from + k;
    return (cite.marks ?? [[cite.from, cite.to]]).some(([a, b]) => n >= a && n <= b) ? { ...l, mark: true } : l;
  }), [cite]);
  const url = (where === "github" ? cite.github ?? (editorOk ? cite.editor : null) : where === "editor" ? cite.editor ?? cite.github : null) ?? null;
  const onGitHub = url != null && url === cite.github;
  const range = cite.shown.from !== cite.from || cite.shown.to !== cite.to ? `lines ${cite.shown.from}–${cite.shown.to} shown, the cited ones marked` : "";
  return /* @__PURE__ */ jsxs13("div", { className: "doc-cite", children: [
    /* @__PURE__ */ jsxs13("div", { className: "doc-cite-head", children: [
      url ? /* @__PURE__ */ jsx19("a", { href: url, ...onGitHub ? { target: "_blank", rel: "noreferrer" } : {}, title: onGitHub ? "Open on GitHub" : "Open in your editor", children: /* @__PURE__ */ jsx19("code", { children: cite.cite }) }) : /* @__PURE__ */ jsx19("code", { children: cite.cite }),
      range && /* @__PURE__ */ jsx19("span", { className: "doc-cite-range", children: range })
    ] }),
    lines ? /* @__PURE__ */ jsx19("pre", { className: "wrap", children: /* @__PURE__ */ jsx19(Code, { lines }) }) : /* @__PURE__ */ jsx19("p", { className: "doc-cite-gone", children: "The file can't be read here." })
  ] });
}
function CitedCode({ cites }) {
  const [where, choose, editorOk] = useOpenIn();
  const has = { editor: cites.some((c) => c.editor), github: cites.some((c) => c.github) };
  const usable2 = { editor: has.editor && editorOk, github: has.github };
  const shown2 = usable2[where] ? where : usable2.github ? "github" : usable2.editor ? "editor" : null;
  return /* @__PURE__ */ jsxs13("div", { className: "doc-cites", children: [
    (has.editor || has.github) && /* @__PURE__ */ jsx19(OpenIn, { where: shown2, choose, has }),
    cites.map((c, i) => /* @__PURE__ */ jsx19(Cite, { cite: c, where: shown2, editorOk }, i))
  ] });
}

// src/doc/Diagram.jsx
import { useContext as useContext19, useEffect as useEffect7, useMemo as useMemo10, useRef as useRef7, useState as useState9 } from "react";

// src/doc/Diagrams.jsx
import { EyeOff as EyeOff2 } from "lucide-react";
import { Fragment as Fragment10, useMemo as useMemo9, useState as useState8 } from "react";

// src/map-layout.mjs
var MARGIN = 36;
var NAME_LINE = 16;
var FRAME_SIDE = 12;
var GUTTER_IN = MARGIN - FRAME_SIDE - 10;
function fmt(n) {
  if (!Number.isFinite(n)) throw new Error(`diagram produced a non-finite coordinate (${n})`);
  return String(Math.round(n * 10) / 10);
}

// src/diagrams.mjs
var LABEL_W = 6.1;
function layoutFlow(steps) {
  const key = (p) => p.component ? `c:${p.component}` : `n:${p.name}`;
  const order = [];
  const index = /* @__PURE__ */ new Map();
  for (const s of steps) {
    for (const p of [s.from, s.to]) {
      if (!index.has(key(p))) {
        index.set(key(p), order.length);
        order.push(p);
      }
    }
  }
  const title = (p) => p.component ?? p.name;
  const iconW = (p) => p.component ? HEAD_ICON : 0;
  const heads = order.map((p) => title(p).length * HEAD_W + iconW(p) + 24 > HEAD_MAX ? splitInTwo(title(p), true) : [title(p)]);
  const hw = heads.map((ls, i) => Math.max(110, Math.max(...ls.map((l) => l.length)) * HEAD_W + iconW(order[i]) + 24));
  const headH = heads.some((ls) => ls.length > 1) ? 32 + HEAD_LINE : 32;
  const labels = steps.map((s) => wrapLabel(s.label));
  const gaps = order.slice(1).map((_, i) => Math.max(120, hw[i] / 2 + hw[i + 1] / 2 + 20));
  let tail = 40;
  steps.forEach((s, n) => {
    const i = index.get(key(s.from));
    const j = index.get(key(s.to));
    const need = Math.max(...labels[n].map((l) => l.length)) * LABEL_W + 28;
    if (i === j) {
      if (i < gaps.length) gaps[i] = Math.max(gaps[i], need + 40);
      else tail = Math.max(tail, need + 40);
    } else {
      const lo = Math.min(i, j);
      const hi = Math.max(i, j);
      const have = gaps.slice(lo, hi).reduce((a, b) => a + b, 0);
      if (have < need) gaps[lo] += need - have;
    }
  });
  const left = hw[0] / 2 + 16;
  const xs = [left];
  gaps.forEach((g) => xs.push(xs[xs.length - 1] + g));
  const width = xs[xs.length - 1] + Math.max(hw[hw.length - 1] / 2 + 16, tail);
  const top = 50 + headH;
  const ys = [];
  let y = top;
  for (const ls of labels) {
    y += LABEL_LINE * (ls.length - 1);
    ys.push(y);
    y += 46;
  }
  const height = y - 46 + 60;
  return { order, xs, hw, heads, headH, labels, ys, width, height, top, index, key, title };
}
var HEAD_W = 7.8;
var HEAD_ICON = 19;
var HEAD_MAX = 150;
var HEAD_LINE = 15;
var LABEL_MAX = 20;
var LABEL_LINE = 14;
function wrapLabel(s) {
  if (s.length <= LABEL_MAX) return [s];
  const n = Math.min(3, Math.ceil(s.length / LABEL_MAX));
  const target = Math.ceil(s.length / n);
  const lines = [];
  let line = "";
  for (const w of s.split(/\s+/)) {
    if (line && (line + " " + w).length > target + 3 && lines.length < n - 1) {
      lines.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  lines.push(line);
  return lines;
}
function splitInTwo(s, isName) {
  let best = null;
  for (let i = 1; i < s.length - 1; i++) {
    if (s[i] !== " " && !(isName && s[i] === "-")) continue;
    const a = s[i] === "-" ? s.slice(0, i + 1) : s.slice(0, i);
    const b = s.slice(i + 1);
    const longest = Math.max(a.length, b.length);
    if (!best || longest < best.longest) best = { lines: [a, b], longest };
  }
  return best ? best.lines : [s];
}

// src/doc/Diagrams.jsx
import { Fragment as Fragment11, jsx as jsx20, jsxs as jsxs14 } from "react/jsx-runtime";
var MIN_SCALE = 0.82;
var cls = (...names) => names.filter(Boolean).join(" ");
function Canvas({ className, label, width, height, size, children }) {
  const style = size === "fit" ? { maxWidth: `${fmt(width)}px`, minWidth: `${fmt(width * MIN_SCALE)}px` } : { width: `${Math.round(width * size)}px` };
  return /* @__PURE__ */ jsx20("svg", { className, role: "group", "aria-label": label, viewBox: `0 0 ${fmt(width)} ${fmt(height)}`, style, children });
}
var Rect = ({ x, y, w, h, rx, className }) => /* @__PURE__ */ jsx20("rect", { className, x: fmt(x), y: fmt(y), width: fmt(w), height: fmt(h), rx });
var Lines2 = ({ lines, step, x, y, className, textAnchor = "middle" }) => /* @__PURE__ */ jsx20("text", { className, x: fmt(x), y: fmt(y), textAnchor, children: lines.map((line, i) => i ? /* @__PURE__ */ jsx20("tspan", { x: fmt(x), dy: step, children: line }, i) : line) });
function ArrowHead({ tip, from }) {
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const bx = tip.x - ux * 9;
  const by = tip.y - uy * 9;
  const points = [tip, { x: bx - uy * 4.5, y: by + ux * 4.5 }, { x: bx + uy * 4.5, y: by - ux * 4.5 }];
  return /* @__PURE__ */ jsx20("polygon", { className: "head", points: points.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(" ") });
}
var idIn = (href) => href?.startsWith("#") ? href.slice(1) : null;
function useBoxPreview({ peek, href, previews, onFollow }, tap) {
  const places = usePlaces();
  const dom = previews && peek != null ? [peek, idIn(href)].find((id) => id && places.has(id)) : null;
  return usePreview(dom ? { dom } : null, { tap, big: true, to: idIn(href), onClick: onFollow });
}
var both = (a, b) => ({ ...a, ...Object.fromEntries(Object.entries(b).map(([k, f]) => [k, a?.[k] ? (e) => {
  a[k](e);
  f(e);
} : f])) });
function Shape({ box: { x, y, w, h }, shape }) {
  const whole = { x, y, w, h };
  if (shape === "build") return /* @__PURE__ */ jsx20(Rect, { ...whole, rx: 12, className: "shape shape-build" });
  if (shape === "external") return /* @__PURE__ */ jsx20(Rect, { ...whole, rx: 3, className: "shape shape-external" });
  if (shape !== "modify") return /* @__PURE__ */ jsx20(Rect, { ...whole, rx: 3, className: "shape shape-reuse" });
  return /* @__PURE__ */ jsxs14(Fragment11, { children: [
    /* @__PURE__ */ jsx20(Rect, { ...whole, rx: 3, className: "shape shape-modify" }),
    /* @__PURE__ */ jsx20(Rect, { x: x + 4, y: y + 4, w: w - 8, h: h - 8, rx: 1, className: "shape-inner" })
  ] });
}
function BoxText({ box, className, nameY }) {
  const x = box.x + box.w / 2;
  const names = box.names ?? [box.name];
  const under = box.y + 39 + NAME_LINE * (names.length - 1);
  return /* @__PURE__ */ jsxs14(Fragment11, { children: [
    /* @__PURE__ */ jsx20(Lines2, { className, lines: names, step: NAME_LINE, x, y: box.y + nameY }),
    box.lines.map((line, i) => /* @__PURE__ */ jsx20(Lines2, { className: "box-sub", lines: [line], x, y: under + i * 14 }, i))
  ] });
}
var PlainBox = ({ box, states, dim }) => /* @__PURE__ */ jsxs14("g", { className: cls("outside", dim && "dim"), children: [
  /* @__PURE__ */ jsx20(Rect, { x: box.x, y: box.y, w: box.w, h: box.h, rx: Math.min(20, box.h / 2), className: cls("shape shape-plain", states && "shape-state") }),
  /* @__PURE__ */ jsx20(BoxText, { box, className: "plain-name", nameY: 24 })
] });
var KIND_CHAR_W = 5.6;
var KIND_ICONS = { "mobile app": "mobile" };
function KindLine({ box, kind, shape }) {
  const words = [kind, shape].filter(Boolean).join(" · ");
  const y = box.y + box.h - 10;
  const name = KIND_ICONS[kind] ?? kind;
  if (!Object.hasOwn(ICONS, name ?? "")) return /* @__PURE__ */ jsx20(Lines2, { className: "box-kind", lines: [words], x: box.x + box.w / 2, y });
  const left = box.x + box.w / 2 - (17 + words.length * KIND_CHAR_W) / 2;
  return /* @__PURE__ */ jsxs14(Fragment11, { children: [
    /* @__PURE__ */ jsx20("svg", { x: fmt(left), y: fmt(y - 10.5), width: "13", height: "13", children: /* @__PURE__ */ jsx20(Icon, { name, size: 13, className: "box-icon" }) }),
    /* @__PURE__ */ jsx20(Lines2, { className: "box-kind", lines: [words], x: left + 17, y, textAnchor: "start" })
  ] });
}
function ItemBox({ box, cell, dim, lit, light, previews, onFollow }) {
  const { shape = "", kind, about, level = "normal", href, peek } = cell;
  const preview = useBoxPreview({ peek, href, previews, onFollow });
  return /* @__PURE__ */ jsxs14("a", { href, className: cls("box", level !== "normal" && `lvl-${level}`, dim && "dim", lit && "lit"), ...both(light, preview), children: [
    /* @__PURE__ */ jsx20("title", { children: about ? `${box.id}: ${about}` : box.id }),
    /* @__PURE__ */ jsx20(Shape, { box, shape }),
    /* @__PURE__ */ jsx20(BoxText, { box, className: "box-key", nameY: 23 }),
    /* @__PURE__ */ jsx20(KindLine, { box, kind, shape })
  ] });
}
function LevelBadge({ box, level }) {
  if (level === "low") {
    return /* @__PURE__ */ jsx20(EyeOff2, { className: "skip-mark", x: fmt(box.x + 5), y: fmt(box.y + 5), size: 13.2, children: /* @__PURE__ */ jsx20("title", { children: "Rated Skip" }) });
  }
  if (level !== "high") return null;
  return /* @__PURE__ */ jsxs14("g", { className: "high-flag", children: [
    /* @__PURE__ */ jsx20("title", { children: "Rated Look" }),
    /* @__PURE__ */ jsx20("circle", { cx: fmt(box.x), cy: fmt(box.y), r: "9" }),
    /* @__PURE__ */ jsx20("text", { x: fmt(box.x), y: fmt(box.y + 4), textAnchor: "middle", children: "!" })
  ] });
}
function NoteBadge({ box, notes: { count, href, peek }, previews, onFollow }) {
  const preview = useBoxPreview({ peek, href, previews, onFollow }, "only");
  const x = fmt(box.x + box.w);
  return /* @__PURE__ */ jsxs14("a", { href, className: "badge", "aria-label": `${count} note${count === 1 ? "" : "s"} on ${box.id}`, ...preview, children: [
    /* @__PURE__ */ jsx20("circle", { cx: x, cy: fmt(box.y), r: count > 1 ? 10 : 7 }),
    count > 1 && /* @__PURE__ */ jsx20("text", { x, y: fmt(box.y + 4), textAnchor: "middle", children: count })
  ] });
}
var Edge = ({ route: { points, d, both: both2 }, title, dim }) => /* @__PURE__ */ jsxs14("g", { className: cls("edge", dim && "dim"), children: [
  /* @__PURE__ */ jsx20("title", { children: title }),
  /* @__PURE__ */ jsx20("path", { d, fill: "none" }),
  /* @__PURE__ */ jsx20(ArrowHead, { tip: points.at(-1), from: points.at(-2) }),
  both2 && /* @__PURE__ */ jsx20(ArrowHead, { tip: points[0], from: points[1] })
] });
function EdgeLink({ route: { points, d, both: twoWay, href }, name, on, light, previews, onFollow }) {
  const preview = useBoxPreview({ peek: idIn(href), href, previews, onFollow });
  return /* @__PURE__ */ jsxs14("a", { href, className: cls("edge edge-link", on === true && "lit", on === false && "unlit"), "aria-label": name, ...both(light, preview), children: [
    /* @__PURE__ */ jsx20("path", { className: "edge-reach", d, fill: "none" }),
    /* @__PURE__ */ jsx20("path", { className: "edge-line", d, fill: "none" }),
    /* @__PURE__ */ jsx20(ArrowHead, { tip: points.at(-1), from: points.at(-2) }),
    twoWay && /* @__PURE__ */ jsx20(ArrowHead, { tip: points[0], from: points[1] })
  ] });
}
var EdgeLabel = ({ text, at: { x, y, box }, dim }) => /* @__PURE__ */ jsxs14("g", { className: cls("edge-label-group", dim && "dim"), children: [
  /* @__PURE__ */ jsx20(Rect, { x: box.x, y: box.y, w: box.w, h: box.h, rx: 3, className: "label-bg" }),
  /* @__PURE__ */ jsx20(Lines2, { className: "edge-label", lines: [text], x, y })
] });
function ComponentMap({ layout, cells, highlight = [], states = false, label, size = "fit", previews = true, onFollow }) {
  const { frames, boxes, routes } = layout;
  const focus = new Set(highlight);
  const dimmed = (ids) => focus.size > 0 && !ids.some((id) => focus.has(id));
  const frameOf = new Map(frames.map((f) => [f.id, f]));
  const boxOf = new Map(boxes.map((b) => [b.id, b]));
  const members = (id) => frameOf.get(id)?.members ?? [id];
  const titleOf = (id) => frameOf.get(id)?.title ?? boxOf.get(id)?.name ?? id;
  const edges2 = routes.map((route) => ({ route, dim: dimmed([...members(route.from), ...members(route.to)]) }));
  const links = { previews, onFollow };
  const [pointed, setPointed] = useState8(null);
  const [focused, setFocused] = useState8(null);
  const at = pointed ?? focused;
  const linked = routes.some((r) => r.href);
  const light = (what) => linked ? { onPointerEnter: () => setPointed(what), onPointerLeave: () => setPointed(null), onFocus: () => setFocused(what), onBlur: () => setFocused(null) } : null;
  const lights = (r) => at.route === r || at.box === r.from || at.box === r.to;
  const anyLit = at != null && routes.some(lights);
  const onOf = (r) => anyLit ? lights(r) : null;
  return /* @__PURE__ */ jsxs14(Canvas, { className: "map", label, width: layout.width, height: layout.height, size, children: [
    frames.map((f) => /* @__PURE__ */ jsx20("g", { className: cls("frame", dimmed(f.members) && "dim"), children: /* @__PURE__ */ jsx20(Rect, { x: f.x, y: f.y, w: f.w, h: f.h, rx: 8 }) }, f.id)),
    edges2.map(({ route, dim }, i) => {
      const name = `${route.keys.join(", ")}: ${titleOf(route.from)} to ${titleOf(route.to)}`;
      return route.href ? /* @__PURE__ */ jsx20(EdgeLink, { route, name, on: onOf(route), light: light({ route }), ...links }, i) : /* @__PURE__ */ jsx20(Edge, { route, dim, title: name }, i);
    }),
    boxes.map((box) => {
      const dim = dimmed([box.id]);
      const cell = cells[box.id];
      return cell ? /* @__PURE__ */ jsx20(ItemBox, { box, cell, dim, lit: Boolean(at?.route && [at.route.from, at.route.to].includes(box.id)), light: light({ box: box.id }), ...links }, box.id) : /* @__PURE__ */ jsx20(PlainBox, { box, states, dim }, box.id);
    }),
    frames.map((f) => /* @__PURE__ */ jsx20("g", { className: cls("frame", dimmed(f.members) && "dim"), children: /* @__PURE__ */ jsx20("text", { x: fmt(f.x + 10), y: fmt(f.y + 16), children: f.title }) }, f.id)),
    edges2.map(({ route, dim }, i) => route.label && /* @__PURE__ */ jsx20(EdgeLabel, { text: route.label, at: route.labelAt, dim }, i)),
    boxes.filter((box) => cells[box.id]).map((box) => {
      const { level, notes } = cells[box.id];
      return /* @__PURE__ */ jsxs14(Fragment10, { children: [
        /* @__PURE__ */ jsx20(LevelBadge, { box, level }),
        notes && /* @__PURE__ */ jsx20(NoteBadge, { box, notes, ...links })
      ] }, box.id);
    })
  ] });
}
function DecisionChart({ layout: { width, height, boxes, routes }, questions, label, size = "fit" }) {
  if (!boxes.length) return /* @__PURE__ */ jsx20("p", { className: "empty", children: "This chart has no questions." });
  const nameOf2 = new Map(boxes.map((b) => [b.id, b.name]));
  return /* @__PURE__ */ jsxs14(Canvas, { className: "decision", label, width, height, size, children: [
    routes.map((r) => /* @__PURE__ */ jsx20(Edge, { route: r, title: `${nameOf2.get(r.from)} ${r.label}: ${nameOf2.get(r.to)}` }, r.keys[0])),
    boxes.map(({ id, name, names = [name], x, y, w, h }) => {
      const asks = questions.includes(id);
      return /* @__PURE__ */ jsxs14("g", { children: [
        /* @__PURE__ */ jsx20(Rect, { x, y, w, h, rx: asks ? 3 : Math.min(20, h / 2), className: asks ? "shape shape-question" : "shape" }),
        /* @__PURE__ */ jsx20(Lines2, { className: "plain-name", lines: names, step: NAME_LINE, x: x + w / 2, y: y + h / 2 + 4.5 - (names.length - 1) * NAME_LINE / 2 })
      ] }, id);
    }),
    routes.map((r) => /* @__PURE__ */ jsx20(EdgeLabel, { text: r.label, at: r.labelAt }, r.keys[0]))
  ] });
}
function Head({ party: { component, href, peek }, lines, x, width, rowHeight, previews, onFollow }) {
  const preview = useBoxPreview({ peek, href, previews, onFollow });
  const h = 32 + HEAD_LINE * (lines.length - 1);
  const y = 8 + (rowHeight - h) / 2;
  const item = useDocument().items[idIn(href)];
  const icon = component ? item ? kindOf2({ item }).icon : "component" : null;
  const nameX = icon ? x + HEAD_ICON / 2 : x;
  const nameLeft = nameX - Math.max(...lines.map((l) => l.length)) * HEAD_W / 2;
  const drawn = /* @__PURE__ */ jsxs14(Fragment11, { children: [
    /* @__PURE__ */ jsx20(Rect, { className: component ? "shape shape-head" : "shape shape-plain", x: x - width / 2, y, w: width, h, rx: component ? 4 : 16 }),
    icon && /* @__PURE__ */ jsx20("svg", { x: fmt(nameLeft - HEAD_ICON), y: fmt(y + h / 2 - 7), width: "14", height: "14", children: /* @__PURE__ */ jsx20(Icon, { name: icon, className: "box-icon" }) }),
    /* @__PURE__ */ jsx20(Lines2, { className: component ? "box-key" : "plain-name", lines, step: HEAD_LINE, x: nameX, y: y + 21 })
  ] });
  if (!component) return /* @__PURE__ */ jsx20("g", { children: drawn });
  return /* @__PURE__ */ jsxs14("a", { href, className: "box", ...preview, children: [
    /* @__PURE__ */ jsx20("title", { children: component }),
    drawn
  ] });
}
function Step({ number, y, from, to, lines }) {
  const loops = from === to;
  const up = LABEL_LINE * (lines.length - 1);
  const points = loops ? [{ x: from, y }, { x: from + 30, y }, { x: from + 30, y: y + 18 }, { x: from, y: y + 18 }] : [{ x: from, y }, { x: to, y }];
  return /* @__PURE__ */ jsxs14("g", { className: "edge", children: [
    /* @__PURE__ */ jsx20("text", { className: "step-no", x: "4", y: fmt(y + 4), children: number }),
    /* @__PURE__ */ jsx20("path", { d: points.map((p, i) => `${i ? "L" : "M"}${fmt(p.x)} ${fmt(p.y)}`).join(" "), fill: "none" }),
    /* @__PURE__ */ jsx20(ArrowHead, { tip: points.at(-1), from: points.at(-2) }),
    loops ? /* @__PURE__ */ jsx20(Lines2, { className: "edge-label", lines, step: LABEL_LINE, x: from + 38, y: y + 13 - up, textAnchor: "start" }) : /* @__PURE__ */ jsx20(Lines2, { className: "edge-label", lines, step: LABEL_LINE, x: (from + to) / 2, y: y - 6 - up })
  ] });
}
function Flow({ steps, label, size = "fit", previews = true, onFollow }) {
  const lay = useMemo9(() => layoutFlow(steps), [steps]);
  const xOf = (party) => lay.xs[lay.index.get(lay.key(party))];
  return /* @__PURE__ */ jsxs14(Canvas, { className: "flow", label, width: lay.width, height: lay.height, size, children: [
    lay.order.map((party, i) => /* @__PURE__ */ jsxs14(Fragment10, { children: [
      /* @__PURE__ */ jsx20("line", { className: "lifeline", x1: fmt(lay.xs[i]), y1: fmt(8 + lay.headH), x2: fmt(lay.xs[i]), y2: fmt(lay.height - 8) }),
      /* @__PURE__ */ jsx20(Head, { party, lines: lay.heads[i], x: lay.xs[i], width: lay.hw[i], rowHeight: lay.headH, previews, onFollow })
    ] }, lay.key(party))),
    steps.map((s, n) => /* @__PURE__ */ jsx20(Step, { number: n + 1, y: lay.ys[n], from: xOf(s.from), to: xOf(s.to), lines: lay.labels[n] }, n))
  ] });
}
var SequenceFlow = ({ steps, ...shown2 }) => steps.length ? /* @__PURE__ */ jsx20(Flow, { steps, ...shown2 }) : /* @__PURE__ */ jsx20("p", { className: "empty", children: "This flow has no steps." });

// src/doc/Legend.jsx
import { EyeOff as EyeOff3 } from "lucide-react";
import { jsx as jsx21, jsxs as jsxs15 } from "react/jsx-runtime";
var Sample = ({ width = 34, className, children }) => /* @__PURE__ */ jsx21("svg", { width, height: "18", viewBox: `0 0 ${width} 18`, "aria-hidden": "true", className, children });
var Arrow = ({ both: both2 = false }) => /* @__PURE__ */ jsxs15(Sample, { className: "legend-arrow", children: [
  /* @__PURE__ */ jsx21("path", { d: both2 ? "M8 9 L26 9" : "M2 9 L26 9" }),
  /* @__PURE__ */ jsx21("path", { className: "head", d: "M32 9 L25 5 L25 13 Z" }),
  both2 && /* @__PURE__ */ jsx21("path", { className: "head", d: "M2 9 L9 5 L9 13 Z" })
] });
var Box = ({ shape, rx = 2, className, children }) => /* @__PURE__ */ jsxs15(Sample, { className, children: [
  /* @__PURE__ */ jsx21("rect", { className: `shape ${shape}`, x: "2", y: "2", width: "30", height: "14", rx }),
  children
] });
var Dot = ({ r, className, children }) => /* @__PURE__ */ jsxs15(Sample, { width: 18, className, children: [
  /* @__PURE__ */ jsx21("circle", { cx: "9", cy: "9", r }),
  children
] });
var SAMPLES = {
  arrows: /* @__PURE__ */ jsx21(Arrow, {}),
  both: /* @__PURE__ */ jsx21(Arrow, { both: true }),
  frames: /* @__PURE__ */ jsx21(Sample, { className: "legend-frame", children: /* @__PURE__ */ jsx21("rect", { x: "1.5", y: "1.5", width: "31", height: "15", rx: "4" }) }),
  build: /* @__PURE__ */ jsx21(Box, { shape: "shape-build", rx: 6 }),
  modify: /* @__PURE__ */ jsx21(Box, { shape: "shape-modify", children: /* @__PURE__ */ jsx21("rect", { className: "shape-inner", x: "5", y: "5", width: "24", height: "8" }) }),
  reuse: /* @__PURE__ */ jsx21(Box, { shape: "shape-reuse" }),
  external: /* @__PURE__ */ jsx21(Box, { shape: "shape-external" }),
  outside: /* @__PURE__ */ jsx21(Box, { shape: "shape-plain", rx: 7 }),
  states: /* @__PURE__ */ jsx21(Box, { shape: "shape-plain shape-state", rx: 7 }),
  high: /* @__PURE__ */ jsx21(Dot, { r: 8, className: "legend-flag", children: /* @__PURE__ */ jsx21("text", { x: "9", y: "13", textAnchor: "middle", children: "!" }) }),
  low: /* @__PURE__ */ jsx21(EyeOff3, { size: 18, className: "legend-skip" }),
  notes: /* @__PURE__ */ jsx21(Dot, { r: 6, className: "legend-note" }),
  dim: /* @__PURE__ */ jsx21(Box, { shape: "shape-build", rx: 6, className: "legend-dim" })
};
var SHAPES = ["build", "modify", "reuse", "external"];
function encodingsIn({ layout, states = false, highlight = [] }, cells) {
  const all = Object.values(cells);
  const used = {
    ...Object.fromEntries(SHAPES.map((shape) => [shape, all.some((c) => c.shape === shape)])),
    arrows: layout.routes.length > 0,
    both: layout.routes.some((r) => r.both),
    frames: layout.frames.length > 0,
    outside: !states && layout.boxes.some((b) => b.outside),
    states,
    high: all.some((c) => c.level === "high"),
    low: all.some((c) => c.level === "low"),
    notes: all.some((c) => c.notes),
    dim: highlight.length > 0
  };
  return new Set(Object.keys(used).filter((name) => used[name]));
}
var Legend = ({ entries }) => /* @__PURE__ */ jsx21("ul", { className: "legend", "aria-label": "Legend", children: entries.map(([encoding, label]) => /* @__PURE__ */ jsxs15("li", { children: [
  SAMPLES[encoding],
  label
] }, encoding)) });

// src/doc/Prose.jsx
import { Fragment as Fragment12, memo as memo5 } from "react";
import { jsx as jsx22 } from "react/jsx-runtime";
var PARTS = /(`[^`]*`|\{[^{}]+\})/;
function Inline({ text, control = false, links = true, afterIcon = false }) {
  const document2 = useDocument();
  const named = (name, to, label, first) => to && !links ? /* @__PURE__ */ jsx22("code", { children: label }) : to ? /* @__PURE__ */ jsx22(ItemLink, { to: to.dom, icon: !(first && afterIcon), children: /* @__PURE__ */ jsx22("code", { children: /* @__PURE__ */ jsx22(Refs, { text: label, control: true }) }) }) : /* @__PURE__ */ jsx22("code", { children: /* @__PURE__ */ jsx22(Refs, { text: name, control }) });
  return String(text ?? "").replace(/\s*\n\s*/g, " ").split(PARTS).filter(Boolean).map((part, i) => {
    if (/^`[^`]*`$/.test(part)) {
      const name = part.slice(1, -1);
      return /* @__PURE__ */ jsx22(Fragment12, { children: named(name, linkOf(document2, name), name, i === 0) }, i);
    }
    const ref = /^\{([^{}]+)\}$/.exec(part);
    const to = ref && linkOf(document2, ref[1]);
    if (to || ref && !/\s/.test(ref[1])) return /* @__PURE__ */ jsx22(Fragment12, { children: named(ref[1], to, to?.label ?? ref[1], i === 0) }, i);
    return /* @__PURE__ */ jsx22(Refs, { text: part, control }, i);
  });
}
var paragraphsOf = (text) => String(text ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
var Prose = memo5(function Prose2({ text }) {
  return paragraphsOf(text).map((p, i) => /* @__PURE__ */ jsx22("p", { children: /* @__PURE__ */ jsx22(Inline, { text: p }) }, i));
});
var InlineProse = memo5(function InlineProse2({ text, control, links, afterIcon }) {
  return /* @__PURE__ */ jsx22(Inline, { text: paragraphsOf(text).join(" "), control, links, afterIcon });
});

// src/doc/Diagram.jsx
import { jsx as jsx23, jsxs as jsxs16 } from "react/jsx-runtime";
var NONE2 = {};
function useCells({ cells = NONE2 }) {
  const { items } = useDocument();
  const ratings = useContext19(ReviewContext)?.ratings;
  return useMemo10(() => {
    if (!ratings) return cells;
    const levelOf2 = ({ href, level }) => ratings[items[href.slice(1)]?.target]?.page ?? level;
    return Object.fromEntries(Object.entries(cells).map(([id, cell]) => [id, { ...cell, level: levelOf2(cell) }]));
  }, [cells, items, ratings]);
}
function Drawing({ diagram, ...shown2 }) {
  const cells = useCells(diagram);
  const { kind, label, steps, layout, highlight, states, questions } = diagram;
  if (kind === "flow") return /* @__PURE__ */ jsx23(SequenceFlow, { steps, label, ...shown2 });
  if (kind === "decision") return /* @__PURE__ */ jsx23(DecisionChart, { layout, questions, label, size: shown2.size });
  return /* @__PURE__ */ jsx23(ComponentMap, { layout, cells, highlight, states, label, ...shown2 });
}
function Key({ map, narrow }) {
  const used = encodingsIn(map, useCells(map));
  const entries = map.legend.filter(([encoding]) => used.has(encoding));
  if (!entries.length) return null;
  if (map.key == null) return /* @__PURE__ */ jsx23(Legend, { entries });
  return (
    // folded on a narrow screen
    /* @__PURE__ */ jsxs16(Fold, { kind: "key", className: "legend-key", drawn: map.keyOpen !== false && !narrow, children: [
      /* @__PURE__ */ jsx23("summary", { children: map.key }),
      /* @__PURE__ */ jsx23(Legend, { entries })
    ] })
  );
}
function DiagramHints({ of }) {
  const [wide, setWide] = useState9(false);
  useEffect7(() => {
    const measure = () => setWide(of.current.scrollWidth > of.current.clientWidth + 1);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [of]);
  return /* @__PURE__ */ jsxs16("div", { className: "rv-hints", children: [
    /* @__PURE__ */ jsx23("p", { className: "rv-tap-hint", children: "Tap the diagram to open it full-screen." }),
    /* @__PURE__ */ jsx23("p", { className: "rv-scroll-hint", hidden: !wide, children: "Wider than the window: scroll sideways." })
  ] });
}
function Diagram({ drawn }) {
  const at = useRef7(null);
  const own = usePlace() === "page";
  const hydrated = useHydrated();
  const narrow = useNarrow();
  const openDiagram = useContext19(DiagramContext);
  const redrawn = useContext19(ComparisonContext)?.maps.get(drawn);
  const diagram = own && redrawn ? redrawn : drawn;
  const opens = narrow && openDiagram;
  const onTap = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openDiagram({ diagram, label: drawn.label, from: at.current });
  };
  return /* @__PURE__ */ jsxs16("figure", { className: "doc-diagram", children: [
    drawn.legend && /* @__PURE__ */ jsx23(Key, { map: drawn, narrow }),
    own && hydrated && /* @__PURE__ */ jsx23(DiagramHints, { of: at }),
    /* @__PURE__ */ jsx23("div", { className: own && redrawn ? "diagram chg-ghostmap" : "diagram", ref: at, tabIndex: opens ? -1 : void 0, onClickCapture: opens ? onTap : void 0, children: /* @__PURE__ */ jsx23(Drawing, { diagram }) }),
    drawn.caption && /* @__PURE__ */ jsx23("figcaption", { children: /* @__PURE__ */ jsx23(Prose, { text: drawn.caption }) })
  ] });
}

// src/doc/HideApproved.jsx
import { Component as Component2, useContext as useContext20 } from "react";
import { jsx as jsx24, jsxs as jsxs17 } from "react/jsx-runtime";
function HideApproved({ hidden, all, approved }) {
  const { openOnly, setOpenOnly, hideApproved, setHideApproved } = useContext20(FiltersContext);
  const on = openOnly || hideApproved;
  const spot = useSpot([`hide:${domOf(useContext20(ScopeContext))}`]);
  const press = () => {
    setHideApproved(!on);
    if (on) setOpenOnly(false);
  };
  const count = all ? `${hidden} finding${hidden === 1 ? "" : "s"} hidden` : `${hidden} hidden`;
  return /* @__PURE__ */ jsxs17("span", { className: "doc-hide", children: [
    /* @__PURE__ */ jsx24("span", { className: "doc-hide-said", role: "status", children: hidden ? `${all && approved ? "Approved · " : ""}${count}` : "" }),
    /* @__PURE__ */ jsx24("button", { type: "button", className: "rv-btn", "data-hide-approved": "", ref: spot, "aria-pressed": String(on), onClick: press, children: "Hide approved" })
  ] });
}
var shows = (el) => el.getClientRects().length > 0;
var Keep = class extends Component2 {
  getSnapshotBeforeUpdate(was) {
    if (!this.props.on && !was.on) return null;
    const el = document.activeElement;
    const parts = this.parts().filter((p) => p.el.contains(el)).reverse().map((p) => ({ ...p, ...edges(p.el) }));
    if (!parts.length || !shows(el)) return null;
    const { top, bottom } = edges(el);
    return bottom > 0 && top < window.innerHeight ? { el, top, parts } : null;
  }
  componentDidUpdate(_props, _state, was) {
    if (!was) return;
    if (was.el.isConnected && shows(was.el)) {
      stay(edges(was.el).top - was.top);
      return;
    }
    const around = was.parts.filter((p) => p.el.isConnected);
    const part = around.find((p) => shows(p.el));
    if (!part) return;
    const gone = around[around.indexOf(part) - 1];
    const { spots } = this.props;
    const items = this.parts().filter((p) => p.item && p.el !== part.el && part.el.contains(p.el) && shows(p.el));
    const next = gone && (items.find((i) => gone.el.compareDocumentPosition(i.el) & Node.DOCUMENT_POSITION_FOLLOWING) ?? items.at(-1));
    const to = next ? spots.inside(`bubble:${next.item.target}`, next.el) ?? next : spots.inside(`hide:${part.id}`, part.el);
    if (to) focusOn(to);
    if (part.top < 0 && !items.length) stay(edges(part.el).bottom - part.bottom);
    else if (gone && gone.top < 0 && next && edges(next.el).top < gone.bottom) stay(edges(next.el).top - gone.bottom);
  }
  // the items and sections of the page, in its order: [{ id, el, item }]
  parts() {
    const { spots, places } = this.props;
    return spots.parts().map((p) => ({ ...p, ...places.get(p.id) })).filter((p) => p.item || p.section);
  }
  render() {
    return null;
  }
};
var edges = (el) => {
  const { top, bottom } = el.getBoundingClientRect();
  return { top, bottom };
};
var stay = (moved) => {
  if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: "instant" });
};
function KeepPlace() {
  useContext20(ReviewContext);
  const { openOnly, hideApproved } = useContext20(FiltersContext);
  const view = useContext20(ViewContext);
  return /* @__PURE__ */ jsx24(Keep, { on: openOnly || hideApproved || view === "high" || view === "default", spots: useContext20(SpotsContext), places: useContext20(DocumentContext).places });
}

// src/doc/Gherkin.jsx
import { Fragment as Fragment13, memo as memo6 } from "react";
import { Fragment as Fragment14, jsx as jsx25, jsxs as jsxs18 } from "react/jsx-runtime";
var Paragraphs = ({ text }) => paragraphsOf(text).map((p, i) => /* @__PURE__ */ jsx25("p", { children: /* @__PURE__ */ jsx25(Refs, { text: p.replace(/\s*\n\s*/g, " ") }) }, i));
function Tags({ tags }) {
  if (!(tags ?? []).length) return null;
  return /* @__PURE__ */ jsx25("p", { className: "gk-tags", children: tags.map((t, i) => /* @__PURE__ */ jsxs18(Fragment13, { children: [
    i > 0 && " ",
    /* @__PURE__ */ jsx25("code", { children: t })
  ] }, i)) });
}
function Steps({ steps }) {
  return /* @__PURE__ */ jsx25("ol", { className: "gk-steps", children: (steps ?? []).map((s, i) => /* @__PURE__ */ jsxs18("li", { children: [
    /* @__PURE__ */ jsx25("span", { className: "gk-kw", children: s.keyword }),
    " ",
    /* @__PURE__ */ jsx25(Refs, { text: s.text }),
    s.table && /* @__PURE__ */ jsx25("table", { className: "gk-table", children: /* @__PURE__ */ jsx25("tbody", { children: s.table.map((r, j) => /* @__PURE__ */ jsx25("tr", { children: r.map((c, k) => /* @__PURE__ */ jsx25("td", { children: /* @__PURE__ */ jsx25(Refs, { text: c }) }, k)) }, j)) }) }),
    s.docString !== void 0 && /* @__PURE__ */ jsx25("pre", { children: /* @__PURE__ */ jsx25(Refs, { text: s.docString }) })
  ] }, i)) });
}
function Background({ steps }) {
  return /* @__PURE__ */ jsxs18("div", { className: "gk-background", children: [
    /* @__PURE__ */ jsx25("h6", { children: "Background" }),
    /* @__PURE__ */ jsx25(Steps, { steps })
  ] });
}
function Examples({ ex }) {
  const about = (ex.tags ?? []).length > 0 || Boolean(ex.description);
  return /* @__PURE__ */ jsxs18(Fragment14, { children: [
    about && /* @__PURE__ */ jsxs18("div", { className: "gk-examples-about", children: [
      /* @__PURE__ */ jsx25(Tags, { tags: ex.tags }),
      ex.description && /* @__PURE__ */ jsx25(Paragraphs, { text: ex.description })
    ] }),
    /* @__PURE__ */ jsxs18("table", { className: "gk-table gk-examples", children: [
      /* @__PURE__ */ jsx25("caption", { children: ex.name ? `Examples: ${ex.name}` : "Examples" }),
      /* @__PURE__ */ jsx25("thead", { children: /* @__PURE__ */ jsx25("tr", { children: (ex.header ?? []).map((h, i) => /* @__PURE__ */ jsx25("th", { children: h }, i)) }) }),
      /* @__PURE__ */ jsx25("tbody", { children: (ex.rows ?? []).map((r, i) => /* @__PURE__ */ jsx25("tr", { children: r.map((v, j) => /* @__PURE__ */ jsx25("td", { children: /* @__PURE__ */ jsx25(Refs, { text: v }) }, j)) }, i)) })
    ] })
  ] });
}
var nameOf = ({ c, n }) => c.name ? `${c.keyword}: ${c.name}` : `${c.keyword} ${n}`;
function Case({ c, n }) {
  return /* @__PURE__ */ jsxs18("section", { className: "gk-case", children: [
    /* @__PURE__ */ jsx25("h5", { children: /* @__PURE__ */ jsx25(Refs, { text: nameOf({ c, n }) }) }),
    /* @__PURE__ */ jsx25(Tags, { tags: c.tags }),
    c.description && /* @__PURE__ */ jsx25(Paragraphs, { text: c.description }),
    /* @__PURE__ */ jsx25(Steps, { steps: c.steps }),
    (c.examples ?? []).map((ex, i) => /* @__PURE__ */ jsx25(Examples, { ex }, i))
  ] });
}
function numbered(items, counter = { n: 0 }) {
  return (items ?? []).map((it) => it.kind === "rule" ? { rule: it, items: numbered(it.items, counter) } : { c: it, n: ++counter.n });
}
function withRuns(list, changed) {
  const out = [];
  for (const x of list) {
    if (x.rule || changed.has(nameOf(x))) out.push(x);
    else if (out.at(-1)?.run) out.at(-1).run.push(x);
    else out.push({ run: [x] });
  }
  return out;
}
function Items({ list, changed }) {
  return (changed ? withRuns(list, changed) : list).map(
    (x, i) => x.run ? /* @__PURE__ */ jsxs18(Fold, { kind: `unchanged ${x.run[0].n}`, className: "chg-unchanged", children: [
      /* @__PURE__ */ jsx25("summary", { children: `${x.run.length} unchanged case${x.run.length === 1 ? "" : "s"}` }),
      x.run.map(({ c, n }) => /* @__PURE__ */ jsx25(Case, { c, n }, n))
    ] }, i) : x.rule ? /* @__PURE__ */ jsxs18("section", { className: "gk-rule", children: [
      /* @__PURE__ */ jsx25("h5", { children: x.rule.name ? `Rule: ${x.rule.name}` : "Rule" }),
      /* @__PURE__ */ jsx25(Tags, { tags: x.rule.tags }),
      x.rule.description && /* @__PURE__ */ jsx25(Paragraphs, { text: x.rule.description }),
      x.rule.background && /* @__PURE__ */ jsx25(Background, { steps: x.rule.background }),
      /* @__PURE__ */ jsx25(Items, { list: x.items, changed })
    ] }, i) : /* @__PURE__ */ jsx25(Case, { c: x.c, n: x.n }, `case ${x.n}`)
  );
}
var Gherkin = memo6(function Gherkin2({ body, changed = null }) {
  if (body.error) return /* @__PURE__ */ jsxs18("p", { className: "gk-error", children: [
    "This file could not be parsed: ",
    body.error
  ] });
  return /* @__PURE__ */ jsxs18("div", { className: "gk", children: [
    /* @__PURE__ */ jsx25(Tags, { tags: body.tags }),
    body.background && /* @__PURE__ */ jsx25(Background, { steps: body.background }),
    /* @__PURE__ */ jsx25(Items, { list: numbered(body.items), changed })
  ] });
});

// src/doc/Page.jsx
import { Fragment as Fragment16, jsx as jsx26, jsxs as jsxs19 } from "react/jsx-runtime";
function Tag2({ tag }) {
  const handlers = usePreview(tag.why ? { why: tag.why } : null, { tap: "only" });
  const inPreview = usePlace() === "preview";
  const says = Boolean(tag.why) && !inPreview;
  const Box2 = says ? "button" : "span";
  const button = says ? { type: "button", "data-why": "", "aria-description": plainText(tag.why.text), ...handlers } : {};
  if (tag.icon)
    return /* @__PURE__ */ jsxs19(Box2, { ...button, className: `doc-kind${tag.tone ? ` doc-tag-${tag.tone}` : ""}`, title: tag.title ?? void 0, children: [
      /* @__PURE__ */ jsx26(Icon, { name: tag.icon }),
      tag.text ? /* @__PURE__ */ jsx26("span", { children: /* @__PURE__ */ jsx26(Refs, { text: tag.text }) }) : /* @__PURE__ */ jsx26("span", { className: "doc-sr-only", children: tag.title ?? tag.icon })
    ] });
  return /* @__PURE__ */ jsxs19(Box2, { ...button, className: `doc-tag${tag.tone ? ` doc-tag-${tag.tone}` : ""}${tag.dot ? " doc-tag-dotted" : ""}`, title: tag.title ?? void 0, children: [
    tag.dot && /* @__PURE__ */ jsx26("span", { className: `doc-dot doc-dot-${tag.dot}`, "aria-hidden": "true" }),
    /* @__PURE__ */ jsx26(Refs, { text: tag.text })
  ] });
}
function Tags2({ tags }) {
  return (tags ?? []).map((tag, i) => /* @__PURE__ */ jsx26(Tag2, { tag }, i));
}
var plainText = (s) => paragraphsOf(s).join(" ").replace(/\s*\n\s*/g, " ").replace(/`([^`]*)`/g, "$1").replace(/\{([^{}\s]+)\}/g, "$1");
var isLink = (v) => v !== null && typeof v === "object" && typeof v.href === "string";
function LinkValue({ v }) {
  return /^https?:\/\//i.test(v.href) ? /* @__PURE__ */ jsx26("a", { href: v.href, children: /* @__PURE__ */ jsx26(Refs, { text: v.text ?? v.href, control: true }) }) : /* @__PURE__ */ jsx26("code", { children: /* @__PURE__ */ jsx26(Refs, { text: v.text ?? v.href }) });
}
var markOf = (v) => v !== null && typeof v === "object" && !isLink(v) ? v.mark ?? null : null;
function CheckLine({ v, list }) {
  return /* @__PURE__ */ jsxs19("li", { className: "doc-line-check", children: [
    /* @__PURE__ */ jsx26("span", { className: "doc-level-mark", children: v.label ?? "Check" }),
    " ",
    list != null && /* @__PURE__ */ jsxs19(Fragment16, { children: [
      /* @__PURE__ */ jsxs19("span", { className: "doc-line-list", children: [
        list,
        ":"
      ] }),
      " "
    ] }),
    /* @__PURE__ */ jsx26("span", { className: "doc-line-text", children: /* @__PURE__ */ jsx26(InlineProse, { text: v.text }) }),
    v.why && /* @__PURE__ */ jsxs19(Fragment16, { children: [
      " ",
      /* @__PURE__ */ jsx26("span", { className: "doc-line-why", children: /* @__PURE__ */ jsx26(InlineProse, { text: v.why }) })
    ] })
  ] });
}
function FieldLine({ v }) {
  const mark = markOf(v);
  if (mark === "check") return /* @__PURE__ */ jsx26(CheckLine, { v });
  if (mark === "routine") {
    const label = v.label ?? "Routine";
    return /* @__PURE__ */ jsxs19("li", { className: "doc-line-routine", title: v.why ? `${label}: ${plainText(v.why)}` : label, children: [
      /* @__PURE__ */ jsxs19("span", { className: "doc-sr-only", children: [
        label,
        ": "
      ] }),
      /* @__PURE__ */ jsx26(InlineProse, { text: v.text })
    ] });
  }
  return /* @__PURE__ */ jsx26("li", { children: isLink(v) ? /* @__PURE__ */ jsx26(LinkValue, { v }) : /* @__PURE__ */ jsx26(InlineProse, { text: v !== null && typeof v === "object" ? v.text : v }) });
}
function FieldValue({ f }) {
  if (Array.isArray(f.value))
    return !f.value.length && f.empty != null ? /* @__PURE__ */ jsx26("span", { className: "doc-empty", children: f.empty }) : /* @__PURE__ */ jsx26("ul", { children: f.value.map((v, j) => /* @__PURE__ */ jsx26(FieldLine, { v }, j)) });
  return isLink(f.value) ? /* @__PURE__ */ jsx26(LinkValue, { v: f.value }) : /* @__PURE__ */ jsx26(InlineProse, { text: f.value });
}
function Cols({ fields }) {
  return /* @__PURE__ */ jsx26("div", { className: "doc-cols", children: fields.map((f, i) => /* @__PURE__ */ jsxs19("div", { className: "doc-col", children: [
    /* @__PURE__ */ jsx26("h5", { children: /* @__PURE__ */ jsx26(Refs, { text: f.label }) }),
    /* @__PURE__ */ jsx26(FieldValue, { f })
  ] }, i)) });
}
var Fields2 = memo7(function Fields3({ fields }) {
  if (!(fields ?? []).length) return null;
  const runs = [];
  for (const f of fields) {
    const col = f.heading ? "heading" : f.col ? "col" : "dl";
    if (!runs.length || runs[runs.length - 1].col !== col) runs.push({ col, fields: [] });
    runs[runs.length - 1].fields.push(f);
  }
  return runs.map(
    (r, k) => r.col === "heading" ? /* @__PURE__ */ jsx26("div", { className: "doc-headed", children: r.fields.map((f, i) => /* @__PURE__ */ jsxs19("div", { className: "doc-col", children: [
      /* @__PURE__ */ jsx26("h5", { children: /* @__PURE__ */ jsx26(Refs, { text: f.label }) }),
      /* @__PURE__ */ jsx26(FieldValue, { f })
    ] }, i)) }, k) : r.col === "col" ? /* @__PURE__ */ jsx26(Cols, { fields: r.fields }, k) : /* @__PURE__ */ jsx26("dl", { className: "doc-fields", children: r.fields.map((f, i) => [
      /* @__PURE__ */ jsx26("dt", { children: f.label }, `t${i}`),
      /* @__PURE__ */ jsx26("dd", { children: /* @__PURE__ */ jsx26(FieldValue, { f }) }, `d${i}`)
    ]) }, k)
  );
});
var flaggedLines = (item) => (item.fields ?? []).flatMap((f) => Array.isArray(f.value) ? f.value.filter((v) => markOf(v) === "check").map((v) => ({ v, list: f.label })) : []);
var plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
function useFilled(open) {
  const [opened, setOpened] = useState10(false);
  const hydrated = useHydrated();
  if (open && hydrated && !opened) setOpened(true);
  return opened || open && hydrated;
}
var Elsewhere = ({ item }) => /* @__PURE__ */ jsx26("p", { children: /* @__PURE__ */ jsx26(ItemLink, { to: item.dom, children: /* @__PURE__ */ jsx26(Refs, { text: item.title, control: true }) }) });
function Cases({ item, copy, view, changed, children }) {
  const c = item.cases;
  const fold = useFold("cases", { drawn: Boolean(c.open) && !copy });
  const filled = useFilled(fold.open) || !copy;
  const mark = c.unreviewed ? caseMark(view) : null;
  return /* @__PURE__ */ jsxs19(Details, { fold, className: "doc-cases", "data-cases-fold": "", children: [
    /* @__PURE__ */ jsxs19("summary", { children: [
      c.summary != null ? /* @__PURE__ */ jsx26(InlineProse, { text: c.summary, control: true }) : c.body?.error ? "cases unavailable" : plural(casesCount(c), "test case"),
      mark && /* @__PURE__ */ jsx26("span", { className: "doc-case-state", "data-case-state": "", children: mark })
    ] }),
    /* @__PURE__ */ jsx26("div", { className: "doc-cases-body", children: filled ? /* @__PURE__ */ jsxs19(Fragment16, { children: [
      c.text && /* @__PURE__ */ jsx26(Prose, { text: c.text }),
      c.body && /* @__PURE__ */ jsx26(Gherkin, { body: c.body, changed })
    ] }) : /* @__PURE__ */ jsx26(Elsewhere, { item }) }),
    children
  ] });
}
var Brief = memo7(function Brief2({ brief }) {
  return /* @__PURE__ */ jsxs19("summary", { className: "doc-brief", children: [
    /* @__PURE__ */ jsx26("span", { className: "doc-brief-text", children: /* @__PURE__ */ jsx26(InlineProse, { text: brief.text, control: true }) }),
    brief.counts != null && /* @__PURE__ */ jsxs19(Fragment16, { children: [
      " ",
      /* @__PURE__ */ jsx26("span", { className: "doc-brief-counts", children: brief.counts })
    ] }),
    brief.flag != null && /* @__PURE__ */ jsxs19(Fragment16, { children: [
      " ",
      /* @__PURE__ */ jsx26("span", { className: "doc-to-check", children: brief.flag })
    ] })
  ] });
});
var CodeWithDocs = memo7(function CodeWithDocs2({ parts }) {
  return /* @__PURE__ */ jsx26("div", { className: "doc-code-parts", children: parts.map((p, i) => p.doc ? /* @__PURE__ */ jsx26("div", { className: "doc-comment", style: p.indent ? { "--i": p.indent } : void 0, children: /* @__PURE__ */ jsx26(Markdown, { tree: p.doc }) }, i) : /* @__PURE__ */ jsx26("pre", { className: "wrap", children: /* @__PURE__ */ jsx26(Code, { lines: p.lines }) }, i)) });
});
function CodeFold({ item }) {
  const narrow = useNarrow();
  if (!item.codeLines && !item.codeCites && !item.codeParts) return null;
  return /* @__PURE__ */ jsxs19(Fold, { kind: "code", className: "doc-code", drawn: Boolean(item.codeOpen) && !narrow, children: [
    /* @__PURE__ */ jsx26("summary", { children: item.codeLabel ?? "Declaration" }),
    item.codeCites ? /* @__PURE__ */ jsx26(CitedCode, { cites: item.codeCites }) : item.codeParts ? /* @__PURE__ */ jsx26(CodeWithDocs, { parts: item.codeParts }) : /* @__PURE__ */ jsx26("pre", { className: "wrap", children: /* @__PURE__ */ jsx26(Code, { lines: item.codeLines }) })
  ] });
}
var Blocks2 = ({ blocks, list = "b" }) => blocks.map((b, i) => /* @__PURE__ */ jsx26(Block, { block: b, at: `${list}${i}` }, i));
var Why = ({ item }) => item.why ? /* @__PURE__ */ jsx26("div", { className: "doc-why-line", children: /* @__PURE__ */ jsx26(Prose, { text: item.why }) }) : null;
var BriefBody = memo7(function BriefBody2({ item }) {
  return /* @__PURE__ */ jsxs19(Fragment16, { children: [
    item.body && /* @__PURE__ */ jsx26(Prose, { text: item.body }),
    /* @__PURE__ */ jsx26(Fields2, { fields: item.fields }),
    /* @__PURE__ */ jsx26(Blocks2, { blocks: item.blocks.filter((b) => !b.lead) }),
    /* @__PURE__ */ jsx26(CodeFold, { item })
  ] });
});
function Brieffed({ item, level, compact }) {
  const fold = useFold("body", { high: level === "high" });
  const filled = useFilled(fold.open) || !compact;
  const flagged = flaggedLines(item);
  return /* @__PURE__ */ jsxs19(Fragment16, { children: [
    /* @__PURE__ */ jsx26(Why, { item }),
    /* @__PURE__ */ jsx26(Blocks2, { blocks: item.blocks.filter((b) => b.lead), list: "lead" }),
    /* @__PURE__ */ jsxs19(Details, { fold, className: "doc-body", children: [
      /* @__PURE__ */ jsx26(Brief, { brief: item.brief }),
      /* @__PURE__ */ jsx26("div", { className: "doc-body-inner", children: filled ? /* @__PURE__ */ jsx26(BriefBody, { item }) : /* @__PURE__ */ jsx26(Elsewhere, { item }) })
    ] }),
    flagged.length > 0 && /* @__PURE__ */ jsx26("ul", { className: "doc-flags", children: flagged.map((f, i) => /* @__PURE__ */ jsx26(CheckLine, { v: f.v, list: f.list }, i)) })
  ] });
}
function ItemHead({ item, view, copy = false, onShow = null, collapsible = false, mark = null, tags = item.tags }) {
  const inPreview = usePlace() === "preview";
  const title = /* @__PURE__ */ jsx26(Refs, { text: item.title, control: copy });
  const named = item.code ? /* @__PURE__ */ jsx26("code", { children: title }) : title;
  return (
    // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-static-element-interactions -- the mouse's way to open it; the keyboard's is the "show" button
    /* @__PURE__ */ jsxs19(
      "div",
      {
        className: onShow ? "doc-head doc-opens" : "doc-head",
        "data-target-head": "flex",
        onClick: onShow ? (e) => {
          if (!e.target.closest("a, input, select, textarea, button")) onShow();
        } : void 0,
        children: [
          view && /* @__PURE__ */ jsx26(Acts, { view, how: "flex" }),
          view?.asks && !inPreview && /* @__PURE__ */ jsx26(CardState, { state: view.state }),
          view?.rated && /* @__PURE__ */ jsx26(LevelPill, { target: item.target, level: view.rating, outdated: view.ratedBefore }),
          /* @__PURE__ */ jsx26("h4", { children: copy ? /* @__PURE__ */ jsx26(ItemLink, { to: item.dom, icon: !(tags ?? []).some((t) => t.icon), preview: false, children: named }) : named }),
          /* @__PURE__ */ jsx26(Tags2, { tags }),
          item.levelMark && /* @__PURE__ */ jsx26(LevelMark, { mark: item.levelMark, view, about: item.about }),
          item.where && /* @__PURE__ */ jsx26("span", { className: "doc-where", children: /* @__PURE__ */ jsx26(Refs, { text: item.where }) }),
          onShow && // where only the head is the mouse's way to open it (a finished finding in a group), the button shows on focus
          /* @__PURE__ */ jsx26("button", { type: "button", className: collapsible ? "doc-show" : "doc-show doc-show-key", onClick: onShow, children: "show" }),
          mark
        ]
      }
    )
  );
}
function AlsoIn({ item, copy }) {
  const { document: document2, holders, copies } = useContext21(DocumentContext);
  const place = usePlace();
  const where = copies.get(item.dom);
  if (place !== "page" || !where?.length) return null;
  const section = (dom) => document2.sections.find((s) => s.dom === dom);
  if (copy) {
    const own = section(holders.get(item.dom)?.section);
    if (!own) return null;
    return /* @__PURE__ */ jsxs19("p", { className: "doc-also-in", children: [
      "Full card in ",
      /* @__PURE__ */ jsx26(ItemLink, { to: item.dom, preview: false, icon: false, children: sectionName(own) })
    ] });
  }
  return /* @__PURE__ */ jsxs19("p", { className: "doc-also-in", children: [
    "Also in ",
    where.map((dom, i) => /* @__PURE__ */ jsxs19(Fragment15, { children: [
      i > 0 && ", ",
      /* @__PURE__ */ jsx26(ItemLink, { to: dom, preview: false, icon: false, children: sectionName(section(dom)) })
    ] }, dom))
  ] });
}
var SAID = { note: NoteBox, finding: FindingBox };
function ItemControls({ item, view, copy }) {
  const inPreview = usePlace() === "preview";
  if (!view?.known || inPreview) return null;
  const kind = item.target.slice(0, item.target.indexOf(":"));
  const answerable = item.accepts.includes("answer") || Boolean(kind === "note" && view.answer?.answer);
  if (kind === "note" && !answerable && !item.accepts.includes("verdict")) return view.outcome ? /* @__PURE__ */ jsx26(OutcomeBlock, { view }) : null;
  const Box2 = kind === "note" || !copy ? SAID[kind] ?? (item.accepts.includes("cases") ? ReqBox : null) : null;
  return /* @__PURE__ */ jsxs19(Fragment16, { children: [
    Box2 && /* @__PURE__ */ jsx26(Box2, { view, answerable }),
    kind !== "on" && view.outcome && /* @__PURE__ */ jsx26(OutcomeBlock, { view })
  ] });
}
var levelOf = (item, view) => (view?.rated ? view.page : item.level) ?? null;
function ItemElement({ item, view, copy = false, inPreview = false, hidden = false, around, className = "", children }) {
  const { target } = item;
  const level = levelOf(item, view);
  const Tag3 = target && /^(note|finding):/.test(target) ? "aside" : "article";
  const landing = useLanding([copy ? null : `dom:${item.dom}`, target && `card:${target}`], { around });
  return /* @__PURE__ */ jsx26(
    Tag3,
    {
      className: `doc-item doc-${item.kindSlug}${copy ? " doc-occurrence" : ""}${className}${item.edge ? ` doc-edge-${item.edge}` : ""}`,
      id: copy || inPreview ? void 0 : item.dom,
      hidden,
      ...landing,
      "data-target": target,
      "data-card": target ? void 0 : `#${item.dom}`,
      "data-accepts": target ? item.accepts.join(" ") : void 0,
      "data-attention": target ? level ?? void 0 : void 0,
      "data-about": item.about,
      "data-cases": item.cases ? String(casesCount(item.cases)) : void 0,
      "data-rv-finished": copy ? void 0 : finishedState(view),
      "data-rv-done": view?.done ? view.asks && !goesAhead(view.state) ? "decided" : "" : void 0,
      children
    }
  );
}
var ItemCard = memo7(function ItemCard2({ item, compact, copy, grouped, tags, view, scope, folded, hidden, isTarget, row }) {
  const { hasLevels, collapse } = useDocument();
  const inPreview = usePlace() === "preview";
  const { setFold } = useContext21(FoldActionsContext);
  const outside = useContext21(AroundContext);
  const shown2 = foldId(scope, "shown");
  const around = useMemo11(() => [...outside, { id: shown2, open: !folded }], [outside, shown2, folded]);
  const mark = useMark(row);
  const changedCases = useMemo11(() => row?.change === "changed" && row.cases?.length ? new Set(row.cases.map((c) => c.label)) : null, [row]);
  const level = levelOf(item, view);
  const body = /* @__PURE__ */ jsxs19(Fragment16, { children: [
    item.brief ? /* @__PURE__ */ jsx26(Brieffed, { item, level, compact }) : /* @__PURE__ */ jsxs19(Fragment16, { children: [
      /* @__PURE__ */ jsx26(Blocks2, { blocks: item.blocks.filter((b) => b.lead), list: "lead" }),
      !compact && item.body && /* @__PURE__ */ jsx26(Prose, { text: item.body }),
      /* @__PURE__ */ jsx26(Why, { item }),
      !compact && /* @__PURE__ */ jsx26(Fields2, { fields: item.fields }),
      !compact && /* @__PURE__ */ jsx26(Blocks2, { blocks: item.blocks.filter((b) => !b.lead) })
    ] }),
    item.cases && /* @__PURE__ */ jsx26(Cases, { item, copy, view, changed: changedCases, children: copy && !inPreview && view?.known && view.level === "high" && item.accepts.includes("cases") && /* @__PURE__ */ jsx26(ReqBox, { view }) }),
    !item.brief && !compact && /* @__PURE__ */ jsx26(CodeFold, { item })
  ] });
  const className = [grouped || hasLevels && !collapse ? " doc-lv" : "", folded ? ` doc-folded-${folded}` : "", isTarget ? " doc-target" : "", mark.className].join("");
  return /* @__PURE__ */ jsx26(AroundContext.Provider, { value: around, children: /* @__PURE__ */ jsx26(ScopeContext.Provider, { value: scope, children: /* @__PURE__ */ jsxs19(ItemElement, { item, view, copy, hidden, around, className, children: [
    /* @__PURE__ */ jsx26(ItemHead, { item, view, copy, collapsible: hasLevels && collapse && !grouped, onShow: folded ? () => setFold(shown2, true) : null, mark: mark.tag, tags }),
    mark.box,
    /* @__PURE__ */ jsx26(AlsoIn, { item, copy }),
    copy && !inPreview ? /* @__PURE__ */ jsx26(PlaceContext.Provider, { value: "copy", children: body }) : body,
    /* @__PURE__ */ jsx26(ItemControls, { item, view, copy })
  ] }) }) });
}, (a, b) => Object.keys(a).every((k) => k === "view" ? sameView(a.view, b.view) : a[k] === b[k]));
function useItemView(item) {
  const review = useContext21(ReviewContext);
  if (!review) return null;
  return item.target ? viewOf(review, item.target) : { done: review.selection.get(`#${item.dom}`).done };
}
var Item = memo7(function Item2({ entry, grouped, headed = false, nth = 0 }) {
  const { document: document2 } = useContext21(DocumentContext);
  const { hasLevels, collapse } = document2;
  const item = document2.items[entryDom(entry)];
  const place = usePlace();
  const view = useItemView(item);
  const detail = useContext21(ViewContext);
  const folds = useContext21(FoldsContext);
  const leaves = useLeaves();
  const isHidden = useHidden();
  const target = useContext21(TargetContext);
  const comparison = useContext21(ComparisonContext);
  const outside = useContext21(ScopeContext);
  const own = isOwn(entry) && place === "page";
  const scope = own ? item.dom : within(outside, `${item.dom}${nth ? ` ${nth + 1}` : ""}`);
  const landed = useContext21(LandedContext) === scope && place !== "preview";
  const isTarget = own && target === item.dom;
  const row = own ? comparison?.rows.get(item.dom) ?? null : null;
  const inPage = place !== "preview";
  const left = inPage && (!landed && (own ? isHidden(item.dom) : leaves(item.target) && Boolean(view?.done)) || Boolean(comparison?.only) && !row);
  const tags = useMemo11(() => own && headed ? (item.tags ?? []).filter((t) => !t.group) : item.tags, [own, headed, item]);
  let folded = null;
  if (!isTarget && !folds[foldId(scope, "shown")]?.open) {
    if (own && finishedState(view)) folded = "done";
    if (item.target && hasLevels && collapse && !grouped && hiddenInView(detail, levelOf(item, view))) folded = "view";
  }
  return /* @__PURE__ */ jsx26(ItemCard, { item, compact: Boolean(entry.compact), copy: !own, grouped, tags, view, scope, folded, hidden: left, isTarget: isTarget || landed, row });
});
var hasFlags = (item) => flaggedLines(item).length > 0;
var nounOf = (noun) => {
  if (Array.isArray(noun)) return (n) => n === 1 ? noun[0] : noun[1];
  const many = noun ?? "items";
  return (n) => n === 1 ? many.replace(/s$/, "") : many;
};
function LevelGroups({ block, list }) {
  const { items } = useDocument();
  const review = useContext21(ReviewContext);
  const ratings = review?.ratings;
  const isHidden = useHidden();
  const quiet = useContext21(ViewContext) !== "high";
  const rows = block.items.map((entry) => {
    const item = items[entryDom(entry)];
    const finding = Boolean(item.target?.startsWith("finding:"));
    const rated = ratings?.[item.target];
    const unrated = finding && !rated && (item.level == null || Boolean(review));
    const level = rated?.page ?? item.level ?? "normal";
    const waits = finding && level === "low" && review?.selection?.get(item.target).state === "open";
    return { entry, unrated, level: waits ? "normal" : level, flagged: hasFlags(item), shown: Boolean(entry.shown || item.shown) };
  });
  const skipped = (r) => r.level === "low" && !r.flagged && !r.shown;
  const entriesOf = (f) => rows.filter(f).map((r) => r.entry);
  const high = [...entriesOf((r) => r.level === "high"), ...entriesOf((r) => r.level !== "high" && (r.flagged || r.unrated))];
  const low = entriesOf(skipped);
  const normal = entriesOf((r) => r.level !== "high" && !r.flagged && !r.unrated && !skipped(r));
  const word = nounOf(block.noun);
  const goes = (entries) => entries.length > 0 && entries.every((e) => isOwn(e) && isHidden(e));
  const ahead = low.filter((e) => items[entryDom(e)].target?.startsWith("finding:") && review?.selection.get(items[entryDom(e)].target).state === "skip").length;
  const lowSays = ahead === 0 ? "" : ahead === low.length ? ` ${ahead === 1 ? "goes" : "go"} ahead without you` : `, ${ahead} of them going ahead without you`;
  return /* @__PURE__ */ jsxs19("div", { className: "doc-level-groups", children: [
    !high.length && !normal.length && block.empty ? /* @__PURE__ */ jsx26("p", { className: "doc-empty", children: block.empty }) : null,
    high.length > 0 && list(high),
    normal.length > 0 && /* @__PURE__ */ jsxs19(Fold, { kind: "normal", className: `doc-level-fold${quiet ? " doc-level-quiet" : ""}`, "data-fold": "normal", hidden: goes(normal), children: [
      /* @__PURE__ */ jsxs19("summary", { children: [
        normal.length,
        high.length ? " more" : "",
        " ",
        word(normal.length)
      ] }),
      list(normal)
    ] }),
    low.length > 0 && /* @__PURE__ */ jsxs19(Fold, { kind: "low", className: "doc-level-fold", "data-fold": "low", hidden: goes(low), children: [
      /* @__PURE__ */ jsxs19("summary", { children: [
        /* @__PURE__ */ jsx26(Icon, { name: "skip" }),
        `${low.length} ${word(low.length)} rated Skip${lowSays}`
      ] }),
      list(low)
    ] })
  ] });
}
var PREVIEWED = 6;
function Items2({ block }) {
  const { fold } = block;
  const inPreview = usePlace() === "preview";
  const entries = inPreview ? block.items.slice(0, PREVIEWED) : block.items;
  const grouped = block.group === "level";
  const nth = (e) => isOwn(e) ? 0 : entries.slice(0, entries.indexOf(e)).filter((x) => x.ref === e.ref).length;
  const list = (es) => /* @__PURE__ */ jsx26("div", { className: block.ruled ? "doc-items doc-ruled" : "doc-items", children: es.map((e) => /* @__PURE__ */ jsx26(Item, { entry: e, nth: nth(e), grouped, headed: block.title != null }, isOwn(e) ? e : `copy ${e.ref} ${nth(e)}`)) });
  if (grouped && !inPreview) return /* @__PURE__ */ jsx26(LevelGroups, { block, list });
  if (entries.length < block.items.length) {
    return /* @__PURE__ */ jsxs19(Fragment16, { children: [
      list(entries),
      /* @__PURE__ */ jsx26("p", { className: "doc-empty", children: `and ${block.items.length - entries.length} more` })
    ] });
  }
  const open = fold ? entries.slice(0, fold.after) : entries;
  const folded = fold ? entries.slice(fold.after) : [];
  return /* @__PURE__ */ jsxs19(Fragment16, { children: [
    list(open),
    folded.length > 0 && /* @__PURE__ */ jsxs19(Fold, { kind: "more", className: "doc-fold", children: [
      /* @__PURE__ */ jsx26("summary", { children: fold.label ?? `${folded.length} more` }),
      list(folded)
    ] })
  ] });
}
function ItemGroup({ block }) {
  const inPage = usePlace() === "page";
  const isHidden = useHidden();
  const comparison = useContext21(ComparisonContext);
  const gone = inPage && block.items.every((e) => isOwn(e) && (isHidden(e) || Boolean(comparison?.only) && !comparison.rows.has(e)));
  return /* @__PURE__ */ jsxs19("div", { className: "doc-item-group", hidden: gone, children: [
    /* @__PURE__ */ jsx26("h3", { className: "doc-item-group-title", children: /* @__PURE__ */ jsx26(Refs, { text: block.title }) }),
    block.text && /* @__PURE__ */ jsx26(Prose, { text: block.text }),
    /* @__PURE__ */ jsx26(Items2, { block })
  ] });
}
function FactValue({ value }) {
  if (Array.isArray(value))
    return /* @__PURE__ */ jsx26("ul", { children: value.map((v, i) => /* @__PURE__ */ jsx26("li", { children: /* @__PURE__ */ jsx26(FactValue, { value: v }) }, i)) });
  if (value !== null && typeof value === "object")
    return /* @__PURE__ */ jsx26("ul", { children: Object.entries(value).map(([k, v]) => /* @__PURE__ */ jsxs19("li", { children: [
      /* @__PURE__ */ jsx26("strong", { children: `${k}:` }),
      " ",
      /* @__PURE__ */ jsx26(FactValue, { value: v })
    ] }, k)) });
  return /* @__PURE__ */ jsx26(Prose, { text: value });
}
function FactsBlock({ block }) {
  const fields = (block.fields ?? []).filter((f) => f.value !== void 0);
  if (!fields.length) return null;
  if (block.cols) return /* @__PURE__ */ jsx26(Cols, { fields });
  return /* @__PURE__ */ jsx26("dl", { className: "doc-facts", children: fields.map((f, i) => [
    /* @__PURE__ */ jsx26("dt", { children: f.label }, `t${i}`),
    /* @__PURE__ */ jsx26("dd", { children: /* @__PURE__ */ jsx26(FactValue, { value: f.value }) }, `d${i}`)
  ]) });
}
function ListRow({ row }) {
  const state = useStateOf(row.target);
  return /* @__PURE__ */ jsxs19("li", { "data-state-row": row.target, "data-state": state, children: [
    row.target != null && /* @__PURE__ */ jsx26("span", { className: "doc-state", "data-state-of": row.target, "data-state": state, children: state && /* @__PURE__ */ jsx26(StateIcon, { state }) }),
    row.tag != null && /* @__PURE__ */ jsxs19(Fragment16, { children: [
      /* @__PURE__ */ jsx26(Tag2, { tag: { text: row.tag, tone: row.tone, icon: row.icon } }),
      " "
    ] }),
    /* @__PURE__ */ jsx26(InlineProse, { text: row.text, afterIcon: Boolean(row.tag != null && row.icon) }),
    row.why && /* @__PURE__ */ jsxs19(Fragment16, { children: [
      " ",
      /* @__PURE__ */ jsx26("span", { className: "doc-why", children: /* @__PURE__ */ jsx26(InlineProse, { text: row.why }) })
    ] }),
    (row.lines ?? []).length > 0 && /* @__PURE__ */ jsx26("ul", { className: "doc-sublines", children: row.lines.map((l, i) => /* @__PURE__ */ jsx26(ListRow, { row: l }, i)) })
  ] });
}
function ListBlock({ block }) {
  const rows = /* @__PURE__ */ jsx26("ul", { children: (block.rows ?? []).map((r, i) => /* @__PURE__ */ jsx26(ListRow, { row: r }, i)) });
  const count = block.count != null && /* @__PURE__ */ jsx26(OpenCount, { count: block.count, targets: block.targets ?? [] });
  if (block.callout)
    return /* @__PURE__ */ jsxs19("section", { className: "doc-callout", "aria-label": block.title ?? void 0, children: [
      block.title != null && /* @__PURE__ */ jsxs19("p", { className: "doc-callout-title", children: [
        block.title,
        count && /* @__PURE__ */ jsxs19(Fragment16, { children: [
          " ",
          count
        ] })
      ] }),
      rows
    ] });
  return /* @__PURE__ */ jsxs19("div", { className: "doc-list", children: [
    block.title != null && /* @__PURE__ */ jsxs19("h3", { children: [
      block.title,
      count && /* @__PURE__ */ jsxs19(Fragment16, { children: [
        " ",
        count
      ] })
    ] }),
    rows
  ] });
}
function StepsBlock({ block }) {
  return /* @__PURE__ */ jsx26("ol", { className: "doc-steps", children: (block.steps ?? []).map((st, i) => /* @__PURE__ */ jsxs19("li", { children: [
    /* @__PURE__ */ jsx26("h4", { children: /* @__PURE__ */ jsx26(Refs, { text: st.title }) }),
    st.text && /* @__PURE__ */ jsx26(Prose, { text: st.text }),
    st.line && /* @__PURE__ */ jsx26("p", { className: "doc-step-line", children: /* @__PURE__ */ jsx26(InlineProse, { text: st.line }) })
  ] }, i)) });
}
var Caption = ({ block }) => block.caption ? /* @__PURE__ */ jsx26("p", { className: "doc-caption", children: /* @__PURE__ */ jsx26(InlineProse, { text: block.caption }) }) : null;
function PartHead({ at, how }) {
  const review = useContext21(ReviewContext);
  const view = review && at != null ? viewOf(review, `at:${at}`) : null;
  return view ? /* @__PURE__ */ jsx26(PartActs, { view, how }) : null;
}
var PartActs = memo7(function PartActs2({ view, how }) {
  return /* @__PURE__ */ jsxs19(Fragment16, { children: [
    /* @__PURE__ */ jsx26(Acts, { view, how }),
    view.rated && /* @__PURE__ */ jsx26(LevelPill, { target: view.target, level: view.rating, outdated: view.ratedBefore })
  ] });
}, (a, b) => sameView(a.view, b.view));
function Approve({ at, accepts }) {
  const review = useContext21(ReviewContext);
  const inPreview = usePlace() === "preview";
  if (!review || inPreview || at == null || !accepts.includes("verdict")) return null;
  const view = viewOf(review, `at:${at}`);
  return view.known ? /* @__PURE__ */ jsx26(ApproveBox, { view }) : null;
}
var address = (at, accepts) => at != null ? { "data-target": `at:${at}`, "data-accepts": accepts.join(" ") } : {};
var COMMENT = ["comment"];
var Block = memo7(function Block2({ block, at: place = "b" }) {
  const inPage = usePlace() === "page";
  const outside = useContext21(ScopeContext);
  const scope = inPage && block.own ? block.own.dom : within(outside, block.own?.dom ?? place);
  let inner = /* @__PURE__ */ jsxs19(Fragment16, { children: [
    /* @__PURE__ */ jsx26(BlockBody, { block }),
    /* @__PURE__ */ jsx26(Caption, { block })
  ] });
  if (block.heading != null)
    inner = /* @__PURE__ */ jsxs19(Fragment16, { children: [
      /* @__PURE__ */ jsx26("h4", { className: "doc-block-heading", children: /* @__PURE__ */ jsx26(Refs, { text: block.heading }) }),
      inner
    ] });
  if (block.label != null)
    inner = /* @__PURE__ */ jsxs19("div", { className: "doc-labelled", children: [
      /* @__PURE__ */ jsx26("h5", { className: "doc-block-label", children: /* @__PURE__ */ jsx26(Refs, { text: block.label }) }),
      inner
    ] });
  if (block.folded != null)
    inner = /* @__PURE__ */ jsxs19(Fold, { kind: "marker", className: "doc-marker", children: [
      /* @__PURE__ */ jsx26("summary", { children: /* @__PURE__ */ jsx26(Refs, { text: block.folded, control: true }) }),
      /* @__PURE__ */ jsx26("div", { className: "doc-marker-body", children: inner })
    ] });
  return /* @__PURE__ */ jsx26(ScopeContext.Provider, { value: scope, children: block.own ? /* @__PURE__ */ jsx26(OwnBlock, { block, children: inner }) : inner });
});
function OwnBlock({ block, children }) {
  const inPage = usePlace() === "page";
  const { dom, at } = block.own;
  const accepts = block.accepts ?? COMMENT;
  const row = useContext21(ComparisonContext)?.rows.get(dom);
  const mark = useMark(inPage && row ? row : null, "block");
  const landing = useLanding([`dom:${dom}`, at != null && `card:at:${at}`]);
  return /* @__PURE__ */ jsxs19("div", { className: `doc-block doc-block-${block.block}${mark.className}`, id: inPage ? dom : void 0, ...landing, ...address(at, accepts), "data-target-head": at != null ? "row" : void 0, children: [
    mark.tag,
    mark.box,
    /* @__PURE__ */ jsx26(PartHead, { at, how: "row" }),
    children,
    /* @__PURE__ */ jsx26(Approve, { at, accepts })
  ] });
}
function BlockBody({ block }) {
  if (block.block === "prose") return /* @__PURE__ */ jsx26(Prose, { text: block.text });
  if (block.block === "code")
    return /* @__PURE__ */ jsx26("pre", { className: "doc-pre wrap", children: /* @__PURE__ */ jsx26(Code, { lines: block.lines }) });
  if (block.block === "diagram") return /* @__PURE__ */ jsx26(Diagram, { drawn: block.drawn });
  if (block.block === "items") return block.title == null ? /* @__PURE__ */ jsx26(Items2, { block }) : /* @__PURE__ */ jsx26(ItemGroup, { block });
  if (block.block === "fields") return /* @__PURE__ */ jsx26(FactsBlock, { block });
  if (block.block === "list") return /* @__PURE__ */ jsx26(ListBlock, { block });
  if (block.block === "steps") return /* @__PURE__ */ jsx26(StepsBlock, { block });
  return null;
}
function AcceptedHidden({ section }) {
  const { document: document2, holders } = useContext21(DocumentContext);
  const { chooseView } = useContext21(FiltersContext);
  const inSection = useMemo11(() => Object.keys(document2.items).filter((dom) => holders.get(dom)?.section === section), [document2, holders, section]);
  const n = useAcceptedHidden(inSection).length;
  const spot = useSpot([`hide:${section}`]);
  if (!n) return null;
  return /* @__PURE__ */ jsxs19("p", { className: "doc-accepted-hidden", role: "status", children: [
    /* @__PURE__ */ jsx26(EyeOff4, { "aria-hidden": "true", focusable: "false" }),
    `${n} accepted choice${n === 1 ? "" : "s"} hidden: they show under All. `,
    /* @__PURE__ */ jsx26("button", { type: "button", className: "rv-btn rv-small", ref: spot, onClick: () => chooseView("all"), children: "Show all" })
  ] });
}
function Section3({ section: s }) {
  const place = usePlace();
  const inPage = place === "page";
  const comparison = useContext21(ComparisonContext);
  const has = inPage && Boolean(comparison?.has.has(s.dom));
  const mark = useMark(inPage && comparison?.rows.get(s.dom) || null);
  const landing = useLanding([`dom:${s.dom}`, s.at != null && `card:at:${s.at}`], { at: s.dom });
  const body = /* @__PURE__ */ jsxs19(Fragment16, { children: [
    s.text && /* @__PURE__ */ jsx26(Prose, { text: s.text }),
    inPage && /* @__PURE__ */ jsx26(AcceptedHidden, { section: s.dom }),
    /* @__PURE__ */ jsx26(Blocks2, { blocks: s.blocks })
  ] });
  const { document: document2, holders } = useContext21(DocumentContext);
  const review = useContext21(ReviewContext);
  const isHidden = useHidden();
  const target = useContext21(TargetContext);
  const { items, other } = useMemo11(() => listed(s.blocks), [s]);
  const findings2 = items.filter((dom) => document2.items[dom].target?.startsWith("finding:"));
  const list = inPage && Boolean(review) && findings2.length > 0;
  const hidden = list ? findings2.filter(isHidden).length : 0;
  const inside = target !== s.dom && holders.get(target)?.section === s.dom;
  const short = hidden > 0 && !other && !inside && items.every(isHidden);
  const H = s.headed ? "h3" : "h2";
  return /* @__PURE__ */ jsx26(ScopeContext.Provider, { value: s.dom, children: /* @__PURE__ */ jsxs19("section", { className: `doc-section${mark.className}${has ? " chg-has" : ""}${short ? " doc-section-short" : ""}`, id: inPage ? s.dom : void 0, hidden: inPage && Boolean(comparison?.only) && !has, ...landing, ...address(s.at, s.accepts), children: [
    /* @__PURE__ */ jsxs19(H, { "data-target-head": s.at != null ? "" : void 0, children: [
      /* @__PURE__ */ jsx26(PartHead, { at: s.at, how: "head" }),
      s.num != null && /* @__PURE__ */ jsxs19(Fragment16, { children: [
        /* @__PURE__ */ jsxs19("span", { className: "num", children: [
          s.num,
          "."
        ] }),
        " "
      ] }),
      /* @__PURE__ */ jsx26(Refs, { text: s.title }),
      s.headed && s.count != null && /* @__PURE__ */ jsxs19(Fragment16, { children: [
        " ",
        /* @__PURE__ */ jsx26("small", { className: "doc-count", children: String(s.count) })
      ] }),
      mark.tag
    ] }),
    mark.box,
    list ? /* @__PURE__ */ jsxs19("div", { className: "doc-list-bar", children: [
      !short && /* @__PURE__ */ jsx26(Approve, { at: s.at, accepts: s.accepts }),
      /* @__PURE__ */ jsx26(HideApproved, { hidden, all: short, approved: s.at != null && review.index.answer(`at:${s.at}`)?.verdict === "accept" })
    ] }) : /* @__PURE__ */ jsx26(Approve, { at: s.at, accepts: s.accepts }),
    s.fold ? /* @__PURE__ */ jsxs19(Fold, { kind: "section", className: "doc-section-fold", children: [
      /* @__PURE__ */ jsx26("summary", { children: s.fold }),
      body
    ] }) : body,
    !short && /* @__PURE__ */ jsx26(Approve, { at: s.at, accepts: s.accepts })
  ] }) });
}
var Header = memo7(function Header2({ tools = null }) {
  const doc = useDocument();
  const { summaryTarget: at } = doc;
  const hydrated = useHydrated();
  const { nav } = useContext21(DocumentContext);
  const changes = useContext21(ChangesContext);
  const comparison = useContext21(ComparisonContext);
  const mark = useMark(comparison?.rows.get("top") ?? null, "block");
  const here = useMemo11(() => comparison && { ...comparison, only: false }, [comparison]);
  const landing = useLanding([at != null && `card:at:${at}`], { at: "top" });
  return /* @__PURE__ */ jsxs19("header", { className: `top${mark.className}`, id: "top", children: [
    doc.kicker && /* @__PURE__ */ jsxs19("p", { className: "kicker", children: [
      doc.kindIcon && /* @__PURE__ */ jsx26(Icon, { name: doc.kindIcon, size: 15 }),
      /* @__PURE__ */ jsx26(Refs, { text: doc.kicker })
    ] }),
    /* @__PURE__ */ jsxs19("div", { className: "doc-title-row", children: [
      /* @__PURE__ */ jsx26("h1", { children: doc.titleCode ? /* @__PURE__ */ jsx26("code", { children: doc.title }) : /* @__PURE__ */ jsx26(Refs, { text: doc.title }) }),
      hydrated && /* @__PURE__ */ jsx26(ReturnOffer, { name: doc.titleCode ? doc.title.trim() : doc.pageTitle ?? doc.title }),
      doc.status && /* @__PURE__ */ jsxs19("span", { className: `doc-status${doc.status.draft ? " doc-status-draft" : ""}`, children: [
        /* @__PURE__ */ jsx26(Icon, { name: doc.status.draft ? "draft" : "approved" }),
        doc.status.text
      ] }),
      /* @__PURE__ */ jsx26(LeftToDecide, {}),
      /* @__PURE__ */ jsx26("span", { className: "doc-tools", "data-head-tools": "", children: tools })
    ] }),
    doc.purpose && /* @__PURE__ */ jsx26("div", { className: "doc-purpose", children: /* @__PURE__ */ jsx26(Prose, { text: doc.purpose }) }),
    (doc.lines ?? []).map((l, i) => /* @__PURE__ */ jsxs19("p", { className: "doc-line", children: [
      l.label != null && /* @__PURE__ */ jsx26("strong", { children: l.label }),
      l.label != null && l.text ? " " : null,
      l.text != null && /* @__PURE__ */ jsx26(InlineProse, { text: l.text })
    ] }, i)),
    doc.summary && /* @__PURE__ */ jsxs19("div", { className: "summary", ...landing, ...address(at, COMMENT), "data-target-head": at != null ? "" : void 0, children: [
      /* @__PURE__ */ jsx26(PartHead, { at, how: "head" }),
      /* @__PURE__ */ jsx26("div", { className: "summary-text", children: /* @__PURE__ */ jsx26(Prose, { text: doc.summary }) }),
      at != null && /* @__PURE__ */ jsx26("span", { className: "summary-tags", children: mark.tag })
    ] }),
    mark.box,
    doc.summaryLive && /* @__PURE__ */ jsx26(SummaryLive, {}),
    /* @__PURE__ */ jsx26(ScopeContext.Provider, { value: "top", children: /* @__PURE__ */ jsx26(ComparisonContext.Provider, { value: here, children: /* @__PURE__ */ jsx26(Blocks2, { blocks: doc.topBlocks }) }) }),
    /* @__PURE__ */ jsxs19("p", { className: "counts", "data-progress-after": "", children: [
      doc.counts ?? null,
      doc.countsLink && /* @__PURE__ */ jsxs19(Fragment16, { children: [
        doc.counts ? " · " : null,
        /* @__PURE__ */ jsx26(ItemLink, { to: doc.countsLink.dom, children: doc.countsLink.text })
      ] })
    ] }),
    !nav && changes?.control
  ] });
});
var Main = memo7(function Main2() {
  const changes = useContext21(ChangesContext);
  return /* @__PURE__ */ jsxs19("main", { children: [
    /* @__PURE__ */ jsx26(KeepPlace, {}),
    changes?.strip,
    useDocument().sections.map((s) => /* @__PURE__ */ jsxs19(Fragment15, { children: [
      s.groupHead && /* @__PURE__ */ jsx26(GroupHead, { head: s.groupHead }),
      /* @__PURE__ */ jsx26(Section3, { section: s })
    ] }, s.dom))
  ] });
});
function GroupHead({ head }) {
  const landing = useLanding([`dom:${head.dom}`], { at: head.dom });
  return /* @__PURE__ */ jsx26("h2", { className: "doc-group-head", id: usePlace() === "page" ? head.dom : void 0, ...landing, children: head.title });
}

// src/doc/App.jsx
import { jsx as jsx27, jsxs as jsxs20 } from "react/jsx-runtime";
var KEPT2 = { storageSync: false, serializer: { parse: String, stringify: String } };
function useKeptChoice(key, choices, hydrated) {
  const [first] = choices;
  const [kept, keep] = useLocalStorageState3(key, KEPT2);
  const [chosen, setChosen] = useState11(null);
  if (hydrated && chosen === null) setChosen(choices.includes(kept) ? kept : first);
  const choose = useCallback7((next) => {
    setChosen(next);
    keep(next);
  }, [keep]);
  return [chosen ?? first, choose];
}
var VIEWS2 = ["default", "high", "all"];
var NONE3 = /* @__PURE__ */ new Set();
var HIDE = ["show", "hide"];
function PageState({ document: document2, children }) {
  const value = useMemo12(() => documentValue(document2), [document2]);
  const [spots] = useState11(createSpots);
  const hydrated = useHydrated();
  const [detail, chooseView] = useKeptChoice("review-view", VIEWS2, hydrated);
  const [approved, chooseApproved] = useKeptChoice("review-approved", HIDE, hydrated);
  const hideApproved = approved === "hide";
  const setHideApproved = useCallback7((on) => chooseApproved(on ? "hide" : "show"), [chooseApproved]);
  const [openOnly, setOpenOnly] = useState11(false);
  const review = useContext22(ReviewContext);
  const [held, setHeld] = useState11(NONE3);
  const more = review ? pendingTargets(review).filter((t) => !held.has(t)) : [];
  if (more.length) setHeld(/* @__PURE__ */ new Set([...held, ...more]));
  const filters = useMemo12(() => ({ openOnly, setOpenOnly, hideApproved, setHideApproved, chooseView, held }), [openOnly, hideApproved, setHideApproved, chooseView, held]);
  const view = hydrated && value.nav?.view === "ctl" ? detail : null;
  return /* @__PURE__ */ jsx27(DocumentContext.Provider, { value, children: /* @__PURE__ */ jsx27(SpotsContext.Provider, { value: spots, children: /* @__PURE__ */ jsx27(FiltersContext.Provider, { value: filters, children: /* @__PURE__ */ jsx27(ViewContext.Provider, { value: view, children: /* @__PURE__ */ jsx27(Folds, { view, children }) }) }) }) });
}
function PageTree({ indexHref = null, tools, served = false, first = null }) {
  const { nav } = useContext22(DocumentContext);
  const contents = useContents(nav);
  const inMenu = useInMenu();
  const hydrated = useHydrated();
  const view = useContext22(ViewContext);
  const review = useContext22(ReviewContext);
  const changes = useContext22(ChangesContext);
  const reading = useRef8(null);
  const list = (onGo) => /* @__PURE__ */ jsx27(Contents, { nav, contents, indexHref: hydrated ? indexHref : null, inMenu, onGo, reading });
  const hidden = useHiding();
  const at = nav?.sections.find((s) => s.dom === contents.where.section);
  return /* @__PURE__ */ jsxs20(HiddenContext.Provider, { value: hidden, children: [
    /* @__PURE__ */ jsx27(KindIcons, {}),
    nav && /* @__PURE__ */ jsx27(Menu, { inMenu, where: at ? `${at.num != null ? `${at.num}. ` : ""}${at.title}` : "", view, first: review ? review.selection.first : first, changes: changes?.tally ? changes : null, reading, children: list }),
    /* @__PURE__ */ jsxs20("div", { className: hydrated && served ? "page page-served" : "page", children: [
      /* @__PURE__ */ jsx27(Header, { tools }),
      /* @__PURE__ */ jsxs20("div", { className: "layout", children: [
        nav && !inMenu && list(),
        /* @__PURE__ */ jsx27(Main, {})
      ] })
    ] })
  ] });
}
var App = ({ document: document2 }) => /* @__PURE__ */ jsx27(PageState, { document: document2, children: /* @__PURE__ */ jsx27(PageTree, {}) });
export {
  App,
  PageState,
  PageTree
};

// Built by scripts/build.mjs (npm run build). Do not edit.

// src/doc/App.jsx
import { useMemo as useMemo4 } from "react";

// src/ui/Menu.jsx
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState as useState2 } from "react";
import { flushSync } from "react-dom";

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
var useNarrow = () => useMediaQuery("(max-width: 700px)");

// src/ui/PageShared.jsx
import { createContext, useContext, useMemo as useMemo2, useState } from "react";
import { jsx } from "react/jsx-runtime";
var nothing = () => {
};
var PageSharedContext = createContext({ first: null, setFirst: nothing, changes: null, setChanges: nothing, changesSlot: null, setChangesSlot: nothing });
var usePageShared = () => useContext(PageSharedContext);
function PageShared({ children }) {
  const [first, setFirst] = useState(null);
  const [changes, setChanges] = useState(null);
  const [changesSlot, setChangesSlot] = useState(null);
  const value = useMemo2(() => ({ first, setFirst, changes, setChanges, changesSlot, setChangesSlot }), [first, changes, changesSlot]);
  return /* @__PURE__ */ jsx(PageSharedContext.Provider, { value, children });
}

// src/ui/Menu.jsx
import { Fragment, jsx as jsx2, jsxs } from "react/jsx-runtime";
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
var BarIcon = () => /* @__PURE__ */ jsx2("svg", { width: "22", height: "22", viewBox: "0 0 22 22", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ jsx2("path", { d: "M3 6h16M3 11h16M3 16h16", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round" }) });
function Menu({ inMenu = false, where = "", view = null, onOpen, children = null }) {
  const btn = useRef(null);
  const dlg = useRef(null);
  const body = useRef(null);
  const closeBtn = useRef(null);
  const { first, changes } = usePageShared();
  const [open, setOpen] = useState2(false);
  const [used, setUsed] = useState2(false);
  const size = () => {
    const vv = window.visualViewport;
    const keyboard = vv && vv.scale <= 1.01 && window.innerHeight - vv.height > 120;
    if (keyboard) dlg.current.style.setProperty("--menu-h", `${Math.round(vv.height)}px`);
    else dlg.current.style.removeProperty("--menu-h");
  };
  const openMenu = () => {
    if (!inMenu || dlg.current.open) return;
    onOpen?.();
    size();
    flushSync(() => {
      setUsed(true);
      setOpen(true);
    });
    dlg.current.showModal();
    closeBtn.current.focus({ preventScroll: true });
    const cur = body.current.querySelector('a[aria-current="true"]') || body.current.querySelector("a[aria-current]");
    if (cur) body.current.scrollTop += cur.getBoundingClientRect().top - body.current.getBoundingClientRect().top - (body.current.clientHeight - cur.offsetHeight) / 2;
  };
  const closed = () => {
    if (!open) return;
    flushSync(() => setOpen(false));
    if (btn.current.offsetParent !== null || getComputedStyle(btn.current).display !== "none") btn.current.focus({ preventScroll: true });
  };
  const close = () => {
    if (!dlg.current?.open) return;
    dlg.current.close();
    closed();
  };
  const onClick = (e) => {
    if (e.target === dlg.current) {
      const r = dlg.current.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
      return;
    }
    const a = e.target.closest('a[href^="#"]');
    if (a && !a.getAttribute("target")) close();
  };
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("menu-on", inMenu);
    return () => document.documentElement.classList.remove("menu-on");
  }, [inMenu]);
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("menu-open", open);
    return () => document.documentElement.classList.remove("menu-open");
  }, [open]);
  const onBack = useEffectEvent(close);
  const onViewport = useEffectEvent(() => {
    if (open) size();
  });
  useEffect(() => {
    const vv = window.visualViewport;
    window.addEventListener("popstate", onBack);
    vv?.addEventListener("resize", onViewport);
    return () => {
      window.removeEventListener("popstate", onBack);
      vv?.removeEventListener("resize", onViewport);
    };
  }, []);
  if (open && !inMenu) setOpen(false);
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsxs("div", { className: "menu-bar", children: [
      /* @__PURE__ */ jsx2("button", { type: "button", className: "menu-btn", "aria-label": "Menu", "aria-haspopup": "dialog", "aria-expanded": open, ref: btn, onClick: openMenu, children: /* @__PURE__ */ jsx2(BarIcon, {}) }),
      /* @__PURE__ */ jsx2("span", { className: "menu-where", "aria-hidden": "true", children: where })
    ] }),
    inMenu && /* @__PURE__ */ jsxs("dialog", { className: "menu-dialog", "aria-label": "Contents", ref: dlg, onClick, onClose: closed, children: [
      /* @__PURE__ */ jsxs("div", { className: "menu-head", children: [
        /* @__PURE__ */ jsx2("span", { className: "menu-title", children: "Contents" }),
        /* @__PURE__ */ jsx2("button", { type: "button", className: "menu-close", "aria-label": "Close menu", ref: closeBtn, onClick: close, children: "×" }),
        /* @__PURE__ */ jsx2("p", { className: "menu-effect", "aria-live": "polite", children: used ? menuEffect({ view, first, changes }) : "" })
      ] }),
      /* @__PURE__ */ jsx2("div", { className: "menu-body", ref: body, children })
    ] })
  ] });
}

// src/doc/Contents.jsx
import { Fragment as Fragment2, useEffect as useEffect3, useLayoutEffect as useLayoutEffect2, useRef as useRef3, useState as useState4 } from "react";

// src/doc/Fold.jsx
import { useContext as useContext3, useEffect as useEffect2, useEffectEvent as useEffectEvent2, useRef as useRef2, useState as useState3 } from "react";

// src/doc/context.mjs
import { createContext as createContext2, useContext as useContext2 } from "react";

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

// src/doc/context.mjs
var DocumentContext = createContext2(null);
var useDocument = () => useContext2(DocumentContext).document;
var documentValue = (document2) => ({ document: document2, places: placesOf(document2), nav: navOf(document2) });
var ReviewContext = createContext2(null);
var ActionsContext = createContext2(null);
var OffContext = createContext2("");
var OpenPillContext = createContext2(null);
var ViewContext = createContext2(null);
var PreviewedContext = createContext2(null);
var PlaceContext = createContext2("page");
var usePlace = () => useContext2(PlaceContext);

// src/doc/Fold.jsx
import { jsx as jsx3 } from "react/jsx-runtime";
var FOLLOWS_VIEW = ["doc-marker", "doc-fold", "doc-section-fold"];
function openInView(view, { body = null, fold = null, follows = false, drawn = false }) {
  if (body) return body === "high" || view === "all";
  if (fold === "low") return view === "all";
  if (fold === "normal") return view !== "high";
  return follows ? view === "all" || drawn : null;
}
function Fold({ onOpen, open = false, ...props }) {
  const ref = useRef2(null);
  const view = useContext3(ViewContext);
  const [start] = useState3(() => {
    const follows = FOLLOWS_VIEW.includes(props.className);
    const inView = view && openInView(view, { body: props["data-body"], fold: props["data-fold"], follows, drawn: open });
    return inView == null ? null : { open: inView, drawn: follows ? String(open) : void 0 };
  });
  const opened = useEffectEvent2(() => {
    if (ref.current.open) onOpen?.();
  });
  useEffect2(opened, []);
  return /* @__PURE__ */ jsx3("details", { ...props, open: start ? start.open : open, "data-drawn-open": start?.drawn, ref, suppressHydrationWarning: true, onToggle: onOpen && ((e) => {
    if (e.target === e.currentTarget && e.currentTarget.open) onOpen();
  }) });
}

// src/doc/Contents.jsx
import { Fragment as Fragment3, jsx as jsx4, jsxs as jsxs2 } from "react/jsx-runtime";
var VIEWS = [
  ["high", "Must look"],
  ["default", "Normal"],
  ["all", "All"]
];
var HIDES = {
  high: "Hides the detail of items rated Maybe or Skip: folded away, or cut down to a heading with a Show button.",
  default: "Hides the detail of items rated Skip: folded away, or cut down to a heading with a Show button.",
  all: "Hides nothing: every fold of items and notes is open."
};
function ViewControl({ live, view, choose }) {
  const ref = useRef3(null);
  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = VIEWS.findIndex(([v]) => v === view);
    const next = VIEWS[(i + step + VIEWS.length) % VIEWS.length][0];
    choose(next);
    ref.current?.querySelector(`[data-view="${next}"]`)?.focus();
  };
  return /* @__PURE__ */ jsx4("div", { className: "view-ctl", role: "radiogroup", "aria-label": "Detail", hidden: !live, ref, onKeyDown, children: VIEWS.map(([v, label]) => /* @__PURE__ */ jsx4("button", { type: "button", role: "radio", "aria-checked": String(v === view), tabIndex: live ? v === view ? 0 : -1 : void 0, "data-view": v, onClick: () => choose(v), children: label }, v)) });
}
var Title = ({ item }) => item.code ? /* @__PURE__ */ jsx4("code", { children: item.title }) : item.title;
function Section({ s, current, item, open, onToggle }) {
  const head = /* @__PURE__ */ jsxs2(Fragment3, { children: [
    /* @__PURE__ */ jsxs2("a", { href: `#${s.dom}`, "aria-current": current ? "location" : void 0, children: [
      s.num != null && /* @__PURE__ */ jsxs2(Fragment3, { children: [
        /* @__PURE__ */ jsxs2("span", { className: "num", children: [
          s.num,
          "."
        ] }),
        " "
      ] }),
      s.title
    ] }),
    s.count != null && /* @__PURE__ */ jsxs2(Fragment3, { children: [
      " ",
      /* @__PURE__ */ jsx4("span", { className: "doc-count", children: String(s.count) })
    ] })
  ] });
  if (!s.items.length) return /* @__PURE__ */ jsx4("li", { children: head });
  return /* @__PURE__ */ jsx4("li", { children: /* @__PURE__ */ jsxs2("details", { suppressHydrationWarning: true, className: "toc-sec", open, onToggle: (e) => onToggle(s.dom, e.currentTarget.open), children: [
    /* @__PURE__ */ jsx4("summary", { children: head }),
    /* @__PURE__ */ jsx4("ul", { children: s.items.map((it) => /* @__PURE__ */ jsx4("li", { children: /* @__PURE__ */ jsx4("a", { href: `#${it.dom}`, "aria-current": it.dom === item ? "true" : void 0, children: /* @__PURE__ */ jsx4(Title, { item: it }) }) }, it.dom)) })
  ] }) });
}
function whereNow(sections) {
  const line = window.innerHeight * 0.3;
  let cur = null;
  for (const s of sections) {
    const n = document.getElementById(s.dom);
    if (n && n.getBoundingClientRect().top < line) cur = s;
  }
  if (!cur) cur = sections[0] ?? null;
  let item = null;
  for (const it of cur?.items ?? []) {
    const n = document.getElementById(it.dom);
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
var savedView = () => {
  try {
    const v = localStorage.getItem("review-view");
    if (v === "high" || v === "default" || v === "all") return v;
  } catch {
  }
  return "default";
};
function useContents(nav) {
  const [live, setLive] = useState4(false);
  const [view, setView] = useState4("default");
  const [where, setWhere] = useState4({ section: null, item: null });
  const [opened, setOpened] = useState4({});
  useLayoutEffect2(() => {
    setView(savedView());
    setLive(true);
  }, []);
  const choose = (v) => {
    try {
      localStorage.setItem("review-view", v);
    } catch {
    }
    setView(v);
  };
  useLayoutEffect2(() => {
    if (!live || nav?.view !== "ctl") return;
    document.documentElement.setAttribute("data-view", view);
    for (const n of document.querySelectorAll(".doc-item.rv-open")) n.classList.remove("rv-open");
    for (const d of document.querySelectorAll("details[data-body], details[data-fold]")) d.open = openInView(view, { body: d.getAttribute("data-body"), fold: d.getAttribute("data-fold") });
    for (const d of document.querySelectorAll(FOLLOWS_VIEW.map((c) => `main details.${c}`).join(", "))) {
      if (!d.hasAttribute("data-drawn-open")) d.setAttribute("data-drawn-open", String(d.open));
      d.open = openInView(view, { follows: true, drawn: d.getAttribute("data-drawn-open") === "true" });
    }
  }, [live, nav?.view, view]);
  useEffect3(() => {
    if (!live || !nav) return void 0;
    let queued = false;
    const mark = () => {
      queued = false;
      const now = whereNow(nav.sections);
      setWhere((was) => was.section === now.section && was.item === now.item ? was : now);
    };
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(mark);
    };
    mark();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [live, nav]);
  useEffect3(() => {
    if (where.section) setOpened((o) => o[where.section] ? o : { ...o, [where.section]: true });
  }, [where.section]);
  const onToggle = (dom, isOpen) => setOpened((o) => Boolean(o[dom]) === isOpen ? o : { ...o, [dom]: isOpen });
  return { live, view, choose, where, opened, onToggle };
}
function Contents({ nav, contents, indexHref = null, changesRef }) {
  const { live, view, choose, where, opened, onToggle } = contents;
  const listRef = useRef3(null);
  useEffect3(() => {
    const a = listRef.current?.querySelector(".toc-sec ul a[aria-current]");
    const side = a?.closest(".toc-nav");
    if (!a || !side || side.scrollHeight <= side.clientHeight || getComputedStyle(side).position !== "sticky") return;
    const r = a.getBoundingClientRect();
    const b = side.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) side.scrollTop += r.top - b.top - side.clientHeight / 3;
  }, [where.item]);
  return /* @__PURE__ */ jsxs2(Fragment3, { children: [
    indexHref && /* @__PURE__ */ jsx4("p", { className: "toc-index", children: /* @__PURE__ */ jsx4("a", { href: indexHref, children: "← All reviews" }) }),
    nav.view === "ctl" ? /* @__PURE__ */ jsxs2(Fragment3, { children: [
      /* @__PURE__ */ jsx4(ViewControl, { live, view, choose }),
      /* @__PURE__ */ jsx4("p", { className: "view-hint", hidden: !live, children: HIDES[view] })
    ] }) : /* @__PURE__ */ jsx4("p", { className: "view-none", children: "No attention ratings yet, so there is no detail filter and every item shows in full." }),
    /* @__PURE__ */ jsx4("div", { className: "chg-slot", ref: changesRef }),
    /* @__PURE__ */ jsxs2("details", { suppressHydrationWarning: true, className: "toc", open: true, ref: listRef, children: [
      /* @__PURE__ */ jsx4("summary", { children: "Contents" }),
      runsOf(nav.sections).map((run, i) => /* @__PURE__ */ jsxs2(Fragment2, { children: [
        run.group != null && /* @__PURE__ */ jsx4("p", { className: "toc-group", children: run.group }),
        /* @__PURE__ */ jsx4("ul", { children: run.sections.map((s) => /* @__PURE__ */ jsx4(
          Section,
          {
            s,
            current: where.section === s.dom,
            item: where.section === s.dom ? where.item : null,
            open: Boolean(opened[s.dom]),
            onToggle
          },
          s.dom
        )) })
      ] }, i))
    ] })
  ] });
}

// src/doc/Page.jsx
import { Fragment as Fragment9, memo, useContext as useContext10, useEffect as useEffect8, useMemo as useMemo3, useRef as useRef5, useState as useState8 } from "react";

// src/ui/Acts.jsx
import { useCallback, useContext as useContext4 } from "react";

// src/doc/icons.jsx
import {
  Ban,
  BadgeCheck,
  Blocks,
  Braces,
  Cable,
  CheckCheck,
  Circle,
  CircleCheck,
  CircleDot,
  CircleSlash,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Info,
  ListChecks,
  Lock,
  MessageSquare,
  Package,
  PencilLine,
  Server,
  Settings,
  SquareTerminal,
  StickyNote,
  TriangleAlert,
  Workflow,
  AppWindow
} from "lucide-react";
import { jsx as jsx5 } from "react/jsx-runtime";
var ICONS = {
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
  "no-go": Ban,
  note: StickyNote,
  decision: StickyNote,
  choice: StickyNote,
  finding: TriangleAlert,
  connection: Cable,
  export: Braces,
  document: FileText,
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
  // page status
  approved: BadgeCheck,
  draft: PencilLine,
  // controls
  comment: MessageSquare,
  settings: Settings
};
function Icon({ name, size = 14, className = "rv-icon", ...rest }) {
  const C = ICONS[name];
  return C ? /* @__PURE__ */ jsx5(C, { size, className, "aria-hidden": "true", focusable: "false", strokeWidth: 2, ...rest }) : null;
}

// src/ui/Acts.jsx
import { jsx as jsx6, jsxs as jsxs3 } from "react/jsx-runtime";
function Acts({ view, how }) {
  const { openPanel, anchorActs } = useContext4(ActionsContext);
  const preview = useContext4(PreviewedContext);
  const { target, name, comments, outcome, questions, waiting, fresh } = view;
  const anchor = useCallback((el) => preview ? void 0 : anchorActs(target, el), [anchorActs, target, preview]);
  if (!view.known || preview && target.startsWith("at:")) return null;
  const total = comments + (outcome && !comments ? 1 : 0) + questions;
  const parts = [];
  if (comments) parts.push("your comment");
  if (outcome) parts.push("the outcome");
  if (questions) parts.push(`${questions} question${questions === 1 ? "" : "s"}${waiting ? ` (${waiting} waiting)` : ""}`);
  if (fresh) parts.push(`${fresh} new`);
  return /* @__PURE__ */ jsx6("span", { className: `ia-acts ia-${how}`, "data-target": target, children: /* @__PURE__ */ jsxs3(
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
        /* @__PURE__ */ jsx6(Icon, { name: "comment", size: 15 }),
        total ? /* @__PURE__ */ jsx6("span", { className: "ia-count", children: String(total) }) : null,
        fresh ? /* @__PURE__ */ jsx6("span", { className: "ia-new-tag", children: "new" }) : null
      ]
    }
  ) });
}

// src/ui/ItemState.jsx
import { useContext as useContext5 } from "react";

// src/select-review.mjs
var reviewedNow = (a) => Boolean(a && a.cases === "reviewed" && !a.casesChanged);
var STATE_LABEL = { open: "Open", decided: "Decided", fixed: "Fixed", moot: "Moot", skip: "Rated Skip" };
var NOTHING = Object.freeze({ state: "decided", level: null, needsCases: false, listId: null, done: true });

// src/ui/ItemState.jsx
import { Fragment as Fragment4, jsx as jsx7, jsxs as jsxs4 } from "react/jsx-runtime";
var useSelection = () => useContext5(ReviewContext)?.selection ?? null;
var useStateOf = (target) => {
  const selection = useSelection();
  return selection?.targets[target]?.state;
};
function StateIcon({ state }) {
  return /* @__PURE__ */ jsxs4(Fragment4, { children: [
    /* @__PURE__ */ jsx7(Icon, { name: state, size: 15 }),
    /* @__PURE__ */ jsx7("span", { className: "doc-sr-only", children: STATE_LABEL[state] })
  ] });
}
var CardState = ({ state }) => /* @__PURE__ */ jsx7("span", { className: "doc-state doc-card-state", "data-state": state, title: STATE_LABEL[state], children: /* @__PURE__ */ jsx7(StateIcon, { state }) });
var leftText = ({ left }) => left ? `${left} left to decide` : "All decided";
function LeftToDecide() {
  const selection = useSelection();
  return /* @__PURE__ */ jsx7("span", { className: "doc-left", "data-left-count": "", "data-done": selection && !selection.left ? "" : void 0, children: selection && /* @__PURE__ */ jsxs4(Fragment4, { children: [
    selection.left ? null : /* @__PURE__ */ jsx7(Icon, { name: "decided" }),
    leftText(selection)
  ] }) });
}
function OpenCount({ count, targets }) {
  const selection = useSelection();
  const { open, total } = selection && targets.length ? selection.count(targets) : {};
  return /* @__PURE__ */ jsx7("span", { className: "doc-list-count", "data-open-count": targets.length ? "" : void 0, children: total === void 0 ? String(count) : open ? `${open} of ${total} left` : /* @__PURE__ */ jsxs4(Fragment4, { children: [
    /* @__PURE__ */ jsx7(Icon, { name: "decided" }),
    " all decided"
  ] }) });
}
function SummaryLive() {
  const { targets, one, many } = useDocument().summaryLive;
  const selection = useSelection();
  const open = selection ? selection.count(targets).open : 0;
  return /* @__PURE__ */ jsx7("p", { className: "summary-live", "data-live-left": "", hidden: !open, children: open ? (open === 1 ? one : many).replace("{n}", String(open)) : null });
}

// src/ui/item-view.mjs
var isDecision = (target) => /^(note|finding):/.test(target);
function viewOf(review, target) {
  const { index, selection, ratings, fails, adopted } = review;
  const answer = index.answer(target);
  const questions = index.questions(target);
  const { state, level, needsCases, listId } = selection.get(target);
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
    done: Boolean(selection.targets[target]?.done),
    // nothing in it is open, so Hide finished items leaves it out
    rated: Boolean(rating),
    rating: rating ? rating.level : null,
    page: rating ? rating.page : null,
    // the level the rating gives it on the page, over the document's
    comments: answer && answer.comment ? 1 : 0,
    outcome: Boolean(answer && answer.outcomeHtml),
    outcomeNew,
    questions: questions.length,
    waiting: questions.filter((q) => q.status !== "answered").length,
    fresh: questions.filter(index.isNew).length + (outcomeNew ? 1 : 0),
    fail: fails[target] ?? null,
    adopted: adopted[target] ?? 0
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
import { useContext as useContext6, useId } from "react";
import { jsx as jsx8, jsxs as jsxs5 } from "react/jsx-runtime";
var LABEL = { review: "Look", maybe: "Maybe", skip: "Skip" };
var levelText = (level) => LABEL[level] || level;
function PillButton({ target, mark, className, title, children, ...rest }) {
  const { togglePill } = useContext6(ActionsContext);
  const key = useId();
  const open = useContext6(OpenPillContext)?.key === key;
  return /* @__PURE__ */ jsx8(
    "button",
    {
      type: "button",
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
function LevelPill({ target, level }) {
  return /* @__PURE__ */ jsxs5(PillButton, { target, className: "rv-att-pill", "data-level": level || "", title: `Attention: ${levelText(level)}. Click for why.`, children: [
    /* @__PURE__ */ jsx8(Icon, { name: level === "skip" ? "skip" : "review", size: 13 }),
    /* @__PURE__ */ jsx8("span", { children: levelText(level) || "?" }),
    /* @__PURE__ */ jsx8(Icon, { name: "info", size: 12, className: "rv-icon rv-att-info" })
  ] });
}
function LevelMark({ mark, view, about }) {
  if (!view?.target) return /* @__PURE__ */ jsx8("span", { className: "doc-level-mark", "data-level-mark": "", children: mark });
  if (view.rated) return null;
  return /* @__PURE__ */ jsx8(PillButton, { target: about ?? view.target, mark, className: "doc-level-mark rv-att-mark", "data-level-mark": "", title: `Attention: ${mark}. Click for why.`, children: mark });
}

// src/ui/NoteControls.jsx
import { useContext as useContext7, useEffect as useEffect4, useId as useId2, useState as useState6 } from "react";
import { flushSync as flushSync2 } from "react-dom";

// src/live/keys.mjs
function isSendKey(e, single) {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229 || e.repeat) return false;
  return Boolean(single || e.ctrlKey || e.metaKey);
}
function keyHint(single, verb, platform = typeof navigator !== "undefined" && navigator.platform || "") {
  const mod = /Mac|iPhone|iPad/.test(platform) ? "Cmd" : "Ctrl";
  return `${single ? "Enter" : `${mod}+Enter`} to ${verb}`;
}

// src/ui/session-draft.mjs
import { useState as useState5 } from "react";

// src/live/drafts.mjs
function createDrafts(prefix, storage = () => window.sessionStorage) {
  const full = (k) => `${prefix}${location.pathname}|${k}`;
  return {
    get(k) {
      try {
        return storage().getItem(full(k)) || "";
      } catch {
        return "";
      }
    },
    set(k, v) {
      try {
        if (v) storage().setItem(full(k), v);
        else storage().removeItem(full(k));
      } catch {
      }
    },
    clear(k) {
      try {
        storage().removeItem(full(k));
      } catch {
      }
    }
  };
}

// src/ui/session-draft.mjs
var drafts = createDrafts("review-draft:");
var read = (key) => (key ? drafts.get(key) : "") || null;
function useSessionDraft(key) {
  const [kept, setKept] = useState5(() => ({ key, value: read(key) }));
  let now = kept;
  if (kept.key !== key) {
    now = { key, value: read(key) };
    setKept(now);
  }
  const set = (v) => {
    if (!key) return;
    drafts.set(key, v);
    setKept({ key, value: v });
  };
  const clear = () => {
    if (!key) return;
    drafts.clear(key);
    setKept({ key, value: null });
  };
  return [now.value, set, clear];
}

// src/ui/NoteControls.jsx
import { jsx as jsx9, jsxs as jsxs6 } from "react/jsx-runtime";
var changedText = (a) => a.casesChanged === "unrecorded" ? "Marked checked before the page recorded what was read. Read the cases again, then tick the box." : "Changed since you marked the cases checked. Read them again, then tick the box.";
var FINISHED = { moot: "Moot: nothing to decide", fixed: "Fixed: nothing to decide" };
var finishedState = (view) => view?.target?.startsWith("finding:") && FINISHED[view.state] ? view.state : void 0;
function findingText(a, { state, listId }) {
  if (a.verdict === "overrule") return "Dismissed";
  if (a.verdict === "accept") return "Agreed";
  if (FINISHED[state]) return FINISHED[state];
  if (state === "decided") return "Agreed with the list";
  return listId ? "Agreed when you approve the list" : "Not decided";
}
var SAVED = "Saved";
var asKept = (s) => (s || "").replace(/\r\n?/g, "\n").trim();
function TextBox({ label, button, onSave, onSaved, saved = "", single = false, clear = false, draft, adopted = 0, className = "", answer = false }) {
  const off = useContext7(OffContext);
  const id = `rv-${useId2()}`;
  const [kept, setKept, clearKept] = useSessionDraft(draft || null);
  const [value, setValue] = useState6(() => kept || (clear ? "" : saved || ""));
  const [status, setStatus] = useState6("");
  const [dirty, setDirty] = useState6(Boolean(kept));
  const [sending, setSending] = useState6(null);
  const [box, setBox] = useState6(null);
  useEffect4(() => {
    if (clear || dirty || document.activeElement === box) return;
    setValue(saved || "");
  }, [saved]);
  const [adoptedSeen, setAdoptedSeen] = useState6(adopted);
  if (adopted !== adoptedSeen) {
    setAdoptedSeen(adopted);
    setDirty(false);
    if (!clear) setValue(saved || "");
  }
  const textNow = () => box.isConnected ? box.value : draft && drafts.get(draft) || box.value;
  function send() {
    if (off) {
      setStatus(off);
      return;
    }
    if (sending !== value) saveText(value);
  }
  function saveText(text) {
    flushSync2(() => setSending(text));
    Promise.resolve(onSave(text, setStatus, () => saveText(textNow()))).then((keep) => {
      setSending((s) => s === text ? null : s);
      if (keep === false) {
        setDirty(true);
        return;
      }
      if (textNow() !== text) return;
      setStatus(SAVED);
      setDirty(false);
      if (draft) clearKept();
      if (clear) setValue("");
      onSaved?.();
    });
  }
  const said = status === SAVED && !clear && asKept(value) !== asKept(saved) ? "" : status;
  const Box = single ? "input" : "textarea";
  return /* @__PURE__ */ jsxs6("div", { className: `rv-field${className ? ` ${className}` : ""}`, children: [
    /* @__PURE__ */ jsx9("label", { htmlFor: id, children: label }),
    /* @__PURE__ */ jsx9(
      Box,
      {
        id,
        className: "rv-text",
        ref: setBox,
        type: single ? "text" : void 0,
        rows: single ? void 0 : 3,
        value,
        "data-rv-answer": answer ? "" : void 0,
        onChange: (e) => {
          setValue(e.target.value);
          setDirty(true);
          setStatus("");
          if (draft) setKept(e.target.value);
        },
        onKeyDown: (e) => {
          if (!isSendKey(e, single)) return;
          e.preventDefault();
          send();
        }
      }
    ),
    /* @__PURE__ */ jsxs6("div", { className: "rv-row", children: [
      /* @__PURE__ */ jsx9("button", { type: "button", className: "rv-btn", disabled: off ? true : void 0, title: off || void 0, onClick: send, children: button }),
      /* @__PURE__ */ jsx9("span", { className: "rv-status", "aria-live": "polite", children: said }),
      /* @__PURE__ */ jsx9("span", { className: "rv-hint", children: keyHint(single, /^Send/.test(button) ? "send" : "save") })
    ] })
  ] });
}
function Wrap({ view, cls, children }) {
  const { target: id, fail } = view;
  return /* @__PURE__ */ jsxs6("div", { className: `rv ${cls}`, "data-rv": id, children: [
    children,
    fail ? /* @__PURE__ */ jsxs6("p", { className: "rv-fail", role: "alert", children: [
      /* @__PURE__ */ jsx9("span", { children: `Not saved: ${fail.message}. What you entered is kept. ` }),
      /* @__PURE__ */ jsx9("button", { type: "button", className: "rv-btn rv-small", onClick: () => fail.retry(), children: "Retry" })
    ] }) : null
  ] });
}
function Sender({ why = "", ...props }) {
  const off = useContext7(OffContext) || why;
  return /* @__PURE__ */ jsx9("button", { type: "button", className: "rv-btn", disabled: off ? true : void 0, title: off || void 0, ...props });
}
function NoteBox({ view, answerable }) {
  const { save } = useContext7(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  const [asking, setAsking] = useState6(false);
  if (answerable) {
    return /* @__PURE__ */ jsx9(Wrap, { view, cls: "rv-note", children: /* @__PURE__ */ jsx9(TextBox, { label: "Your answer", button: "Save answer", answer: true, saved: a.answer, adopted: view.adopted, draft: `${id}|answer`, onSave: (v, s, retry) => save(id, { answer: v }, s, { retry }) }) });
  }
  const verdict = (v) => {
    const same = a.verdict === v;
    if (v === "overrule" && !same && !a.comment) {
      setAsking(true);
      return;
    }
    setAsking(false);
    save(id, { verdict: same ? "" : v });
  };
  const overrule = (text, status, retry) => {
    const comment = text.trim();
    if (!comment) {
      status(" Say what to do instead first: an overrule needs it.");
      return false;
    }
    return save(id, { verdict: "overrule", comment }, status, { retry });
  };
  const skipped = view.state === "skip";
  return /* @__PURE__ */ jsxs6(Wrap, { view, cls: "rv-note", children: [
    skipped ? /* @__PURE__ */ jsx9("p", { className: "rv-skip", "data-rv-skip": "", children: "Rated Skip: goes ahead as chosen unless you overrule it" }) : null,
    /* @__PURE__ */ jsxs6("div", { className: "rv-row", role: "group", "aria-label": "Verdict", children: [
      /* @__PURE__ */ jsx9(Sender, { "data-verdict": "accept", "aria-pressed": String(a.verdict === "accept"), onClick: () => verdict("accept"), children: "Accept" }),
      /* @__PURE__ */ jsx9(Sender, { "data-verdict": "overrule", "aria-pressed": String(a.verdict === "overrule"), onClick: () => verdict("overrule"), children: "Overrule" }),
      /* @__PURE__ */ jsx9("span", { className: "rv-state", "data-rv-state": "", "aria-live": "polite", children: a.verdict === "accept" ? "Accepted" : a.verdict === "overrule" ? "Overruled" : "Not decided" })
    ] }),
    asking ? /* @__PURE__ */ jsxs6("div", { className: "rv-overrule", "data-rv-overrule": "", children: [
      /* @__PURE__ */ jsx9(TextBox, { label: "To overrule, say what to do instead", button: "Overrule", clear: true, draft: `${id}|overrule`, onSave: overrule, onSaved: () => setAsking(false) }),
      /* @__PURE__ */ jsx9("button", { type: "button", className: "rv-btn rv-small", onClick: () => setAsking(false), children: "Cancel" })
    ] }) : null
  ] });
}
function FindingBox({ view }) {
  const { save } = useContext7(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  return /* @__PURE__ */ jsx9(Wrap, { view, cls: "rv-finding", children: /* @__PURE__ */ jsxs6("div", { className: "rv-row", role: "group", "aria-label": "Finding", children: [
    /* @__PURE__ */ jsx9(Sender, { why: finishedState(view) ? "Fixed or moot: there is nothing to dismiss" : "", "data-verdict": "overrule", "aria-pressed": String(a.verdict === "overrule"), onClick: () => save(id, { verdict: a.verdict === "overrule" ? "" : "overrule" }), children: "Dismiss" }),
    /* @__PURE__ */ jsx9("span", { className: "rv-state", "data-rv-state": "", "aria-live": "polite", children: findingText(a, view) })
  ] }) });
}
function ApproveBox({ view }) {
  const { save } = useContext7(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  return /* @__PURE__ */ jsx9(Wrap, { view, cls: "rv-approve", children: /* @__PURE__ */ jsxs6("div", { className: "rv-row", role: "group", "aria-label": "The list", children: [
    /* @__PURE__ */ jsx9(Sender, { "data-verdict": "accept", "aria-pressed": String(a.verdict === "accept"), onClick: () => save(id, { verdict: a.verdict === "accept" ? "" : "accept" }), children: "Approve list" }),
    /* @__PURE__ */ jsx9("span", { className: "rv-state", "data-rv-state": "", "aria-live": "polite", children: a.verdict === "accept" ? "Approved: every finding not dismissed is agreed" : "Not approved yet" })
  ] }) });
}
function ReqBox({ view }) {
  const { save, tickCases } = useContext7(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  const high = view.level === "high";
  const off = useContext7(OffContext);
  const add = (text) => ({ missing: missing2 }) => ({ missing: missing2?.includes(text) ? missing2 : [...missing2 ?? [], text] });
  const remove = (i, text) => save(id, ({ missing: missing2 }) => {
    const list = (missing2 ?? []).slice();
    const at = list[i] === text ? i : list.indexOf(text);
    if (at >= 0) list.splice(at, 1);
    return { missing: list };
  });
  const missing = (a.missing || []).map((m, i) => (
    // eslint-disable-next-line react/no-array-index-key
    /* @__PURE__ */ jsxs6("li", { children: [
      /* @__PURE__ */ jsx9("span", { children: m }),
      " ",
      /* @__PURE__ */ jsx9(Sender, { className: "rv-btn rv-small", "aria-label": `Remove missing case: ${m}`, onClick: () => remove(i, m), children: "remove" })
    ] }, `${i}:${m}`)
  ));
  const changed = /* @__PURE__ */ jsx9("p", { className: "rv-changed", "data-rv-changed": "", hidden: !a.casesChanged, children: changedText(a) });
  if (!high) {
    return /* @__PURE__ */ jsxs6(Wrap, { view, cls: "rv-req rv-req-routine", children: [
      /* @__PURE__ */ jsx9("p", { className: "rv-reviewed", "data-rv-reviewed": "", hidden: !reviewedNow(a), children: "Cases checked" }),
      changed,
      /* @__PURE__ */ jsx9("ul", { className: "rv-missing", "data-rv-missing": "", "aria-label": "Missing cases", children: missing })
    ] });
  }
  return /* @__PURE__ */ jsxs6(Wrap, { view, cls: "rv-req", children: [
    /* @__PURE__ */ jsx9("div", { className: "rv-row", children: /* @__PURE__ */ jsxs6("label", { className: "rv-check", children: [
      /* @__PURE__ */ jsx9(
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
    /* @__PURE__ */ jsx9("ul", { className: "rv-missing", "data-rv-missing": "", children: missing }),
    /* @__PURE__ */ jsxs6("details", { className: "rv-more", children: [
      /* @__PURE__ */ jsx9("summary", { children: "add a missing case" }),
      /* @__PURE__ */ jsx9(
        TextBox,
        {
          label: "Add a missing case",
          button: "Add",
          single: true,
          clear: true,
          className: "rv-add-case",
          draft: `${id}|missing`,
          onSave: (v, s, retry) => v.trim() ? save(id, add(v.trim()), s, { retry }) : false
        }
      )
    ] })
  ] });
}

// src/ui/OutcomeBlock.jsx
import { useContext as useContext9, useEffect as useEffect6, useEffectEvent as useEffectEvent3, useRef as useRef4 } from "react";

// src/ui/Refs.jsx
import { createContext as createContext3, useContext as useContext8, useEffect as useEffect5, useSyncExternalStore as useSyncExternalStore2 } from "react";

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
var TAGS = /(<[^>]*>)/;
var refsInHtml = (html2) => html2.split(TAGS).flatMap((s, i) => i % 2 ? [] : refsIn(s));
function markRefs(html2, commitOf) {
  let inLink = false;
  return html2.split(TAGS).map((s, i) => {
    if (i % 2) {
      if (/^<\/?a[\s>]/i.test(s)) inLink = s[1] !== "/";
      return s;
    }
    return segments(s, false, commitOf).map((p) => typeof p === "string" ? p : `<span class="git-ref" data-git-ref="${p.ref}"${inLink ? "" : ' tabindex="0"'}>${p.ref}</span>`).join("");
  }).join("");
}

// src/ui/Refs.jsx
import { jsx as jsx10 } from "react/jsx-runtime";
var CommitsContext = createContext3(null);
var NEVER = () => () => {
};
function useCommits(refs) {
  const commits = useContext8(CommitsContext);
  useSyncExternalStore2(commits ? commits.subscribe : NEVER, commits ? commits.version : () => 0, () => 0);
  useEffect5(() => {
    if (commits) commits.lookUp(refs.split(","));
  }, [commits, refs]);
  return commits;
}
function Marked({ text, refs, compared, control }) {
  const commits = useCommits(refs);
  if (!commits) return text;
  return segments(text, compared, commits.commitOf).map((p, i) => typeof p === "string" ? p : /* @__PURE__ */ jsx10("span", { className: "git-ref", "data-git-ref": p.ref, tabIndex: control ? void 0 : 0, children: p.ref }, i));
}
function Refs({ text, compared = false, control = false }) {
  const s = text == null ? "" : String(text);
  const refs = refsIn(s, compared).join(",");
  return refs ? /* @__PURE__ */ jsx10(Marked, { text: s, refs, compared, control }) : s;
}
function MarkedCode({ html: html2, refs, className }) {
  const commits = useCommits(refs);
  return /* @__PURE__ */ jsx10("code", { className, dangerouslySetInnerHTML: { __html: commits ? markRefs(html2, commits.commitOf) : html2 } });
}
function Code({ html: html2 }) {
  const refs = refsInHtml(html2).join(",");
  return refs ? /* @__PURE__ */ jsx10(MarkedCode, { html: html2, refs }) : /* @__PURE__ */ jsx10("code", { dangerouslySetInnerHTML: { __html: html2 } });
}
var Html = ({ html: html2, className, tag: Tag2 = "div" }) => /* @__PURE__ */ jsx10(Tag2, { className, dangerouslySetInnerHTML: { __html: html2 || "" } });

// src/ui/thread-plan.mjs
function when(iso, now) {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (Number.isNaN(t)) return "";
  const s = Math.max(0, ((now == null ? Date.now() : now) - t) / 1e3);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString(void 0, { month: "short", day: "numeric", year: "numeric" });
}

// src/live/connection.mjs
var initial = { status: "connected", since: null, recovered: false };
function ago(ms) {
  const sec = Math.max(0, Math.round(ms / 1e3));
  if (sec < 60) return `${sec} s`;
  const min = Math.floor(sec / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}
function bannerText(s, now, text) {
  if (!s) return null;
  if (s.status === "connected") return s.recovered ? { role: "status", text: text.reconnected, tone: "ok" } : null;
  if (s.status === "expired") return { role: "alert", text: text.expired, tone: "bad" };
  const since = s.since != null && now != null ? text.since(ago(now - s.since)) : "";
  if (s.status === "error") return { role: "status", text: text.error + since, tone: "bad" };
  return { role: "status", text: text.lost + since, tone: "bad" };
}
var noticeInitial = { content: null, build: null, dismissed: false };
var noticeShows = (n) => Boolean(n && !n.dismissed && (n.content || n.build));

// src/ui/words.mjs
var wordsOf = (cfg) => {
  const w = cfg && cfg.words || {};
  return { agent: w.agent || "planner", work: w.work || "plan" };
};
var EXPIRED = "This page's address no longer works; the review server was probably restarted elsewhere";
var UNREACHABLE = "Can't reach the review server";
var connectionText = (words) => ({
  reconnected: "Reconnected",
  expired: `${EXPIRED}. Ask the ${words.agent} for the new address.`,
  error: "The review server reports an error. Nothing you enter is being saved. Retrying…",
  lost: "Lost contact with the review server. Nothing you enter is being saved. Reconnecting…",
  since: (ago2) => ` (lost ${ago2} ago)`
});
var banner = (s, now, words) => bannerText(s, now, connectionText(words));
function noticeText(n, words, { holding = false } = {}) {
  if (holding && n && n.content) n = { ...n, content: null, detail: void 0 };
  if (!noticeShows(n)) return null;
  return n.content ? `The ${words.work} has changed.${n.detail ? ` ${n.detail}` : ""}` : "The page has been updated. What you have typed is kept when you reload.";
}
function revisionBanner(r, words, { stale = false } = {}) {
  if (!r) return null;
  if (r.status === "holding") {
    const text = stale ? `The ${words.agent} is revising the ${words.work}. Reloading shows the last version from before the revision, which is newer than this page; the revised one comes when it is done.` : `The ${words.agent} is revising the ${words.work}. You are seeing the version from before the revision.`;
    return { role: "status", text, tone: "info" };
  }
  if (r.status === "unfinished") return { role: "status", text: `The ${words.agent}'s revision didn't finish cleanly${r.reason ? ` (${r.reason})` : ""}. You are seeing the files as they are now, which may be half-revised.`, tone: "bad" };
  return null;
}
function bannerWith(s, now, r, words, opts = {}) {
  const a = banner(s, now, words);
  const b = revisionBanner(r, words, opts);
  if (!a || !b) return a || b;
  return { role: a.role === "alert" || b.role === "alert" ? "alert" : "status", text: `${a.text} ${b.text}`, tone: a.tone === "ok" ? b.tone : a.tone };
}

// src/ui/ThreadView.jsx
import { Fragment as Fragment5, jsx as jsx11, jsxs as jsxs7 } from "react/jsx-runtime";
var cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
var pageWords = () => wordsOf(typeof window !== "undefined" ? window.REVIEW_SERVER : null);
function Label({ who, iso, now, fresh }) {
  const w = when(iso, now);
  return /* @__PURE__ */ jsxs7("p", { className: "th-k", children: [
    /* @__PURE__ */ jsx11("span", { className: "th-who", children: who }),
    w ? /* @__PURE__ */ jsx11("span", { className: "th-when", children: w }) : null,
    fresh ? /* @__PURE__ */ jsx11("span", { className: "th-new", children: "new" }) : null
  ] });
}
var Meta = ({ text }) => text ? /* @__PURE__ */ jsx11("p", { className: "th-meta", children: text }) : null;
function Outcome({ html: html2, resolved, fresh, now }) {
  return /* @__PURE__ */ jsxs7("section", { className: "th-blk th-them th-outcome", children: [
    /* @__PURE__ */ jsx11(Label, { who: "Outcome", iso: resolved, now, fresh }),
    /* @__PURE__ */ jsx11(Html, { className: "th-body", html: html2 })
  ] });
}
var FIELD = { verdict: "Verdict", answer: "Answer", comment: "Comment", quote: "Your words", date: "Said on" };
var VERDICT = { accept: "Accept", overrule: "Overrule" };
function Fields({ f }) {
  return /* @__PURE__ */ jsx11("dl", { className: "th-prop-fields", children: ["verdict", "answer", "comment", "quote", "date"].filter((k) => f && f[k]).map((k) => [
    /* @__PURE__ */ jsx11("dt", { children: FIELD[k] }, `${k}t`),
    /* @__PURE__ */ jsx11("dd", { className: "th-text", children: k === "verdict" ? VERDICT[f[k]] || f[k] : f[k] }, `${k}d`)
  ]) });
}
function PropBtn({ action, q, p, text, primary, off }) {
  const records = action !== "edit" && off;
  return /* @__PURE__ */ jsx11("button", { type: "button", className: `th-prop-btn${primary ? " th-prop-main" : ""}`, "data-prop": action, "data-q": q.id, "data-fp": p.fp, disabled: records ? true : void 0, title: records ? off : void 0, children: text });
}
function Status({ text }) {
  return text ? /* @__PURE__ */ jsx11("span", { className: "th-prop-status", role: "alert", children: text }) : /* @__PURE__ */ jsx11("span", { className: "th-prop-status", "aria-live": "polite" });
}
function Proposal({ item, now, readOnly, off }) {
  const { q } = item;
  const p = q.proposalView;
  const status = /* @__PURE__ */ jsx11(Status, { text: item.propStatus });
  if (p.status === "dismissed") {
    return /* @__PURE__ */ jsx11("section", { className: "th-prop th-prop-off", "aria-label": "Proposed answer, dismissed", children: /* @__PURE__ */ jsxs7("p", { className: "th-prop-row", children: [
      "Proposed answer dismissed.",
      readOnly ? null : /* @__PURE__ */ jsxs7(Fragment5, { children: [
        " ",
        /* @__PURE__ */ jsx11(PropBtn, { action: "restore", q, p, text: "Show it again", off }),
        status
      ] })
    ] }) });
  }
  if (p.kind === "decision") return /* @__PURE__ */ jsx11(Decision, { item, q, p, status, now, readOnly, off });
  const hasRecorded = p.recorded && Object.keys(p.recorded).length;
  const used = p.used && when(p.used, now);
  return /* @__PURE__ */ jsxs7("section", { className: `th-prop th-prop-${p.status}`, "aria-label": "Proposed answer", children: [
    /* @__PURE__ */ jsx11(Label, { who: "Proposed answer" }),
    /* @__PURE__ */ jsxs7("p", { className: "th-prop-on", children: [
      `${p.status === "used" || p.status === "changed" ? "For " : "Would record on "}${p.targetName}`,
      p.elsewhere ? /* @__PURE__ */ jsxs7(Fragment5, { children: [
        " ",
        /* @__PURE__ */ jsx11("strong", { children: "(not what you asked about)" })
      ] }) : null,
      ":"
    ] }),
    /* @__PURE__ */ jsx11(Fields, { f: p.fields }),
    p.status === "open" && p.replace ? /* @__PURE__ */ jsxs7(Fragment5, { children: [
      /* @__PURE__ */ jsx11("p", { className: "th-prop-on", children: "Recorded there now, which this would replace:" }),
      /* @__PURE__ */ jsx11(Fields, { f: p.recorded })
    ] }) : null,
    p.status === "stale" ? /* @__PURE__ */ jsxs7(Fragment5, { children: [
      /* @__PURE__ */ jsx11("p", { className: "th-prop-warn", children: `Out of date: ${p.reason}. ${p.gone ? "It can no longer be used." : "Check it with Edit first."}` }),
      hasRecorded ? /* @__PURE__ */ jsxs7(Fragment5, { children: [
        /* @__PURE__ */ jsx11("p", { className: "th-prop-on", children: "Recorded there now:" }),
        /* @__PURE__ */ jsx11(Fields, { f: p.recorded })
      ] }) : null
    ] }) : null,
    p.status === "used" ? /* @__PURE__ */ jsx11("p", { className: "th-prop-done", children: `Recorded${used ? ` ${used}` : ""}. Nothing else was changed.` }) : null,
    p.status === "changed" ? /* @__PURE__ */ jsx11("p", { className: "th-prop-done", children: "Recorded from this proposal, then changed by you." }) : null,
    !readOnly && (p.status === "open" || p.status === "stale") ? /* @__PURE__ */ jsxs7("div", { className: "th-prop-btns", children: [
      p.status === "open" ? /* @__PURE__ */ jsx11(PropBtn, { action: "use", q, p, text: item.propRetry === "use" ? "Retry" : p.replace ? "Replace" : "Use this", primary: true, off }) : null,
      p.gone ? null : /* @__PURE__ */ jsx11(PropBtn, { action: "edit", q, p, text: "Edit first", off }),
      /* @__PURE__ */ jsx11(PropBtn, { action: "dismiss", q, p, text: item.propRetry === "dismiss" ? "Retry dismiss" : "Dismiss", off }),
      status
    ] }) : null
  ] });
}
function Decision({ item, q, p, status, now, readOnly, off }) {
  const used = p.used && when(p.used, now);
  return /* @__PURE__ */ jsxs7("section", { className: `th-prop th-prop-${p.status}`, "aria-label": "Where you decided it", children: [
    /* @__PURE__ */ jsx11(Label, { who: "Where you decided it" }),
    /* @__PURE__ */ jsx11(Fields, { f: p.fields }),
    p.status === "stale" ? /* @__PURE__ */ jsx11("p", { className: "th-prop-warn", children: `Out of date: ${p.reason}. It can no longer be used.` }) : null,
    p.status === "used" ? /* @__PURE__ */ jsx11("p", { className: "th-prop-done", children: `Recorded as decided by you${used ? ` ${used}` : ""}.` }) : null,
    !readOnly && p.status === "open" ? /* @__PURE__ */ jsxs7("div", { className: "th-prop-btns", children: [
      /* @__PURE__ */ jsx11(PropBtn, { action: "use", q, p, text: item.propRetry === "use" ? "Retry" : "That’s it", primary: true, off }),
      /* @__PURE__ */ jsx11(PropBtn, { action: "dismiss", q, p, text: item.propRetry === "dismiss" ? "Retry dismiss" : "Not this", off }),
      status
    ] }) : null
  ] });
}
function Question({ item, now, readOnly, off, words }) {
  const { q } = item;
  return /* @__PURE__ */ jsxs7("div", { className: "th-qa", "data-qid": q.id, children: [
    /* @__PURE__ */ jsxs7("section", { className: "th-blk th-you th-question", children: [
      /* @__PURE__ */ jsx11(Label, { who: "You asked", iso: q.asked, now }),
      /* @__PURE__ */ jsx11("p", { className: "th-text", children: q.text })
    ] }),
    q.replyHtml ? /* @__PURE__ */ jsxs7(Fragment5, { children: [
      /* @__PURE__ */ jsxs7("section", { className: `th-blk th-them th-reply${item.fresh ? " th-fresh" : ""}`, children: [
        /* @__PURE__ */ jsx11(Label, { who: `${cap(words.agent)} replied`, iso: q.replied, now, fresh: item.fresh }),
        /* @__PURE__ */ jsx11(Meta, { text: q.replyHead }),
        /* @__PURE__ */ jsx11(Html, { className: "th-body", html: q.replyHtml }),
        /* @__PURE__ */ jsx11(Meta, { text: q.replyFoot })
      ] }),
      q.proposalView ? /* @__PURE__ */ jsx11(Proposal, { item, now, readOnly, off }) : q.proposalDropped ? /* @__PURE__ */ jsx11("p", { className: "th-prop-note", children: `A proposed answer came with this reply and was left out: ${q.proposalDropped}.` }) : null
    ] }) : /* @__PURE__ */ jsx11("p", { className: "th-wait", role: "status", children: item.waiting || "Waiting for a reply" })
  ] });
}
function ThreadView({ comment, outcomeHtml, resolved, outcomeFresh, questions = [], now, readOnly = false, propsOff = "", words = pageWords() }) {
  if (!comment && !outcomeHtml && !questions.length) return null;
  return /* @__PURE__ */ jsxs7("div", { className: "th", children: [
    comment || outcomeHtml ? (
      // the comment and what was done about it are one group
      /* @__PURE__ */ jsxs7("div", { className: "th-qa", children: [
        comment ? /* @__PURE__ */ jsxs7("section", { className: "th-blk th-you th-comment", children: [
          /* @__PURE__ */ jsx11(Label, { who: "You commented" }),
          /* @__PURE__ */ jsx11("p", { className: "th-text", children: comment })
        ] }) : null,
        outcomeHtml ? /* @__PURE__ */ jsx11(Outcome, { html: outcomeHtml, resolved, fresh: outcomeFresh, now }) : null
      ] })
    ) : null,
    questions.map((x, i) => /* @__PURE__ */ jsx11(Question, { item: x, now, readOnly, off: propsOff, words }, x.q.id || i))
  ] });
}

// src/ui/OutcomeBlock.jsx
import { jsx as jsx12 } from "react/jsx-runtime";
function OutcomeBlock({ view }) {
  const { markSeen } = useContext9(ActionsContext);
  const a = view.answer;
  const ref = useRef4(null);
  const key = `${a.outcomeHtml}|${a.resolved || ""}`;
  const read2 = useEffectEvent3(() => {
    if (view.outcomeNew) markSeen({ [`o:${view.target}`]: a.resolved || "yes" });
  });
  useEffect6(() => {
    if (typeof IntersectionObserver !== "function") {
      read2();
      return void 0;
    }
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((x) => x.isIntersecting)) return;
      watch.disconnect();
      read2();
    });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [key]);
  return /* @__PURE__ */ jsx12("div", { className: "ia-outcome", ref, children: /* @__PURE__ */ jsx12(ThreadView, { outcomeHtml: a.outcomeHtml, resolved: a.resolved, outcomeFresh: false }) });
}

// src/client/ReturnOffer.jsx
import { useEffect as useEffect7, useState as useState7 } from "react";

// src/client/place.mjs
import { flushSync as flushSync3 } from "react-dom";
var stableId = (id) => Boolean(id) && !/^(rv|ia)-/.test(id);
var shown = (el) => el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0;
function scrollAnchor(doc2 = document) {
  let best = null;
  for (const el of doc2.querySelectorAll("main [id], .top [id]")) {
    const r = el.getBoundingClientRect();
    if (!r.height || r.top > 1 || best && r.top <= best.top) continue;
    if (!stableId(el.id) || !shown(el) || getComputedStyle(el).position === "sticky") continue;
    best = { id: el.id, top: r.top };
  }
  return best ? { id: best.id, offset: -best.top } : null;
}

// src/client/ReturnOffer.jsx
import { jsx as jsx13, jsxs as jsxs8 } from "react/jsx-runtime";
var RETURN_AFTER = 2e4;
function readReturn(key) {
  try {
    const r = JSON.parse(localStorage.getItem(key) || "null");
    return r && typeof r.id === "string" && typeof r.at === "number" ? r : null;
  } catch {
    return null;
  }
}
function sectionTitle(el) {
  const s = el.closest ? el.closest("section") : null;
  const h = s && s.querySelector("h2");
  if (!h) return "";
  const t = [...h.childNodes].filter((n) => n.nodeType === 3 || n.classList && n.classList.contains("num")).map((n) => n.textContent).join("");
  return t.replace(/\s+/g, " ").trim().slice(0, 80);
}
function ReturnOffer({ name }) {
  const key = `review-return:${name}`;
  const [offer, setOffer] = useState7(null);
  const [gone, setGone] = useState7(null);
  useEffect7(() => {
    let moved = false;
    let timer = 0;
    const remember = () => {
      if (!moved) return;
      const a = scrollAnchor();
      const el = a && document.getElementById(a.id);
      if (!el) return;
      try {
        localStorage.setItem(key, JSON.stringify({ id: a.id, title: sectionTitle(el), y: window.scrollY, at: Date.now() }));
      } catch {
      }
    };
    const onScroll = () => {
      moved = true;
      clearTimeout(timer);
      timer = setTimeout(remember, 500);
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") remember();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", remember);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", remember);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [key]);
  useEffect7(() => {
    let timer = 0;
    const check = () => {
      if (location.hash || window.scrollY > window.innerHeight / 2) return;
      const r = readReturn(key);
      const el = r && document.getElementById(r.id);
      if (!el || Date.now() - r.at < RETURN_AFTER || !(r.y > window.innerHeight)) return;
      setOffer({ id: r.id, title: r.title, from: window.scrollY });
    };
    const onLoad = () => {
      timer = setTimeout(check, 60);
    };
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("load", onLoad);
    };
  }, [key]);
  useEffect7(() => {
    if (!offer || gone) return void 0;
    const onScroll = () => {
      if (Math.abs(window.scrollY - offer.from) > window.innerHeight) setGone("away");
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [offer, gone]);
  if (!offer) return null;
  const close = () => setGone("closed");
  return /* @__PURE__ */ jsxs8("p", { className: "rv-return", hidden: gone === "closed", style: gone === "away" ? { visibility: "hidden" } : void 0, children: [
    /* @__PURE__ */ jsx13("a", { className: "rv-go", href: `#${encodeURIComponent(offer.id)}`, onClick: close, children: `Back to where you were${offer.title ? `: ${offer.title}` : ""}` }),
    /* @__PURE__ */ jsx13("button", { type: "button", className: "rv-x", "aria-label": "Dismiss: back to where you were", onClick: close, children: "×" })
  ] });
}

// src/doc/Gherkin.jsx
import { Fragment as Fragment7 } from "react";

// src/doc/Prose.jsx
import { Fragment as Fragment6 } from "react";
import { jsx as jsx14 } from "react/jsx-runtime";
var PARTS = /(`[^`]*`|\{[^{}]+\})/;
function Inline({ text, control = false }) {
  const document2 = useDocument();
  const named = (name, to, label) => to ? /* @__PURE__ */ jsx14("a", { className: "ref", href: `#${to.dom}`, children: /* @__PURE__ */ jsx14("code", { children: /* @__PURE__ */ jsx14(Refs, { text: label, control: true }) }) }) : /* @__PURE__ */ jsx14("code", { children: /* @__PURE__ */ jsx14(Refs, { text: name, control }) });
  return String(text ?? "").replace(/\s*\n\s*/g, " ").split(PARTS).map((part, i) => {
    if (!part) return null;
    if (/^`[^`]*`$/.test(part)) {
      const name = part.slice(1, -1);
      return /* @__PURE__ */ jsx14(Fragment6, { children: named(name, linkOf(document2, name), name) }, i);
    }
    const ref = /^\{([^{}]+)\}$/.exec(part);
    const to = ref && linkOf(document2, ref[1]);
    if (to || ref && !/\s/.test(ref[1])) return /* @__PURE__ */ jsx14(Fragment6, { children: named(ref[1], to, to?.label ?? ref[1]) }, i);
    return /* @__PURE__ */ jsx14(Refs, { text: part, control }, i);
  });
}
var paragraphsOf = (text) => String(text ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
function Prose({ text }) {
  return paragraphsOf(text).map((p, i) => /* @__PURE__ */ jsx14("p", { children: /* @__PURE__ */ jsx14(Inline, { text: p }) }, i));
}
function InlineProse({ text, control }) {
  return /* @__PURE__ */ jsx14(Inline, { text: paragraphsOf(text).join(" "), control });
}

// src/doc/Gherkin.jsx
import { Fragment as Fragment8, jsx as jsx15, jsxs as jsxs9 } from "react/jsx-runtime";
var Paragraphs = ({ text }) => paragraphsOf(text).map((p, i) => /* @__PURE__ */ jsx15("p", { children: /* @__PURE__ */ jsx15(Refs, { text: p.replace(/\s*\n\s*/g, " ") }) }, i));
function Tags({ tags }) {
  if (!(tags ?? []).length) return null;
  return /* @__PURE__ */ jsx15("p", { className: "gk-tags", children: tags.map((t, i) => /* @__PURE__ */ jsxs9(Fragment7, { children: [
    i > 0 && " ",
    /* @__PURE__ */ jsx15("code", { children: t })
  ] }, i)) });
}
function Steps({ steps }) {
  return /* @__PURE__ */ jsx15("ol", { className: "gk-steps", children: (steps ?? []).map((s, i) => /* @__PURE__ */ jsxs9("li", { children: [
    /* @__PURE__ */ jsx15("span", { className: "gk-kw", children: s.keyword }),
    " ",
    /* @__PURE__ */ jsx15(Refs, { text: s.text }),
    s.table && /* @__PURE__ */ jsx15("table", { className: "gk-table", children: /* @__PURE__ */ jsx15("tbody", { children: s.table.map((r, j) => /* @__PURE__ */ jsx15("tr", { children: r.map((c, k) => /* @__PURE__ */ jsx15("td", { children: /* @__PURE__ */ jsx15(Refs, { text: c }) }, k)) }, j)) }) }),
    s.docString !== void 0 && /* @__PURE__ */ jsx15("pre", { children: /* @__PURE__ */ jsx15(Refs, { text: s.docString }) })
  ] }, i)) });
}
function Background({ steps }) {
  return /* @__PURE__ */ jsxs9("div", { className: "gk-background", children: [
    /* @__PURE__ */ jsx15("h6", { children: "Background" }),
    /* @__PURE__ */ jsx15(Steps, { steps })
  ] });
}
function Examples({ ex }) {
  const about = (ex.tags ?? []).length > 0 || Boolean(ex.description);
  return /* @__PURE__ */ jsxs9(Fragment8, { children: [
    about && /* @__PURE__ */ jsxs9("div", { className: "gk-examples-about", children: [
      /* @__PURE__ */ jsx15(Tags, { tags: ex.tags }),
      ex.description && /* @__PURE__ */ jsx15(Paragraphs, { text: ex.description })
    ] }),
    /* @__PURE__ */ jsxs9("table", { className: "gk-table gk-examples", children: [
      /* @__PURE__ */ jsx15("caption", { children: ex.name ? `Examples: ${ex.name}` : "Examples" }),
      /* @__PURE__ */ jsx15("thead", { children: /* @__PURE__ */ jsx15("tr", { children: (ex.header ?? []).map((h, i) => /* @__PURE__ */ jsx15("th", { children: h }, i)) }) }),
      /* @__PURE__ */ jsx15("tbody", { children: (ex.rows ?? []).map((r, i) => /* @__PURE__ */ jsx15("tr", { children: r.map((v, j) => /* @__PURE__ */ jsx15("td", { children: /* @__PURE__ */ jsx15(Refs, { text: v }) }, j)) }, i)) })
    ] })
  ] });
}
function Case({ c, n }) {
  return /* @__PURE__ */ jsxs9("section", { className: "gk-case", children: [
    /* @__PURE__ */ jsx15("h5", { children: /* @__PURE__ */ jsx15(Refs, { text: c.name ? `${c.keyword}: ${c.name}` : `${c.keyword} ${n}` }) }),
    /* @__PURE__ */ jsx15(Tags, { tags: c.tags }),
    c.description && /* @__PURE__ */ jsx15(Paragraphs, { text: c.description }),
    /* @__PURE__ */ jsx15(Steps, { steps: c.steps }),
    (c.examples ?? []).map((ex, i) => /* @__PURE__ */ jsx15(Examples, { ex }, i))
  ] });
}
function numbered(items, counter = { n: 0 }) {
  return (items ?? []).map((it) => it.kind === "rule" ? { rule: it, items: numbered(it.items, counter) } : { c: it, n: ++counter.n });
}
function Items({ list }) {
  return list.map(
    (x, i) => x.rule ? /* @__PURE__ */ jsxs9("section", { className: "gk-rule", children: [
      /* @__PURE__ */ jsx15("h5", { children: x.rule.name ? `Rule: ${x.rule.name}` : "Rule" }),
      /* @__PURE__ */ jsx15(Tags, { tags: x.rule.tags }),
      x.rule.description && /* @__PURE__ */ jsx15(Paragraphs, { text: x.rule.description }),
      x.rule.background && /* @__PURE__ */ jsx15(Background, { steps: x.rule.background }),
      /* @__PURE__ */ jsx15(Items, { list: x.items })
    ] }, i) : /* @__PURE__ */ jsx15(Case, { c: x.c, n: x.n }, i)
  );
}
function Gherkin({ body }) {
  if (body.error) return /* @__PURE__ */ jsxs9("p", { className: "gk-error", children: [
    "This file could not be parsed: ",
    body.error
  ] });
  return /* @__PURE__ */ jsxs9("div", { className: "gk", children: [
    /* @__PURE__ */ jsx15(Tags, { tags: body.tags }),
    body.background && /* @__PURE__ */ jsx15(Background, { steps: body.background }),
    /* @__PURE__ */ jsx15(Items, { list: numbered(body.items) })
  ] });
}

// src/doc/Page.jsx
import { Fragment as Fragment10, jsx as jsx16, jsxs as jsxs10 } from "react/jsx-runtime";
var html = (h) => ({ __html: h });
function Tag({ tag }) {
  if (tag.icon)
    return /* @__PURE__ */ jsxs10("span", { className: `doc-kind${tag.tone ? ` doc-tag-${tag.tone}` : ""}`, title: tag.title ?? void 0, children: [
      /* @__PURE__ */ jsx16(Icon, { name: tag.icon }),
      tag.text ? /* @__PURE__ */ jsx16("span", { children: /* @__PURE__ */ jsx16(Refs, { text: tag.text }) }) : /* @__PURE__ */ jsx16("span", { className: "doc-sr-only", children: tag.title ?? tag.icon })
    ] });
  return /* @__PURE__ */ jsxs10("span", { className: `doc-tag${tag.tone ? ` doc-tag-${tag.tone}` : ""}${tag.dot ? " doc-tag-dotted" : ""}`, title: tag.title ?? void 0, children: [
    tag.dot && /* @__PURE__ */ jsx16("span", { className: `doc-dot doc-dot-${tag.dot}`, "aria-hidden": "true" }),
    /* @__PURE__ */ jsx16(Refs, { text: tag.text })
  ] });
}
function Tags2({ tags }) {
  return (tags ?? []).map((tag, i) => /* @__PURE__ */ jsx16(Tag, { tag }, i));
}
var plainText = (s) => paragraphsOf(s).join(" ").replace(/\s*\n\s*/g, " ").replace(/`([^`]*)`/g, "$1").replace(/\{([^{}\s]+)\}/g, "$1");
var isLink = (v) => v !== null && typeof v === "object" && typeof v.href === "string";
function LinkValue({ v }) {
  return /^https?:\/\//i.test(v.href) ? /* @__PURE__ */ jsx16("a", { href: v.href, children: /* @__PURE__ */ jsx16(Refs, { text: v.text ?? v.href, control: true }) }) : /* @__PURE__ */ jsx16("code", { children: /* @__PURE__ */ jsx16(Refs, { text: v.text ?? v.href }) });
}
var markOf = (v) => v !== null && typeof v === "object" && !isLink(v) ? v.mark ?? null : null;
function CheckLine({ v, list }) {
  return /* @__PURE__ */ jsxs10("li", { className: "doc-line-check", children: [
    /* @__PURE__ */ jsx16("span", { className: "doc-level-mark", children: v.label ?? "Check" }),
    " ",
    list != null && /* @__PURE__ */ jsxs10(Fragment10, { children: [
      /* @__PURE__ */ jsxs10("span", { className: "doc-line-list", children: [
        list,
        ":"
      ] }),
      " "
    ] }),
    /* @__PURE__ */ jsx16("span", { className: "doc-line-text", children: /* @__PURE__ */ jsx16(InlineProse, { text: v.text }) }),
    v.why && /* @__PURE__ */ jsxs10(Fragment10, { children: [
      " ",
      /* @__PURE__ */ jsx16("span", { className: "doc-line-why", children: /* @__PURE__ */ jsx16(InlineProse, { text: v.why }) })
    ] })
  ] });
}
function FieldLine({ v }) {
  const mark = markOf(v);
  if (mark === "check") return /* @__PURE__ */ jsx16(CheckLine, { v });
  if (mark === "routine") {
    const label = v.label ?? "Routine";
    return /* @__PURE__ */ jsxs10("li", { className: "doc-line-routine", title: v.why ? `${label}: ${plainText(v.why)}` : label, children: [
      /* @__PURE__ */ jsxs10("span", { className: "doc-sr-only", children: [
        label,
        ": "
      ] }),
      /* @__PURE__ */ jsx16(InlineProse, { text: v.text })
    ] });
  }
  return /* @__PURE__ */ jsx16("li", { children: isLink(v) ? /* @__PURE__ */ jsx16(LinkValue, { v }) : /* @__PURE__ */ jsx16(InlineProse, { text: v !== null && typeof v === "object" ? v.text : v }) });
}
function FieldValue({ f }) {
  if (Array.isArray(f.value))
    return !f.value.length && f.empty != null ? /* @__PURE__ */ jsx16("span", { className: "doc-empty", children: f.empty }) : /* @__PURE__ */ jsx16("ul", { children: f.value.map((v, j) => /* @__PURE__ */ jsx16(FieldLine, { v }, j)) });
  return isLink(f.value) ? /* @__PURE__ */ jsx16(LinkValue, { v: f.value }) : /* @__PURE__ */ jsx16(InlineProse, { text: f.value });
}
function Cols({ fields }) {
  return /* @__PURE__ */ jsx16("div", { className: "doc-cols", children: fields.map((f, i) => /* @__PURE__ */ jsxs10("div", { className: "doc-col", children: [
    /* @__PURE__ */ jsx16("h5", { children: /* @__PURE__ */ jsx16(Refs, { text: f.label }) }),
    /* @__PURE__ */ jsx16(FieldValue, { f })
  ] }, i)) });
}
function Fields2({ fields }) {
  if (!(fields ?? []).length) return null;
  const runs = [];
  for (const f of fields) {
    const col = f.heading ? "heading" : f.col ? "col" : "dl";
    if (!runs.length || runs[runs.length - 1].col !== col) runs.push({ col, fields: [] });
    runs[runs.length - 1].fields.push(f);
  }
  return runs.map(
    (r, k) => r.col === "heading" ? /* @__PURE__ */ jsx16("div", { className: "doc-headed", children: r.fields.map((f, i) => /* @__PURE__ */ jsxs10("div", { className: "doc-col", children: [
      /* @__PURE__ */ jsx16("h5", { children: /* @__PURE__ */ jsx16(Refs, { text: f.label }) }),
      /* @__PURE__ */ jsx16(FieldValue, { f })
    ] }, i)) }, k) : r.col === "col" ? /* @__PURE__ */ jsx16(Cols, { fields: r.fields }, k) : /* @__PURE__ */ jsx16("dl", { className: "doc-fields", children: r.fields.map((f, i) => [
      /* @__PURE__ */ jsx16("dt", { children: f.label }, `t${i}`),
      /* @__PURE__ */ jsx16("dd", { children: /* @__PURE__ */ jsx16(FieldValue, { f }) }, `d${i}`)
    ]) }, k)
  );
}
var flaggedLines = (item) => (item.fields ?? []).flatMap((f) => Array.isArray(f.value) ? f.value.filter((v) => markOf(v) === "check").map((v) => ({ v, list: f.label })) : []);
var plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
function useFill(open) {
  const [opened, setOpened] = useState8(false);
  const hydrated = useHydrated();
  return [opened || open && hydrated, () => setOpened(true)];
}
var Elsewhere = ({ item }) => /* @__PURE__ */ jsx16("p", { children: /* @__PURE__ */ jsx16("a", { href: `#${item.dom}`, children: /* @__PURE__ */ jsx16(Refs, { text: item.title, control: true }) }) });
function Cases({ item, copy, view, children }) {
  const c = item.cases;
  const [filled, fill] = useFill(false);
  const mark = c.unreviewed ? caseMark(view) : null;
  return /* @__PURE__ */ jsxs10(Fold, { className: "doc-cases", "data-fill-from": copy ? item.dom : void 0, "data-filled": copy && filled ? "1" : void 0, "data-cases-fold": "", open: Boolean(c.open) && !copy, onOpen: copy ? fill : void 0, children: [
    /* @__PURE__ */ jsxs10("summary", { children: [
      c.summary != null ? /* @__PURE__ */ jsx16(InlineProse, { text: c.summary, control: true }) : c.body?.error ? "cases unavailable" : plural(casesCount(c), "test case"),
      mark && /* @__PURE__ */ jsx16("span", { className: "doc-case-state", "data-case-state": "", children: mark })
    ] }),
    /* @__PURE__ */ jsx16("div", { className: "doc-cases-body", children: copy && !filled ? /* @__PURE__ */ jsx16(Elsewhere, { item }) : /* @__PURE__ */ jsxs10(Fragment10, { children: [
      c.text && /* @__PURE__ */ jsx16(Prose, { text: c.text }),
      c.body && /* @__PURE__ */ jsx16(Gherkin, { body: c.body })
    ] }) }),
    children
  ] });
}
function Brief({ brief }) {
  return /* @__PURE__ */ jsxs10("summary", { className: "doc-brief", children: [
    /* @__PURE__ */ jsx16("span", { className: "doc-brief-text", children: /* @__PURE__ */ jsx16(InlineProse, { text: brief.text, control: true }) }),
    brief.counts != null && /* @__PURE__ */ jsxs10(Fragment10, { children: [
      " ",
      /* @__PURE__ */ jsx16("span", { className: "doc-brief-counts", children: brief.counts })
    ] }),
    brief.flag != null && /* @__PURE__ */ jsxs10(Fragment10, { children: [
      " ",
      /* @__PURE__ */ jsx16("span", { className: "doc-to-check", children: brief.flag })
    ] })
  ] });
}
function CodeFold({ item }) {
  const narrow = useNarrow();
  if (!item.codeHtml) return null;
  return /* @__PURE__ */ jsxs10(Fold, { className: "doc-code", open: Boolean(item.codeOpen) && !narrow, children: [
    /* @__PURE__ */ jsx16("summary", { children: item.codeLabel ?? "Declaration" }),
    /* @__PURE__ */ jsx16("pre", { className: "wrap", children: /* @__PURE__ */ jsx16(Code, { html: item.codeHtml }) })
  ] });
}
var Blocks2 = ({ blocks }) => blocks.map((b, i) => /* @__PURE__ */ jsx16(Block, { block: b }, i));
var Why = ({ item }) => item.why ? /* @__PURE__ */ jsx16("div", { className: "doc-why-line", children: /* @__PURE__ */ jsx16(Prose, { text: item.why }) }) : null;
function BriefBody({ item }) {
  return /* @__PURE__ */ jsxs10(Fragment10, { children: [
    item.body && /* @__PURE__ */ jsx16(Prose, { text: item.body }),
    /* @__PURE__ */ jsx16(Fields2, { fields: item.fields }),
    /* @__PURE__ */ jsx16(Blocks2, { blocks: item.blocks.filter((b) => !b.lead) }),
    /* @__PURE__ */ jsx16(CodeFold, { item })
  ] });
}
function Brieffed({ item, compact, copy }) {
  const open = item.level === "high";
  const [filled, fill] = useFill(open);
  const flagged = flaggedLines(item);
  return /* @__PURE__ */ jsxs10(Fragment10, { children: [
    /* @__PURE__ */ jsx16(Why, { item }),
    /* @__PURE__ */ jsx16(Blocks2, { blocks: item.blocks.filter((b) => b.lead) }),
    /* @__PURE__ */ jsxs10(Fold, { className: "doc-body", "data-body": open ? "high" : "normal", "data-fill-from": compact ? item.dom : void 0, "data-filled": compact && filled ? "1" : void 0, open, onOpen: compact ? fill : void 0, children: [
      /* @__PURE__ */ jsx16(Brief, { brief: item.brief }),
      /* @__PURE__ */ jsx16("div", { className: "doc-body-inner", children: compact && !filled ? /* @__PURE__ */ jsx16(Elsewhere, { item }) : /* @__PURE__ */ jsx16(BriefBody, { item }) })
    ] }),
    flagged.length > 0 && /* @__PURE__ */ jsx16("ul", { className: "doc-flags", children: flagged.map((f, i) => /* @__PURE__ */ jsx16(CheckLine, { v: f.v, list: f.list }, i)) })
  ] });
}
function ItemHead({ item, view, copy = false, collapsible = false, tags = item.tags }) {
  const inPreview = usePlace() === "preview";
  const title = /* @__PURE__ */ jsx16(Refs, { text: item.title, control: copy });
  const named = item.code ? /* @__PURE__ */ jsx16("code", { children: title }) : title;
  return /* @__PURE__ */ jsxs10("div", { className: "doc-head", "data-target-head": "flex", children: [
    view && /* @__PURE__ */ jsx16(Acts, { view, how: "flex" }),
    view?.asks && !inPreview && /* @__PURE__ */ jsx16(CardState, { state: view.state }),
    view?.rated && /* @__PURE__ */ jsx16(LevelPill, { target: item.target, level: view.rating }),
    /* @__PURE__ */ jsx16("h4", { children: copy ? /* @__PURE__ */ jsx16("a", { className: "ref", href: `#${item.dom}`, children: named }) : named }),
    /* @__PURE__ */ jsx16(Tags2, { tags }),
    item.levelMark && /* @__PURE__ */ jsx16(LevelMark, { mark: item.levelMark, view, about: item.about }),
    item.where && /* @__PURE__ */ jsx16("span", { className: "doc-where", children: /* @__PURE__ */ jsx16(Refs, { text: item.where }) }),
    collapsible && /* @__PURE__ */ jsx16("button", { type: "button", className: "doc-show", children: "show" })
  ] });
}
var SAID = { note: NoteBox, finding: FindingBox };
function ItemControls({ item, view, copy }) {
  const inPreview = usePlace() === "preview";
  if (!view?.known || inPreview) return null;
  const kind = item.target.slice(0, item.target.indexOf(":"));
  const Box = kind === "note" || !copy ? SAID[kind] ?? (item.accepts.includes("cases") ? ReqBox : null) : null;
  return /* @__PURE__ */ jsxs10(Fragment10, { children: [
    Box && /* @__PURE__ */ jsx16(Box, { view, answerable: item.accepts.includes("answer") }),
    kind !== "on" && view.outcome && /* @__PURE__ */ jsx16(OutcomeBlock, { view })
  ] });
}
function ItemElement({ item, view, copy = false, inPreview = false, className = "", children }) {
  const { target } = item;
  const level = view?.rated ? view.page : item.level;
  const Tag2 = target && /^(note|finding):/.test(target) ? "aside" : "article";
  return /* @__PURE__ */ jsx16(
    Tag2,
    {
      className: `doc-item doc-${item.kindSlug}${copy ? " doc-occurrence" : ""}${className}${item.edge ? ` doc-edge-${item.edge}` : ""}`,
      id: copy || inPreview ? void 0 : item.dom,
      "data-target": target,
      "data-card": target ? void 0 : `#${item.dom}`,
      "data-accepts": target ? item.accepts.join(" ") : void 0,
      "data-attention": target ? level ?? void 0 : void 0,
      "data-about": item.about,
      "data-cases": item.cases ? String(casesCount(item.cases)) : void 0,
      "data-rv-finished": copy ? void 0 : finishedState(view),
      "data-rv-done": view?.done ? view.asks && view.state !== "skip" ? "decided" : "" : void 0,
      children
    }
  );
}
var ItemCard = memo(function ItemCard2({ item, compact, copy, grouped, view }) {
  const { hasLevels, collapse } = useDocument();
  const inPreview = usePlace() === "preview";
  const body = /* @__PURE__ */ jsxs10(Fragment10, { children: [
    item.brief ? /* @__PURE__ */ jsx16(Brieffed, { item, compact, copy }) : /* @__PURE__ */ jsxs10(Fragment10, { children: [
      /* @__PURE__ */ jsx16(Blocks2, { blocks: item.blocks.filter((b) => b.lead) }),
      !compact && item.body && /* @__PURE__ */ jsx16(Prose, { text: item.body }),
      /* @__PURE__ */ jsx16(Why, { item }),
      !compact && /* @__PURE__ */ jsx16(Fields2, { fields: item.fields }),
      !compact && /* @__PURE__ */ jsx16(Blocks2, { blocks: item.blocks.filter((b) => !b.lead) })
    ] }),
    item.cases && /* @__PURE__ */ jsx16(Cases, { item, copy, view, children: copy && !inPreview && view?.known && view.level === "high" && item.accepts.includes("cases") && /* @__PURE__ */ jsx16(ReqBox, { view }) }),
    !item.brief && !compact && /* @__PURE__ */ jsx16(CodeFold, { item })
  ] });
  return /* @__PURE__ */ jsxs10(ItemElement, { item, view, copy, className: grouped || hasLevels && !collapse ? " doc-lv" : "", children: [
    /* @__PURE__ */ jsx16(ItemHead, { item, view, copy, collapsible: hasLevels && collapse && !grouped }),
    copy && !inPreview ? /* @__PURE__ */ jsx16(PlaceContext.Provider, { value: "copy", children: body }) : body,
    /* @__PURE__ */ jsx16(ItemControls, { item, view, copy })
  ] });
}, (a, b) => a.item === b.item && a.compact === b.compact && a.copy === b.copy && a.grouped === b.grouped && sameView(a.view, b.view));
function useItemView(item) {
  const review = useContext10(ReviewContext);
  if (!review) return null;
  return item.target ? viewOf(review, item.target) : { done: review.selection.get(`#${item.dom}`).done };
}
var Item = memo(function Item2({ entry, grouped }) {
  const item = useDocument().items[entryDom(entry)];
  const place = usePlace();
  const view = useItemView(item);
  const copy = !isOwn(entry) || place !== "page";
  return /* @__PURE__ */ jsx16(ItemCard, { item, compact: Boolean(entry.compact), copy, grouped, view });
});
var hasFlags = (item) => flaggedLines(item).length > 0;
var nounOf = (noun) => {
  if (Array.isArray(noun)) return (n) => n === 1 ? noun[0] : noun[1];
  const many = noun ?? "items";
  return (n) => n === 1 ? many.replace(/s$/, "") : many;
};
function LevelGroups({ block, list }) {
  const { items } = useDocument();
  const rows = block.items.map((entry) => {
    const item = items[entryDom(entry)];
    return { entry, level: item.level ?? "normal", flagged: hasFlags(item), shown: Boolean(entry.shown || item.shown) };
  });
  const skipped = (r) => r.level === "low" && !r.flagged && !r.shown;
  const entriesOf = (f) => rows.filter(f).map((r) => r.entry);
  const high = [...entriesOf((r) => r.level === "high"), ...entriesOf((r) => r.level !== "high" && r.flagged)];
  const low = entriesOf(skipped);
  const normal = entriesOf((r) => r.level !== "high" && !r.flagged && !skipped(r));
  const word = nounOf(block.noun);
  return /* @__PURE__ */ jsxs10("div", { className: "doc-level-groups", children: [
    !high.length && !normal.length && block.empty ? /* @__PURE__ */ jsx16("p", { className: "doc-empty", children: block.empty }) : null,
    high.length > 0 && list(high),
    normal.length > 0 && /* @__PURE__ */ jsxs10(Fold, { className: "doc-level-fold doc-level-quiet", "data-fold": "normal", open: true, children: [
      /* @__PURE__ */ jsxs10("summary", { children: [
        normal.length,
        high.length ? " more" : "",
        " ",
        word(normal.length)
      ] }),
      list(normal)
    ] }),
    low.length > 0 && /* @__PURE__ */ jsxs10(Fold, { className: "doc-level-fold", "data-fold": "low", children: [
      /* @__PURE__ */ jsxs10("summary", { children: [
        /* @__PURE__ */ jsx16(Icon, { name: "skip" }),
        `${low.length} ${word(low.length)} rated Skip`
      ] }),
      list(low)
    ] })
  ] });
}
function Items2({ block }) {
  const { items: entries, fold } = block;
  const grouped = block.group === "level";
  const keyOf = (e, i, es) => isOwn(e) ? e : `copy ${e.ref} ${es.slice(0, i).filter((x) => x.ref === e.ref).length}`;
  const list = (es) => /* @__PURE__ */ jsx16("div", { className: block.ruled ? "doc-items doc-ruled" : "doc-items", children: es.map((e, i) => /* @__PURE__ */ jsx16(Item, { entry: e, grouped }, keyOf(e, i, es))) });
  if (grouped) return /* @__PURE__ */ jsx16(LevelGroups, { block, list });
  const open = fold ? entries.slice(0, fold.after) : entries;
  const folded = fold ? entries.slice(fold.after) : [];
  return /* @__PURE__ */ jsxs10(Fragment10, { children: [
    list(open),
    folded.length > 0 && /* @__PURE__ */ jsxs10(Fold, { className: "doc-fold", children: [
      /* @__PURE__ */ jsx16("summary", { children: fold.label ?? `${folded.length} more` }),
      list(folded)
    ] })
  ] });
}
function DiagramHints({ of }) {
  const [wide, setWide] = useState8(false);
  useEffect8(() => {
    const measure = () => setWide(of.current.scrollWidth > of.current.clientWidth + 1);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [of]);
  return /* @__PURE__ */ jsxs10("div", { className: "rv-hints", children: [
    /* @__PURE__ */ jsx16("p", { className: "rv-tap-hint", children: "Tap the diagram to open it full-screen." }),
    /* @__PURE__ */ jsx16("p", { className: "rv-scroll-hint", hidden: !wide, children: "Wider than the window: scroll sideways." })
  ] });
}
var withoutIds = (markup) => markup.replace(/(<[^>]*?)\sid="[^"]*"/g, "$1");
function Diagram({ drawn }) {
  const svg = useRef5(null);
  const own = usePlace() === "page";
  const hydrated = useHydrated();
  const narrow = useNarrow();
  const markup = useMemo3(() => {
    const of = (m) => html(own ? m : withoutIds(m));
    return { svg: of(drawn.svg), legend: drawn.legend ? of(drawn.legend) : null };
  }, [drawn, own]);
  const legend = markup.legend && /* @__PURE__ */ jsx16("ul", { className: "legend", "aria-label": "Legend", dangerouslySetInnerHTML: markup.legend });
  return /* @__PURE__ */ jsxs10("figure", { className: "doc-diagram", children: [
    drawn.key != null && legend ? (
      // folded on a narrow screen
      /* @__PURE__ */ jsxs10(Fold, { className: "legend-key", open: drawn.keyOpen !== false && !narrow, children: [
        /* @__PURE__ */ jsx16("summary", { children: drawn.key }),
        legend
      ] })
    ) : legend,
    own && hydrated && /* @__PURE__ */ jsx16(DiagramHints, { of: svg }),
    /* @__PURE__ */ jsx16("div", { className: "diagram", ref: svg, dangerouslySetInnerHTML: markup.svg }),
    drawn.caption && /* @__PURE__ */ jsx16("figcaption", { children: /* @__PURE__ */ jsx16(Prose, { text: drawn.caption }) })
  ] });
}
function FactValue({ value }) {
  if (Array.isArray(value))
    return /* @__PURE__ */ jsx16("ul", { children: value.map((v, i) => /* @__PURE__ */ jsx16("li", { children: /* @__PURE__ */ jsx16(FactValue, { value: v }) }, i)) });
  if (value !== null && typeof value === "object")
    return /* @__PURE__ */ jsx16("ul", { children: Object.entries(value).map(([k, v]) => /* @__PURE__ */ jsxs10("li", { children: [
      /* @__PURE__ */ jsx16("strong", { children: `${k}:` }),
      " ",
      /* @__PURE__ */ jsx16(FactValue, { value: v })
    ] }, k)) });
  return /* @__PURE__ */ jsx16(Prose, { text: value });
}
function FactsBlock({ block }) {
  const fields = (block.fields ?? []).filter((f) => f.value !== void 0);
  if (!fields.length) return null;
  if (block.cols) return /* @__PURE__ */ jsx16(Cols, { fields });
  return /* @__PURE__ */ jsx16("dl", { className: "doc-facts", children: fields.map((f, i) => [
    /* @__PURE__ */ jsx16("dt", { children: f.label }, `t${i}`),
    /* @__PURE__ */ jsx16("dd", { children: /* @__PURE__ */ jsx16(FactValue, { value: f.value }) }, `d${i}`)
  ]) });
}
function ListRow({ row }) {
  const state = useStateOf(row.target);
  return /* @__PURE__ */ jsxs10("li", { "data-state-row": row.target, "data-state": state, children: [
    row.target != null && /* @__PURE__ */ jsx16("span", { className: "doc-state", "data-state-of": row.target, "data-state": state, children: state && /* @__PURE__ */ jsx16(StateIcon, { state }) }),
    row.tag != null && /* @__PURE__ */ jsxs10(Fragment10, { children: [
      /* @__PURE__ */ jsx16(Tag, { tag: { text: row.tag, tone: row.tone, icon: row.icon } }),
      " "
    ] }),
    /* @__PURE__ */ jsx16(InlineProse, { text: row.text }),
    row.why && /* @__PURE__ */ jsxs10(Fragment10, { children: [
      " ",
      /* @__PURE__ */ jsx16("span", { className: "doc-why", children: /* @__PURE__ */ jsx16(InlineProse, { text: row.why }) })
    ] }),
    (row.lines ?? []).length > 0 && /* @__PURE__ */ jsx16("ul", { className: "doc-sublines", children: row.lines.map((l, i) => /* @__PURE__ */ jsx16(ListRow, { row: l }, i)) })
  ] });
}
function ListBlock({ block }) {
  const rows = /* @__PURE__ */ jsx16("ul", { children: (block.rows ?? []).map((r, i) => /* @__PURE__ */ jsx16(ListRow, { row: r }, i)) });
  const count = block.count != null && /* @__PURE__ */ jsx16(OpenCount, { count: block.count, targets: block.targets ?? [] });
  if (block.callout)
    return /* @__PURE__ */ jsxs10("section", { className: "doc-callout", "aria-label": block.title ?? void 0, children: [
      block.title != null && /* @__PURE__ */ jsxs10("p", { className: "doc-callout-title", children: [
        block.title,
        count && /* @__PURE__ */ jsxs10(Fragment10, { children: [
          " ",
          count
        ] })
      ] }),
      rows
    ] });
  return /* @__PURE__ */ jsxs10("div", { className: "doc-list", children: [
    block.title != null && /* @__PURE__ */ jsxs10("h3", { children: [
      block.title,
      count && /* @__PURE__ */ jsxs10(Fragment10, { children: [
        " ",
        count
      ] })
    ] }),
    rows
  ] });
}
function StepsBlock({ block }) {
  return /* @__PURE__ */ jsx16("ol", { className: "doc-steps", children: (block.steps ?? []).map((st, i) => /* @__PURE__ */ jsxs10("li", { children: [
    /* @__PURE__ */ jsx16("h4", { children: /* @__PURE__ */ jsx16(Refs, { text: st.title }) }),
    st.text && /* @__PURE__ */ jsx16(Prose, { text: st.text }),
    st.line && /* @__PURE__ */ jsx16("p", { className: "doc-step-line", children: /* @__PURE__ */ jsx16(InlineProse, { text: st.line }) })
  ] }, i)) });
}
var Caption = ({ block }) => block.caption ? /* @__PURE__ */ jsx16("p", { className: "doc-caption", children: /* @__PURE__ */ jsx16(InlineProse, { text: block.caption }) }) : null;
function PartHead({ at, how }) {
  const review = useContext10(ReviewContext);
  const view = review && at != null ? viewOf(review, `at:${at}`) : null;
  return view ? /* @__PURE__ */ jsx16(PartActs, { view, how }) : null;
}
var PartActs = memo(function PartActs2({ view, how }) {
  return /* @__PURE__ */ jsxs10(Fragment10, { children: [
    /* @__PURE__ */ jsx16(Acts, { view, how }),
    view.rated && /* @__PURE__ */ jsx16(LevelPill, { target: view.target, level: view.rating })
  ] });
}, (a, b) => sameView(a.view, b.view));
function Approve({ at, accepts }) {
  const review = useContext10(ReviewContext);
  const inPreview = usePlace() === "preview";
  if (!review || inPreview || at == null || !accepts.includes("verdict")) return null;
  const view = viewOf(review, `at:${at}`);
  return view.known ? /* @__PURE__ */ jsx16(ApproveBox, { view }) : null;
}
var address = (at, accepts) => at != null ? { "data-target": `at:${at}`, "data-accepts": accepts.join(" ") } : {};
var COMMENT = ["comment"];
function Block({ block }) {
  const inPage = usePlace() === "page";
  let inner = /* @__PURE__ */ jsxs10(Fragment10, { children: [
    /* @__PURE__ */ jsx16(BlockBody, { block }),
    /* @__PURE__ */ jsx16(Caption, { block })
  ] });
  if (block.heading != null)
    inner = /* @__PURE__ */ jsxs10(Fragment10, { children: [
      /* @__PURE__ */ jsx16("h4", { className: "doc-block-heading", children: /* @__PURE__ */ jsx16(Refs, { text: block.heading }) }),
      inner
    ] });
  if (block.label != null)
    inner = /* @__PURE__ */ jsxs10("div", { className: "doc-labelled", children: [
      /* @__PURE__ */ jsx16("h5", { className: "doc-block-label", children: /* @__PURE__ */ jsx16(Refs, { text: block.label }) }),
      inner
    ] });
  if (block.folded != null)
    inner = /* @__PURE__ */ jsxs10(Fold, { className: "doc-marker", children: [
      /* @__PURE__ */ jsx16("summary", { children: /* @__PURE__ */ jsx16(Refs, { text: block.folded, control: true }) }),
      /* @__PURE__ */ jsx16("div", { className: "doc-marker-body", children: inner })
    ] });
  if (!block.own) return inner;
  const { dom, at } = block.own;
  const accepts = block.accepts ?? COMMENT;
  return /* @__PURE__ */ jsxs10("div", { className: `doc-block doc-block-${block.block}`, id: inPage ? dom : void 0, ...address(at, accepts), "data-target-head": at != null ? "row" : void 0, children: [
    /* @__PURE__ */ jsx16(PartHead, { at, how: "row" }),
    inner,
    /* @__PURE__ */ jsx16(Approve, { at, accepts })
  ] });
}
function BlockBody({ block }) {
  if (block.block === "prose") return /* @__PURE__ */ jsx16(Prose, { text: block.text });
  if (block.block === "code")
    return /* @__PURE__ */ jsx16("pre", { className: "doc-pre wrap", children: /* @__PURE__ */ jsx16(Code, { html: block.html }) });
  if (block.block === "diagram") return /* @__PURE__ */ jsx16(Diagram, { drawn: block.drawn });
  if (block.block === "items") return /* @__PURE__ */ jsx16(Items2, { block });
  if (block.block === "fields") return /* @__PURE__ */ jsx16(FactsBlock, { block });
  if (block.block === "list") return /* @__PURE__ */ jsx16(ListBlock, { block });
  if (block.block === "steps") return /* @__PURE__ */ jsx16(StepsBlock, { block });
  return null;
}
function Section2({ section: s }) {
  const inPage = usePlace() === "page";
  const body = /* @__PURE__ */ jsxs10(Fragment10, { children: [
    s.text && /* @__PURE__ */ jsx16(Prose, { text: s.text }),
    /* @__PURE__ */ jsx16(Blocks2, { blocks: s.blocks })
  ] });
  const H = s.headed ? "h3" : "h2";
  return /* @__PURE__ */ jsxs10("section", { className: "doc-section", id: inPage ? s.dom : void 0, ...address(s.at, s.accepts), children: [
    /* @__PURE__ */ jsxs10(H, { "data-target-head": s.at != null ? "" : void 0, children: [
      /* @__PURE__ */ jsx16(PartHead, { at: s.at, how: "head" }),
      s.num != null && /* @__PURE__ */ jsxs10(Fragment10, { children: [
        /* @__PURE__ */ jsxs10("span", { className: "num", children: [
          s.num,
          "."
        ] }),
        " "
      ] }),
      /* @__PURE__ */ jsx16(Refs, { text: s.title }),
      s.headed && s.count != null && /* @__PURE__ */ jsxs10(Fragment10, { children: [
        " ",
        /* @__PURE__ */ jsx16("small", { className: "doc-count", children: String(s.count) })
      ] })
    ] }),
    /* @__PURE__ */ jsx16(Approve, { at: s.at, accepts: s.accepts }),
    s.fold ? /* @__PURE__ */ jsxs10(Fold, { className: "doc-section-fold", children: [
      /* @__PURE__ */ jsx16("summary", { children: s.fold }),
      body
    ] }) : body,
    /* @__PURE__ */ jsx16(Approve, { at: s.at, accepts: s.accepts })
  ] });
}
var Header = memo(function Header2({ tools = null }) {
  const doc2 = useDocument();
  const { summaryTarget: at } = doc2;
  const hydrated = useHydrated();
  return /* @__PURE__ */ jsxs10("header", { className: "top", id: "top", children: [
    doc2.kicker && /* @__PURE__ */ jsxs10("p", { className: "kicker", children: [
      doc2.kindIcon && /* @__PURE__ */ jsx16(Icon, { name: doc2.kindIcon, size: 15 }),
      /* @__PURE__ */ jsx16(Refs, { text: doc2.kicker })
    ] }),
    /* @__PURE__ */ jsxs10("div", { className: "doc-title-row", children: [
      /* @__PURE__ */ jsx16("h1", { children: doc2.titleCode ? /* @__PURE__ */ jsx16("code", { children: doc2.title }) : /* @__PURE__ */ jsx16(Refs, { text: doc2.title }) }),
      hydrated && /* @__PURE__ */ jsx16(ReturnOffer, { name: doc2.titleCode ? doc2.title.trim() : doc2.pageTitle ?? doc2.title }),
      doc2.status && /* @__PURE__ */ jsxs10("span", { className: `doc-status${doc2.status.draft ? " doc-status-draft" : ""}`, children: [
        /* @__PURE__ */ jsx16(Icon, { name: doc2.status.draft ? "draft" : "approved" }),
        doc2.status.text
      ] }),
      /* @__PURE__ */ jsx16(LeftToDecide, {}),
      /* @__PURE__ */ jsx16("span", { className: "doc-tools", "data-head-tools": "", children: tools })
    ] }),
    (doc2.lines ?? []).map((l, i) => /* @__PURE__ */ jsxs10("p", { className: "doc-line", children: [
      l.label != null && /* @__PURE__ */ jsx16("strong", { children: l.label }),
      l.label != null && l.text ? " " : null,
      l.text != null && /* @__PURE__ */ jsx16(InlineProse, { text: l.text })
    ] }, i)),
    doc2.summary && /* @__PURE__ */ jsxs10("div", { className: "summary", ...address(at, COMMENT), "data-target-head": at != null ? "" : void 0, children: [
      /* @__PURE__ */ jsx16(PartHead, { at, how: "head" }),
      /* @__PURE__ */ jsx16("div", { className: "summary-text", children: /* @__PURE__ */ jsx16(Prose, { text: doc2.summary }) }),
      at != null && /* @__PURE__ */ jsx16("span", { className: "summary-tags", "data-chg-slot": "" })
    ] }),
    doc2.summaryLive && /* @__PURE__ */ jsx16(SummaryLive, {}),
    /* @__PURE__ */ jsx16(Blocks2, { blocks: doc2.topBlocks }),
    /* @__PURE__ */ jsxs10("p", { className: "counts", "data-progress-after": "", children: [
      doc2.counts ?? null,
      doc2.countsLink && /* @__PURE__ */ jsxs10(Fragment10, { children: [
        doc2.counts ? " · " : null,
        /* @__PURE__ */ jsx16("a", { href: `#${doc2.countsLink.dom}`, children: doc2.countsLink.text })
      ] })
    ] })
  ] });
});
var Main = memo(function Main2() {
  return /* @__PURE__ */ jsx16("main", { children: useDocument().sections.map((s) => /* @__PURE__ */ jsxs10(Fragment9, { children: [
    s.groupHead && /* @__PURE__ */ jsx16(GroupHead, { head: s.groupHead }),
    /* @__PURE__ */ jsx16(Section2, { section: s })
  ] }, s.dom)) });
});
var GroupHead = ({ head }) => /* @__PURE__ */ jsx16("h2", { className: "doc-group-head", id: usePlace() === "page" ? head.dom : void 0, children: head.title });

// src/doc/App.jsx
import { jsx as jsx17, jsxs as jsxs11 } from "react/jsx-runtime";
function App({ document: document2, indexHref = null, tools, onMenu, children }) {
  const value = useMemo4(() => documentValue(document2), [document2]);
  const { nav } = value;
  const contents = useContents(nav);
  const inMenu = useInMenu();
  const hydrated = useHydrated();
  const { setChangesSlot } = usePageShared();
  const list = nav && /* @__PURE__ */ jsx17("nav", { className: "toc-nav", "aria-label": "Contents", children: /* @__PURE__ */ jsx17(Contents, { nav, contents, indexHref: hydrated ? indexHref : null, changesRef: setChangesSlot }) });
  const at = nav?.sections.find((s) => s.dom === contents.where.section);
  return /* @__PURE__ */ jsx17(DocumentContext.Provider, { value, children: /* @__PURE__ */ jsxs11(ViewContext.Provider, { value: contents.live && nav?.view === "ctl" ? contents.view : null, children: [
    nav && /* @__PURE__ */ jsx17(Menu, { inMenu, where: at ? `${at.num != null ? `${at.num}. ` : ""}${at.title}` : "", view: nav.view === "ctl" ? contents.view : null, onOpen: onMenu, children: list }),
    /* @__PURE__ */ jsxs11("div", { className: "page", children: [
      /* @__PURE__ */ jsx17(Header, { tools }),
      /* @__PURE__ */ jsxs11("div", { className: "layout", children: [
        !inMenu && list,
        /* @__PURE__ */ jsx17(Main, {})
      ] })
    ] }),
    children
  ] }) });
}

// src/ui/Banner.jsx
import { useQuery as useQuery2 } from "@apollo/client/react";
import { useEffect as useEffect11, useState as useState11 } from "react";

// src/client/apollo.mjs
import { ApolloClient, ApolloLink, HttpLink, InMemoryCache, gql } from "@apollo/client";
import { RetryLink } from "@apollo/client/link/retry";
import { print } from "graphql";
import { createClient } from "graphql-sse";
import { Observable, tap } from "rxjs";
var parsed = /* @__PURE__ */ new Map();
var doc = (source) => {
  if (!parsed.has(source)) parsed.set(source, gql(source));
  return parsed.get(source);
};

// src/client/documents.mjs
var REVIEW_FIELDS = (
  /* GraphQL */
  `
  fragment AnswerFields on Answer {
    target note on at finding verdict answer comment cases missing
    outcome outcomeHtml resolved status proposedBy casesChanged factors
    decision { quote date how question }
  }
  fragment QuestionFields on Question {
    id target note on at finding kind text asked status answering wakeFailed
    reply replied replyHtml replyHead replyFoot proposalDropped
    proposalView {
      fp kind status target targetName elsewhere replace used reason gone
      fields { verdict answer comment quote date }
      recorded { verdict answer comment quote date }
    }
  }
  fragment RatingFields on Rating {
    target ref level page route step factors corrections specialist
    rated { level route }
    decision { quote date how question }
    specialistState { state specialist decision why date }
  }
  fragment ReviewerFields on Reviewer { id name seen { id value } }
  fragment ReviewFields on Review {
    version build solution
    revision { status started reason newChecks }
    reviewer { ...ReviewerFields }
    notes { note kind level on name dom }
    items { on type dom level casesCount }
    walkthrough
    findings { finding name dom level listId }
    cards { target holds }
    lists { key targets }
    summaryLive { targets }
    answers { ...AnswerFields }
    questions { ...QuestionFields }
    stale { answers { entry reason } questions { id reason } }
    attention { canCorrect correctable items { ...RatingFields } }
    problems
  }
`
);
var REVIEW_EVENTS = (
  /* GraphQL */
  `
  subscription ReviewEvents {
    events {
      ... on StateChanged { review { ...ReviewFields } }
      ... on FilesChanged { unreadable }
      ... on Heartbeat { at }
    }
  }
  ${REVIEW_FIELDS}
`
);
var REVIEW = (
  /* GraphQL */
  `
  query Review { review { ...ReviewFields } }
  ${REVIEW_FIELDS}
`
);
var CHANGE_SOURCES = (
  /* GraphQL */
  `
  query ChangeSources { changeSources { repo custom note sources { id label detail } } }
`
);
var RATED_ANSWER = (
  /* GraphQL */
  `
  fragment RatedAnswerFields on Answer {
    target note on at finding verdict answer comment cases missing
    outcome outcomeHtml resolved status proposedBy casesChanged factors
    decision { quote date how question }
  }
`
);
var RATED_RATING = (
  /* GraphQL */
  `
  fragment RatedRatingFields on Rating {
    target ref level page route step factors corrections specialist
    rated { level route }
    decision { quote date how question }
    specialistState { state specialist decision why date }
  }
`
);
var ASKED_QUESTION = (
  /* GraphQL */
  `
  fragment AskedQuestionFields on Question {
    id target note on at finding kind text asked status answering wakeFailed
    reply replied replyHtml replyHead replyFoot proposalDropped
    proposalView {
      fp kind status target targetName elsewhere replace used reason gone
      fields { verdict answer comment quote date }
      recorded { verdict answer comment quote date }
    }
  }
`
);
var SET_FACTOR = (
  /* GraphQL */
  `
  mutation SetFactor($target: ID!, $factor: String!, $value: String!) {
    setFactor(target: $target, factor: $factor, value: $value) { answer { ...RatedAnswerFields } rating { ...RatedRatingFields } }
  }
  ${RATED_ANSWER}
  ${RATED_RATING}
`
);
var FIND_DECISION = (
  /* GraphQL */
  `
  mutation FindDecision($target: ID!, $hint: String, $key: String) {
    findDecision(target: $target, hint: $hint, key: $key) { on question { ...AskedQuestionFields } }
  }
  ${ASKED_QUESTION}
`
);
var SAY_DECISION = (
  /* GraphQL */
  `
  mutation SayDecision($target: ID!, $text: String!) {
    sayDecision(target: $target, text: $text) { answer { ...RatedAnswerFields } rating { ...RatedRatingFields } }
  }
  ${RATED_ANSWER}
  ${RATED_RATING}
`
);
var ACT_ON_PROPOSAL = (
  /* GraphQL */
  `
  mutation ActOnProposal($question: ID!, $action: ProposalAction!, $fp: String!) {
    actOnProposal(question: $question, action: $action, fp: $fp) { question { ...AskedQuestionFields } answer { ...RatedAnswerFields } }
  }
  ${ASKED_QUESTION}
  ${RATED_ANSWER}
`
);
var SETTINGS_FIELDS = (
  /* GraphQL */
  `
  fragment ReviewerSettingsFields on ReviewerSettings {
    root rootFrom reviewer reviewerFrom problem settingsFile reviewers ratedFor
    profile { text hash } log canEdit
  }
`
);
var REVIEWER_SETTINGS = (
  /* GraphQL */
  `
  query ReviewerSettings { reviewerSettings { ...ReviewerSettingsFields } }
  ${SETTINGS_FIELDS}
`
);
var CHOOSE_REVIEWER = (
  /* GraphQL */
  `
  mutation ChooseReviewer($name: String!) { chooseReviewer(name: $name) { ...ReviewerSettingsFields } }
  ${SETTINGS_FIELDS}
`
);
var SAVE_PROFILE = (
  /* GraphQL */
  `
  mutation SaveProfile($text: String!, $hash: String!) { saveProfile(text: $text, hash: $hash) { ...ReviewerSettingsFields } }
  ${SETTINGS_FIELDS}
`
);
var ANSWER = (
  /* GraphQL */
  `
  mutation Answer($input: AnswerInput!, $seenVersion: String) {
    answer(input: $input, seenVersion: $seenVersion) { ...RatedAnswerFields }
  }
  ${RATED_ANSWER}
`
);
var ASK = (
  /* GraphQL */
  `
  mutation Ask($target: ID!, $text: String!, $key: String) { ask(target: $target, text: $text, key: $key) { ...AskedQuestionFields } }
  ${ASKED_QUESTION}
`
);

// src/live/live-context.mjs
import { createContext as createContext4, useContext as useContext11 } from "react";
var LiveContext = createContext4({
  connection: initial,
  notice: noticeInitial,
  unreadable: false,
  pageVersion: null,
  dismiss() {
  },
  reload() {
  }
});
var useLive = () => useContext11(LiveContext);

// src/live/TopBars.jsx
import { useEffect as useEffect9, useLayoutEffect as useLayoutEffect3, useRef as useRef6, useState as useState9 } from "react";
import { jsx as jsx18 } from "react/jsx-runtime";
function fit(nodes, rootClass, vars) {
  const root = document.documentElement;
  const heights = nodes.map((n) => n && !n.hidden ? n.offsetHeight : 0);
  const h = heights.reduce((a, b) => a + b, 0);
  root.classList.toggle(rootClass, h > 0);
  for (const [name, v] of [[vars.first, heights[0] || 0], [vars.total, h]]) {
    if (h) root.style.setProperty(name, `${v}px`);
    else root.style.removeProperty(name);
  }
}
function TopBars({ bars, rootClass, vars }) {
  const [shown2, setShown] = useState9(() => /* @__PURE__ */ new Set());
  const adding = bars.filter((b) => b.show && !shown2.has(b.key));
  if (adding.length) setShown(/* @__PURE__ */ new Set([...shown2, ...adding.map((b) => b.key)]));
  const nodes = useRef6([]);
  const refit = () => fit(bars.map((_, i) => nodes.current[i]), rootClass, vars);
  const latest = useRef6(refit);
  latest.current = refit;
  useLayoutEffect3(refit);
  const sizes = useRef6(null);
  useEffect9(() => {
    if (typeof ResizeObserver !== "function") return void 0;
    sizes.current = new ResizeObserver(() => latest.current());
    for (const n of nodes.current) if (n) sizes.current.observe(n);
    return () => {
      sizes.current.disconnect();
      sizes.current = null;
    };
  }, []);
  return bars.map(
    (b, i) => shown2.has(b.key) || b.show ? /* @__PURE__ */ jsx18("div", { ref: (n) => {
      nodes.current[i] = n;
      if (n && sizes.current) sizes.current.observe(n);
    }, className: b.className, role: b.role, hidden: !b.show, children: b.children }, b.key) : null
  );
}

// src/live/UpdateNotice.jsx
import { Fragment as Fragment11, jsx as jsx19, jsxs as jsxs12 } from "react/jsx-runtime";
function UpdateNotice({ text, actions, messageClass, buttonClass }) {
  return /* @__PURE__ */ jsxs12(Fragment11, { children: [
    /* @__PURE__ */ jsx19("span", { className: messageClass, children: text }),
    actions.map((a) => /* @__PURE__ */ jsx19("button", { type: "button", className: `${buttonClass}${a.className ? ` ${a.className}` : ""}`, hidden: a.hidden, "aria-label": a.ariaLabel, onClick: a.onClick, children: a.label }, a.label))
  ] });
}

// src/ui/LiveRoot.jsx
import { useApolloClient, useQuery } from "@apollo/client/react";
import { useEffect as useEffect10, useReducer, useState as useState10 } from "react";
import { jsx as jsx20 } from "react/jsx-runtime";
function useReview() {
  const { data } = useQuery(doc(REVIEW), { fetchPolicy: "cache-only" });
  return data && data.review || null;
}

// src/ui/Banner.jsx
import { jsx as jsx21 } from "react/jsx-runtime";
var TopBars2 = (props) => /* @__PURE__ */ jsx21(TopBars, { rootClass: "rv-conn-on", vars: { first: "--banner-h", total: "--conn-h" }, ...props });
var UpdateNotice2 = (props) => /* @__PURE__ */ jsx21(UpdateNotice, { messageClass: "rv-update-msg", buttonClass: "rv-btn", ...props });
function useNow(on, ms = 1e3) {
  const [now, setNow] = useState11(() => Date.now());
  useEffect11(() => {
    if (!on) return void 0;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [on, ms]);
  return on ? now : Date.now();
}
function useChangesSource(notice) {
  const { data } = useQuery2(doc(CHANGE_SOURCES), { skip: !notice.content || notice.dismissed, fetchPolicy: "network-only" });
  const first = data && data.changeSources.sources[0];
  return first ? first.id : null;
}
function ReviewBars() {
  const words = wordsOf(window.REVIEW_SERVER);
  const { connection: conn, notice, unreadable, dismiss, reload } = useLive();
  const review = useReview();
  const revision = unreadable ? null : review && review.revision || null;
  const losing = conn.status !== "connected" && conn.status !== "expired";
  const now = useNow(losing);
  const holding = Boolean(revision && revision.status === "holding");
  const b = bannerWith(conn, now, revision, words, { stale: holding && Boolean(notice.content) });
  const text = noticeText(notice, words, { holding });
  const source = useChangesSource(notice);
  const bars = [
    { key: "banner", show: Boolean(b), className: b ? `rv-conn rv-conn-${b.tone}` : "rv-conn", role: b ? b.role : "status", children: b ? b.text : "" },
    {
      key: "notice",
      show: Boolean(text),
      className: "rv-update",
      role: "status",
      children: /* @__PURE__ */ jsx21(
        UpdateNotice2,
        {
          text: text || "",
          actions: [
            { label: "Reload", onClick: () => reload() },
            { label: "Reload and show changes", className: "rv-update-changes", hidden: holding || !(notice.content && source), onClick: () => reload({ changes: source }) },
            { label: "Dismiss", ariaLabel: "Dismiss this notice", onClick: () => dismiss() }
          ]
        }
      )
    }
  ];
  return /* @__PURE__ */ jsx21(TopBars2, { bars });
}

// src/ui/css.mjs
var BARS_CSS = [
  // the banner and the update notice: overlays, with a spacer of their height (TopBars) at the top of the
  // page. The spacer is an element and not padding, which would turn off the browser's scroll
  // anchoring: scrolled down, the text being read stays where it is when a bar comes or goes.
  'html.rv-conn-on body::before { content: ""; display: block; height: var(--conn-h, 0px); }',
  "@media (min-width: 61em) { html.rv-conn-on .toc-nav { top: calc(var(--conn-h, 0px) + 1rem); max-height: calc(100vh - var(--conn-h, 0px) - 2rem); } }",
  ".rv-conn { position: fixed; z-index: 60; top: 0; left: 0; right: 0; box-sizing: border-box; padding: 0.45rem 16px; font: 600 0.88rem/1.4 var(--sans); text-align: center; border-bottom: 2px solid var(--accent); background: var(--surface); color: var(--fg); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.25); }",
  ".rv-conn[hidden] { display: none; }",
  // the update notice sits where the banner would, under it when both show
  ".rv-update { position: fixed; z-index: 59; top: var(--banner-h, 0px); left: 0; right: 0; box-sizing: border-box; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.4rem 0.8rem; padding: 0.4rem 16px; font: 600 0.88rem/1.4 var(--sans); background: var(--accent-tint); color: var(--fg); border-bottom: 2px solid var(--accent); }",
  ".rv-update[hidden] { display: none; }",
  ".rv-conn-bad { background: var(--fg); color: var(--bg); border-bottom-color: var(--accent); }",
  ".rv-conn-ok, .rv-conn-info { background: var(--accent-tint); }",
  "html.rv-conn-on main h2, html.rv-conn-on .part > h3 { top: var(--conn-h, 0px); }",
  "html.rv-conn-on main section.reference > h2 { top: auto; }",
  "html.rv-conn-on .story .card > header, html.rv-conn-on .reference .card > header, html.rv-conn-on .story article.req > h4, html.rv-conn-on .reference .group > h4 { top: calc(var(--conn-h, 0px) + var(--bar1)); }",
  "html.rv-conn-on .reference .group article.req > h4 { top: calc(var(--conn-h, 0px) + var(--bar1) + var(--bar2)); }",
  "html.rv-conn-on [id] { scroll-margin-top: calc(var(--conn-h, 0px) + var(--bar1) + var(--bar2) + 0.75rem); }",
  "html.rv-conn-on article[id], html.rv-conn-on li[id], html.rv-conn-on h4[id], html.rv-conn-on .group[id] { scroll-margin-top: calc(var(--conn-h, 0px) + var(--bar1) + 0.25rem); }",
  "html.rv-conn-on .reference .group article[id] { scroll-margin-top: calc(var(--conn-h, 0px) + var(--bar1) + var(--bar2) + 0.25rem); }",
  "html.rv-conn-on section.story[id], html.rv-conn-on section.checks[id], html.rv-conn-on .part > h3[id], html.rv-conn-on #top { scroll-margin-top: var(--conn-h, 0px); }",
  "@media not all and (min-width: 61em) { html.rv-conn-on.menu-on section.story[id], html.rv-conn-on.menu-on section.checks[id], html.rv-conn-on.menu-on .part > h3[id], html.rv-conn-on.menu-on #top { scroll-margin-top: calc(var(--conn-h, 0px) + var(--bar1)); } }"
].join("\n");
var MOUNT_CSS = "[data-rv-mount] { display: contents; }";
var GIT_REFS_CSS = [
  ".git-ref { text-decoration: underline dotted; text-underline-offset: 0.2em; cursor: help; }",
  ".git-ref-pop { position: fixed; z-index: 1001; box-sizing: border-box; width: max-content; max-width: min(34rem, calc(100vw - 16px)); overflow: auto; padding: 0.5rem 0.75rem; text-align: left;",
  "  font: 0.85rem/1.4 var(--sans, system-ui, sans-serif); background: var(--surface, Canvas); color: var(--fg, CanvasText); border: 1px solid var(--rule, GrayText); border-radius: 6px; box-shadow: 0 4px 16px rgba(0,0,0,0.25); overflow-wrap: anywhere; }",
  ".git-ref-pop[hidden] { display: none; }",
  ".git-ref-subject { font-weight: 600; }",
  ".git-ref-by { color: var(--muted, GrayText); }",
  ".git-ref-body { margin-top: 0.4rem; white-space: pre-wrap; }",
  "@media print { .git-ref { text-decoration: none; } .git-ref-pop { display: none; } }"
].join("\n");
var REVIEWER_SETTINGS_CSS = [
  ".rv-rs { width: min(40rem, calc(100vw - 16px)); max-height: calc(100vh - 32px); padding: 0; border: 1px solid GrayText; border-radius: 6px; background: Canvas; color: CanvasText; }",
  ".rv-rs::backdrop { background: rgba(0, 0, 0, 0.4); }",
  ".rv-rs-head { display: flex; align-items: center; justify-content: space-between; padding: 0.4rem 0.4rem 0.4rem 1rem; border-bottom: 1px solid GrayText; position: sticky; top: 0; background: Canvas; }",
  ".rv-rs-close { min-width: 44px; min-height: 44px; border: 0; background: none; color: inherit; font-size: 1.5rem; cursor: pointer; }",
  ".rv-rs-body { padding: 0.2rem 1rem 1rem; font-size: 0.9rem; }",
  ".rv-rs-body h3 { font-size: 0.95rem; margin: 0.9rem 0 0.3rem; }",
  ".rv-rs-body p { margin: 0.25rem 0; }",
  ".rv-rs-note, .rv-rs-status { opacity: 0.75; }",
  ".rv-rs-warn { color: #b45309; }",
  ".rv-rs-profile { width: 100%; box-sizing: border-box; font: 0.85rem/1.4 ui-monospace, SFMono-Regular, Consolas, monospace; }",
  ".rv-rs-btn { font: inherit; font-size: 0.85rem; padding: 0.15rem 0.7rem; cursor: pointer; }",
  ".rv-rs-main { font-weight: 600; }",
  ".rv-rs-name { font: inherit; }",
  ".rv-rs-float { position: fixed; left: 8px; bottom: 8px; z-index: 4; }"
].join("\n");
var CHANGES_CSS = [
  ":root { --chg-add: #1d6b35; --chg-mod: #7a4d00; --chg-del: #a3261e; --chg-add-bg: #e3f3e7; --chg-del-bg: #fbe5e3; }",
  "@media (prefers-color-scheme: dark) { :root { --chg-add: #74d08f; --chg-mod: #f0c060; --chg-del: #ff8f85; --chg-add-bg: #17331f; --chg-del-bg: #3a1a18; } }",
  ".chg-ctl { border: 1px solid var(--rule); border-radius: 6px; padding: 0.4rem 0.5rem; margin: 0.6rem 0; font-size: 0.8rem; display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }",
  ".chg-opt, .chg-pick { flex-basis: 100%; }",
  ".chg-opt { display: flex; gap: 0.4rem; align-items: baseline; cursor: pointer; } .chg-opt:has(:disabled) { color: var(--muted); cursor: default; }",
  ".chg-opt input { margin: 0; accent-color: var(--accent); } .chg-opt small { display: block; color: var(--muted); }",
  ".chg-ctl button, .chg-ctl [type=text] { font: inherit; color: var(--fg); background: var(--surface); border: 1px solid var(--rule); border-radius: 3px; padding: 0.2rem 0.35rem; max-width: 100%; }",
  ".chg-pick { display: flex; flex-wrap: wrap; gap: 0.35rem; min-width: 0; } .chg-pick [type=text] { flex: 1 1 7rem; min-width: 0; font-family: var(--mono); }",
  ".chg-pick ul { flex-basis: 100%; list-style: none; margin: 0; padding: 0; max-height: 14rem; overflow: auto; } .chg-pick li button { width: 100%; text-align: left; border-color: transparent; overflow-wrap: anywhere; }",
  '.chg-ctl button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--bg); }',
  ".chg-ctl .chg-problem { flex-basis: 100%; margin: 0; color: var(--chg-del); }",
  ".chg-strip { margin: 0 0 1rem; padding: 0.6rem 0.9rem; border: 2px solid var(--fg); background: var(--surface); }",
  ".chg-strip h2 { font-size: 1.05rem; margin: 0 0 0.2rem; }",
  ".chg-strip ul { list-style: none; margin: 0; padding: 0; }",
  ".chg-strip li { margin: 0.25rem 0; overflow-wrap: anywhere; }",
  ".chg-strip .chg-meta { color: var(--muted); font-size: 0.78rem; line-height: 1.35; margin: 0.6rem 0 0; }",
  ".chg-strip .chg-problem { color: var(--chg-del); }",
  ".chg-mark { font-weight: 700; display: inline-block; min-width: 1.2em; }",
  ".chg-mark-added { color: var(--chg-add); } .chg-mark-changed { color: var(--chg-mod); } .chg-mark-removed { color: var(--chg-del); }",
  "button.chg-tag { position: relative; font: 600 0.72rem var(--sans, inherit); border-radius: 3px; padding: 0 0.3rem; margin-left: 0.4rem; cursor: pointer; background: var(--surface); border: 1px solid currentColor; }",
  "button.chg-tag-added { color: var(--chg-add); } button.chg-tag-changed { color: var(--chg-mod); border-style: dashed; }",
  "button.chg-tag-major { color: var(--chg-del); } button.chg-tag-check { color: var(--chg-mod); }",
  ".chg-strip .chg-effect { font-weight: 600; margin: 0.4rem 0 0; } .chg-strip .chg-effect-major { color: var(--chg-del); }",
  ".chg-why { color: var(--muted); font-size: 0.85em; }",
  ".chg { outline: 2px solid var(--chg-mod); outline-offset: 3px; } .chg-added { outline-color: var(--chg-add); }",
  ".chg-box { border-left: 3px solid var(--chg-mod); padding: 0.3rem 0.6rem; margin: 0.4rem 0; font-size: 0.88rem; }",
  ".chg-box dt { font-weight: 600; } .chg-box dd { margin: 0 0 0.4rem; overflow-wrap: anywhere; }",
  ".chg-box ul.chg-sub { margin: 0.2rem 0; padding-left: 1.1rem; }",
  ".chg-strip .chg-sum { color: var(--muted); font-size: 0.9rem; }",
  ".chg-case { border-left: 2px solid var(--rule); padding-left: 0.5rem; margin: 0.35rem 0; }",
  ".chg-case > p { margin: 0.2rem 0; } .chg-case .chg-table { color: var(--muted); font-size: 0.85rem; }",
  ".chg-lines { list-style: none; margin: 0.2rem 0; padding: 0; font-family: var(--mono); font-size: 0.82rem; }",
  ".chg-lines li { white-space: pre-wrap; overflow-wrap: anywhere; padding-left: 1.2em; text-indent: -1.2em; }",
  ".chg-lines .op-add { background: var(--chg-add-bg); } .chg-lines .op-del { background: var(--chg-del-bg); text-decoration: line-through; } .chg-lines .op-same { color: var(--muted); }",
  ".chg-unchanged { margin: 0.4rem 0; } .chg-unchanged > summary { cursor: pointer; color: var(--muted); font-size: 0.88rem; }",
  ".doc-block.chg-block-added, .doc-block.chg-block-changed { border-left: 3px solid var(--chg-mod); padding-left: 0.6rem; }",
  ".doc-block.chg-block-added { border-left-color: var(--chg-add); } .doc-block.chg-block-changed { border-left-style: dashed; }",
  ".diagram.chg-replaced { display: none; }",
  "ins.chg-ins { background: var(--chg-add-bg); color: var(--chg-add); text-decoration: none; }",
  "del.chg-del { background: var(--chg-del-bg); color: var(--chg-del); }",
  "html.chg-only main .doc-item:not(.chg), html.chg-only main .doc-section:not(.chg-has) { display: none; }",
  "@media (pointer: coarse), (max-width: 700px) {",
  "  .chg-opt, .chg-ctl [type=text], .chg-ctl button { min-height: 44px; font-size: 16px; } .chg-opt small { font-size: 0.8rem; }",
  '  button.chg-tag::after { content: ""; position: absolute; inset: -0.7rem -0.35rem; }',
  "}"
].join("\n");
var ATTENTION_CSS = [
  // the rating chip: Review filled, Maybe plain, Skip muted; first in the head after the state icon
  ".rv-att-pill { order: -1; display: inline-flex; align-items: center; gap: 0.25rem; font: 600 0.75rem/1.3 var(--sans); padding: 0.1rem 0.45rem; border-radius: 999px; border: 1px solid var(--rule); background: var(--surface); color: var(--fg); cursor: pointer; vertical-align: middle; white-space: nowrap; }",
  ".rv-att-pill:hover { border-color: var(--accent); }",
  '.rv-att-pill[data-level="review"] { background: var(--accent); border-color: var(--accent); color: var(--bg); }',
  '.rv-att-pill[data-level="skip"] { color: var(--muted); font-weight: 500; }',
  ".rv-att-info { opacity: 0.7; }",
  ".doc-head > .doc-card-state { order: -2; display: inline-flex; margin: 0; }",
  ".rv-rs-gear { display: inline-flex; align-items: center; justify-content: center; min-width: 36px; min-height: 36px; padding: 0; border: 1px solid transparent; border-radius: 6px; background: none; color: var(--muted); cursor: pointer; }",
  ".rv-rs-gear:hover { color: var(--accent); border-color: var(--rule); }",
  ".rv-att-mark { border: 0; cursor: pointer; }",
  ".rv-att-pop { position: absolute; z-index: 1000; max-width: min(32rem, calc(100vw - 16px)); padding: 0.6rem 0.8rem; font-size: 0.85rem; background: Canvas; color: CanvasText; border: 1px solid GrayText; border-radius: 6px; box-shadow: 0 4px 16px rgba(0,0,0,0.2); }",
  ".rv-att-pop p { margin: 0 0 0.4rem; }",
  ".rv-att-route { display: inline-block; font-size: 0.75rem; padding: 0 0.4em; border: 1px solid GrayText; border-radius: 3px; }",
  ".rv-att-factors { margin: 0; display: grid; grid-template-columns: max-content 1fr; gap: 0.3rem 0.8rem; }",
  ".rv-att-factors dt { font-weight: 600; }",
  ".rv-att-factors dd { margin: 0; }",
  ".rv-att-why, .rv-att-was, .rv-att-note, .rv-att-status { opacity: 0.75; }",
  ".rv-att-quote { margin: 0.2rem 0 0; padding-left: 0.6rem; border-left: 2px solid GrayText; font-style: italic; }",
  ".rv-att-find { margin-top: 0.6rem; padding-top: 0.5rem; border-top: 1px solid GrayText; }",
  ".rv-att-find-head { font-weight: 600; }",
  ".rv-att-input { font: inherit; width: 100%; box-sizing: border-box; margin: 0.2rem 0; }",
  "input.rv-att-input { width: auto; min-width: 12rem; }",
  ".rv-att-btn { font: inherit; font-size: 0.8rem; padding: 0.1rem 0.6rem; cursor: pointer; }",
  ".rv-att-main { font-weight: 600; }",
  ".rv-att-reply p { margin: 0.2rem 0; }"
].join("\n");
var PROGRESS_CSS = [
  "html.pw-on body { padding-bottom: calc(4.5rem + env(safe-area-inset-bottom, 0px)); }",
  ".pw { position: fixed; z-index: 15; right: calc(12px + env(safe-area-inset-right, 0px)); bottom: calc(12px + env(safe-area-inset-bottom, 0px)); display: flex; flex-direction: column; align-items: flex-end; gap: 8px; max-width: calc(100vw - 24px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)); font-size: 0.9rem; pointer-events: none; transition: transform 0.15s ease, opacity 0.15s ease; }",
  ".pw > * { pointer-events: auto; }",
  ".pw[hidden], .pw-panel[hidden], .pw-flag[hidden], .pw-list[hidden], .pw-empty[hidden], .pw-pane[hidden], .pw-new[hidden] { display: none; }",
  ".pw.pw-away { transform: translateY(calc(100% + 24px)); opacity: 0; visibility: hidden; pointer-events: none; }",
  "html.viewer-open .pw { display: none; }",
  ".pw button { font: inherit; color: var(--fg); cursor: pointer; }",
  ".pw button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }",
  ".pw-pill { display: flex; flex-direction: column; justify-content: center; gap: 4px; min-height: 44px; min-width: 44px; padding: 6px 14px; border: 1px solid var(--accent); border-radius: 22px; background: var(--surface); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.22); }",
  ".pw-pill:hover { background: var(--accent-tint); }",
  '.pw-pill[aria-expanded="true"] { background: var(--accent-tint); }',
  ".pw-pill-row { display: flex; align-items: center; gap: 6px; font-weight: 600; white-space: nowrap; }",
  ".pw-flag { display: inline-flex; align-items: center; justify-content: center; width: 1.2em; height: 1.2em; border-radius: 50%; background: var(--accent); color: var(--bg); font-size: 0.8em; }",
  ".pw-bar { display: block; height: 3px; border-radius: 2px; background: var(--rule); overflow: hidden; }",
  ".pw-fill { display: block; height: 100%; width: 0; background: var(--accent); transition: width 0.3s ease; }",
  ".pw-panel { box-sizing: border-box; width: 26rem; max-width: 100%; max-height: min(70vh, 34rem); display: flex; flex-direction: column; background: var(--surface); color: var(--fg); border: 1px solid var(--accent); border-radius: 6px; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.3); overflow: hidden; }",
  ".pw-offline { padding: 0 6px; border-radius: 9px; border: 1px solid var(--accent); font-size: 0.75rem; font-weight: 700; color: var(--accent); }",
  ".pw-offline[hidden] { display: none; }",
  ".pw-new { padding: 0 6px; border-radius: 9px; background: var(--accent); color: var(--bg); font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }",
  ".pw-head { display: flex; align-items: stretch; justify-content: space-between; gap: 8px; padding: 0 4px 0 4px; border-bottom: 1px solid var(--rule); background: var(--accent-tint); }",
  ".pw-tabs { display: flex; gap: 2px; }",
  ".pw-tab { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 10px; border: 0; border-bottom: 3px solid transparent; background: none; font-weight: 600; color: var(--muted) !important; }",
  '.pw-tab[aria-selected="true"] { border-bottom-color: var(--accent); color: var(--fg) !important; }',
  ".pw-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); }",
  ".pw-pane { display: flex; flex-direction: column; min-height: 0; flex: 1 1 auto; }",
  ".pw-title { margin: 0; padding: 8px 12px 4px; font-size: 0.82rem; color: var(--muted); }",
  ".pw-qstate { font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; font-size: 0.72rem; padding: 0 5px; border-radius: 2px; border: 1px solid var(--rule); color: var(--muted); }",
  ".pw-st-new { background: var(--accent); border-color: var(--accent); color: var(--bg); }",
  ".pw-st-waiting { border-color: var(--accent); color: var(--accent); }",
  ".pw-close { min-width: 44px; min-height: 44px; border: 0; background: none; font-size: 1.4rem; line-height: 1; }",
  ".pw-list { list-style: none; margin: 0; padding: 4px 0; overflow-y: auto; flex: 1 1 auto; overscroll-behavior: contain; }",
  ".pw-list li { margin: 0; }",
  ".pw-item { display: block; width: 100%; min-height: 44px; box-sizing: border-box; padding: 6px 12px; border: 0; border-bottom: 1px solid var(--rule); background: none; text-align: left; }",
  ".pw-list li:last-child .pw-item { border-bottom: 0; }",
  ".pw-item:hover, .pw-item:focus-visible { background: var(--accent-tint); }",
  ".pw-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; font-size: 0.8rem; color: var(--muted); }",
  ".pw-kind { font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--fg); }",
  ".pw-high { font-weight: 700; color: var(--accent); }",
  ".pw-on { overflow-wrap: anywhere; }",
  ".pw-answering { font-style: italic; }",
  ".pw-name { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-top: 2px; }",
  ".pw-empty { margin: 0; padding: 12px; color: var(--muted); }",
  ".pw-foot { padding: 8px 12px; border-top: 1px solid var(--rule); }",
  ".pw-filter { min-height: 44px; padding: 0 12px; border: 1px solid var(--rule); border-radius: 3px; background: var(--surface); }",
  '.pw-filter[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--bg); }',
  ".pw-head { position: relative; }",
  ".pw-tabs { flex: 1; }",
  ".pw-more { min-width: 44px; min-height: 44px; border: 0; background: none; font-size: 1.4rem; line-height: 1; }",
  ".pw-more[hidden], .pw-menu[hidden] { display: none; }",
  '.pw-more[aria-expanded="true"] { background: var(--surface); }',
  ".pw-menu { position: absolute; z-index: 2; right: 4px; top: 45px; display: flex; flex-direction: column; min-width: 12rem; background: var(--surface); border: 1px solid var(--accent); border-radius: 4px; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3); }",
  ".pw-menuitem { min-height: 44px; padding: 0 14px; border: 0; background: none; text-align: left; white-space: nowrap; }",
  ".pw-menuitem:hover, .pw-menuitem:focus-visible { background: var(--accent-tint); }",
  ".pw-extra p { margin: 6px 0 0; }",
  ".pw-waiting { color: var(--muted); }",
  ".pw-stale { margin-top: 6px; }",
  ".pw-stale > summary { cursor: pointer; color: var(--accent); min-height: 44px; display: flex; align-items: center; }",
  ".pw-stale ul { margin: 0; padding-left: 1.2rem; max-height: 8rem; overflow-y: auto; overflow-wrap: anywhere; }",
  ".pw-problem { overflow-wrap: anywhere; }",
  "aside.note.pw-flash, article.req.pw-flash { animation: pw-flash 1.6s ease-out; }",
  "aside.note:focus, article.req:focus { outline: 2px solid var(--accent); outline-offset: 2px; }",
  "@keyframes pw-flash { from { box-shadow: 0 0 0 4px var(--accent); } to { box-shadow: 0 0 0 4px transparent; } }",
  "@media (prefers-reduced-motion: reduce) { .pw, .pw-fill { transition: none; } aside.note.pw-flash, article.req.pw-flash { animation: none; } }",
  "@media (max-width: 700px) {",
  "  .pw { left: calc(12px + env(safe-area-inset-left, 0px)); }",
  "  .pw-panel { width: 100%; max-height: min(65vh, 34rem); }",
  "}",
  // with the phone menu's bar, the count sits in the bar, at its right, and the panel opens below it: nothing on the page is covered
  "@media not all and (min-width: 61em) {",
  "html.menu-on .pw { top: calc(var(--conn-h, 0px) + 4px); bottom: auto; flex-direction: column-reverse; z-index: 6; }",
  "html.menu-on body { padding-bottom: 0; }",
  "html.menu-on .pw-pill { min-height: 36px; padding: 2px 10px; gap: 2px; box-shadow: none; border-radius: 18px; }",
  "html.menu-on .pw-pill-row { font-size: 0.8rem; }",
  "html.menu-on .pw-bar { height: 2px; }",
  "html.menu-on .menu-where { padding-right: 9.5rem; }",
  "html.menu-on .pw.pw-away { transform: translateY(-120%); }",
  "}"
].join("\n");
var THREAD_CSS = [
  ".th { margin: 0.2rem 0; }",
  ".th-qa { margin: 0.6rem 0 0; padding-top: 0.6rem; border-top: 1px solid var(--rule); }",
  ".th-qa:first-child { margin-top: 0.2rem; padding-top: 0; border-top: 0; }",
  ".th-blk { box-sizing: border-box; max-width: 62ch; font-size: 0.84rem; line-height: 1.45; overflow-wrap: anywhere; }",
  ".th-them { margin: 0.35rem 0 0 1.1rem; padding: 0.35rem 0.65rem 0.45rem; background: var(--accent-tint); border-left: 3px solid var(--accent); border-radius: 0 4px 4px 0; }",
  ".th-k { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 0.5rem; margin: 0 0 0.15rem; font-family: var(--sans); font-size: 0.76rem; font-weight: 600; color: var(--muted); }",
  ".th-when { font-weight: 400; }",
  ".th-new { padding: 0 0.35rem; border-radius: 2px; background: var(--accent); color: var(--bg); font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }",
  ".th-text { margin: 0; white-space: pre-wrap; }",
  ".th-meta { margin: 0.15rem 0; font-size: 0.76rem; font-style: italic; color: var(--muted); }",
  ".th-body > :first-child { margin-top: 0; }",
  ".th-body > :last-child { margin-bottom: 0; }",
  ".th-body p { margin: 0.3rem 0; }",
  ".th-body ul, .th-body ol { margin: 0.3rem 0; padding-left: 1.3rem; }",
  ".th-body li > ul, .th-body li > ol { margin: 0.1rem 0; }",
  ".th-body blockquote { margin: 0.3rem 0; padding-left: 0.6rem; border-left: 2px solid var(--rule); color: var(--muted); }",
  ".th-body pre { margin: 0.3rem 0; padding: 0.4rem 0.5rem; overflow-x: auto; background: var(--bg); border: 1px solid var(--rule); border-radius: 3px; font-size: 0.9em; max-width: 100%; }",
  ".th-body pre code { background: none; padding: 0; white-space: pre; overflow-wrap: normal; }",
  ".th-body a { color: var(--accent); }",
  ".th-wait { box-sizing: border-box; max-width: 62ch; margin: 0.35rem 0 0 1.1rem; padding: 0.2rem 0.65rem; border-left: 3px dashed var(--rule); font-size: 0.8rem; font-style: italic; color: var(--muted); }",
  ".th code { font-size: 0.9em; }",
  // a proposed answer: set apart from the reply, its text in boxes as it would be stored
  ".th-prop { box-sizing: border-box; max-width: 62ch; margin: 0.45rem 0 0 1.1rem; padding: 0.35rem 0.65rem 0.5rem; border: 1px dashed var(--accent); border-radius: 4px; background: var(--surface); font-size: 0.84rem; line-height: 1.45; overflow-wrap: anywhere; }",
  ".th-prop-off { padding: 0.15rem 0.65rem; border-style: dotted; border-color: var(--rule); color: var(--muted); }",
  ".th-prop-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; margin: 0; }",
  ".th-prop-on { margin: 0.15rem 0 0.1rem; color: var(--muted); }",
  ".th-prop-fields { margin: 0.1rem 0 0.3rem; }",
  ".th-prop-fields dt { font-size: 0.76rem; font-weight: 600; color: var(--muted); }",
  ".th-prop-fields dd { margin: 0 0 0.2rem; padding: 0.2rem 0.45rem; background: var(--bg); color: var(--fg); border: 1px solid var(--rule); border-radius: 3px; }",
  ".th-prop-warn { margin: 0.3rem 0; padding: 0.2rem 0.45rem; border-left: 3px solid var(--accent); background: var(--accent-tint); font-weight: 600; }",
  ".th-prop-done { margin: 0.3rem 0 0; font-weight: 600; }",
  ".th-prop-note { box-sizing: border-box; max-width: 62ch; margin: 0.35rem 0 0 1.1rem; font-size: 0.8rem; font-style: italic; color: var(--muted); }",
  ".th-prop-btns { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; margin-top: 0.4rem; }",
  ".th-prop-btn { font: inherit; padding: 0.15rem 0.7rem; border: 1px solid var(--rule); border-radius: 3px; background: var(--surface); color: var(--fg); cursor: pointer; }",
  ".th-prop-btn:hover { border-color: var(--accent); }",
  ".th-prop-main { background: var(--accent); border-color: var(--accent); color: var(--bg); }",
  ".th-prop-btn:disabled { opacity: 0.5; cursor: not-allowed; }",
  ".th-prop-status { color: var(--muted); }",
  "@media (pointer: coarse), (max-width: 700px) {",
  "  .th-prop-btn { min-height: 44px; min-width: 44px; box-sizing: border-box; }",
  "  .th-prop, .th-prop-note { margin-left: 0; }",
  "}"
].join("\n");
var ITEM_ACTIONS_CSS = [
  // line-height is left to the heading, so the buttons sit in the middle of a pinned bar
  ".ia-acts { font-family: var(--sans); font-size: 0.78rem; font-weight: 400; font-style: normal; white-space: nowrap; letter-spacing: normal; text-transform: none; }",
  ".ia-acts.ia-head { float: right; margin-left: 0.5rem; }",
  ".ia-acts.ia-flex { order: 9; margin-left: auto; flex: none; display: inline-flex; align-items: center; }",
  ".ia-acts.ia-row { display: flex; justify-content: flex-end; align-items: center; min-height: 1.6rem; margin: 0 0 0.2rem; }",
  ".ia-acts button { font: inherit; line-height: 1.4; vertical-align: middle; cursor: pointer; margin-left: 0.25rem; }",
  // one speech bubble per item, always there: quiet with nothing said, accent with a count, filled when something is new
  ".ia-bubble { display: inline-flex; align-items: center; justify-content: center; gap: 0.25rem; min-width: 28px; min-height: 28px; box-sizing: border-box; padding: 0 0.35rem; border: 1px solid transparent; border-radius: 999px; background: none; color: var(--muted); }",
  ".ia-bubble:hover { color: var(--accent); border-color: var(--rule); }",
  ".ia-bubble.ia-has { color: var(--accent); border-color: var(--accent); font-weight: 600; }",
  ".ia-bubble.ia-new { background: var(--accent); color: var(--bg); }",
  ".ia-carry { display: flex; align-items: center; gap: 0.3rem; margin: 0.2rem 0 0.4rem; font-weight: 600; }",
  ".ia-new-tag { font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }",
  ".ia-acts button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; opacity: 1; }",
  "@media (hover: none) {",
  "  :root { --bar1: 44px; --bar2: 44px; }",
  "}",
  // the panel
  ".ia-panel { position: absolute; z-index: 21; box-sizing: border-box; max-width: calc(100vw - 16px); background: var(--surface); color: var(--fg); border: 1px solid var(--accent); border-radius: 4px; box-shadow: 0 4px 18px rgba(0, 0, 0, 0.28); padding: 0.2rem 0.7rem 0.6rem; font-size: 0.9rem; }",
  ".ia-panel[hidden], .ia-panel [hidden] { display: none; }",
  // the title bar is the drag handle; only it takes touch for itself, so the content still scrolls
  ".ia-p-head { display: flex; align-items: center; gap: 0.4rem; margin: -0.2rem -0.7rem 0; padding: 0 0.3rem 0 0.5rem; border-bottom: 1px solid var(--rule); border-radius: 4px 4px 0 0; background: var(--accent-tint); cursor: move; touch-action: none; user-select: none; -webkit-user-select: none; }",
  ".ia-p-head:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }",
  ".ia-dragging, .ia-dragging .ia-p-head { cursor: grabbing; }",
  ".ia-dragging { box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35); }",
  ".ia-grip { color: var(--muted); font-size: 1rem; line-height: 1; }",
  ".ia-p-title { flex: 1; margin: 0.3rem 0; font-weight: 600; overflow-wrap: anywhere; }",
  ".ia-close { min-width: 2.2rem; min-height: 2.2rem; border: 0; background: none; color: var(--fg); font: inherit; font-size: 1.3rem; line-height: 1; cursor: pointer; }",
  ".ia-context { max-height: 9rem; overflow: auto; border-bottom: 1px solid var(--rule); font-size: 0.85rem; }",
  ".ia-context .note { margin: 0.3rem 0; }",
  ".ia-context .peek-head { margin: 0.3rem 0; }",
  ".ia-thread { max-height: min(26rem, 55vh, calc(var(--ia-vvh, 100vh) - 14rem)); min-height: 5rem; overflow: auto; overscroll-behavior: contain; }",
  ".ia-cue { display: block; margin: 0.3rem auto 0; font: inherit; font-size: 0.8rem; padding: 0.1rem 0.8rem; border: 1px solid var(--accent); border-radius: 999px; background: var(--accent-tint); color: var(--fg); cursor: pointer; }",
  "@media (pointer: coarse), (max-width: 700px) { .ia-cue { min-height: 44px; } }",
  ".ia-outcome { margin-top: 0.5rem; }",
  ".ia-empty { color: var(--muted); margin: 0.5rem 0; }",
  ".ia-hint { margin: 0.5rem 0 0; padding: 0.25rem 0.5rem; border-left: 3px solid var(--accent); background: var(--accent-tint); font-size: 0.85rem; }",
  ".ia-kinds { margin: 0.5rem 0 0; color: var(--muted); font-size: 0.85rem; }",
  ".ia-label { display: block; margin: 0.5rem 0 0.2rem; color: var(--muted); }",
  ".ia-text { font: inherit; width: 100%; box-sizing: border-box; background: var(--bg); color: var(--fg); border: 1px solid var(--rule); border-radius: 3px; padding: 0.35rem; resize: vertical; }",
  ".ia-row-btns, .ia-p-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; margin-top: 0.4rem; }",
  ".ia-btn { font: inherit; padding: 0.15rem 0.7rem; border: 1px solid var(--rule); border-radius: 3px; background: var(--surface); color: var(--fg); cursor: pointer; }",
  ".ia-btn:hover { border-color: var(--accent); }",
  ".ia-submit { background: var(--accent); border-color: var(--accent); color: var(--bg); }",
  ".ia-status { color: var(--muted); }",
  ".ia-key { color: var(--muted); font-size: 0.8rem; visibility: hidden; }",
  ".ia-form:focus-within .ia-key { visibility: visible; }",
  "@media (hover: none), (pointer: coarse) { .ia-key { display: none; } }",
  "@media (pointer: coarse), (max-width: 700px) {",
  "  .ia-btn, .ia-close { min-height: 44px; min-width: 44px; }",
  "  .ia-p-head { min-height: 44px; }",
  "  .ia-text { font-size: 16px; padding: 0.5rem; }",
  "}"
].join("\n");
var CONTROLS_CSS = [
  ".rv { font-size: 0.88rem; }",
  ".rv-note, .rv-req { margin-top: 0.5rem; padding-top: 0.5rem; border-top: 1px dashed var(--rule); }",
  ".rv-req-routine { margin: 0; padding: 0; border: 0; }",
  ".rv-req-routine > .rv-missing:empty { display: none; }",
  ".rv-reviewed { margin: 0.3rem 0; color: var(--muted); }",
  ".rv-changed { margin: 0.3rem 0; font-weight: 600; }",
  ".rv-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; margin: 0.3rem 0; }",
  ".rv-btn { font: inherit; padding: 0.15rem 0.7rem; border: 1px solid var(--rule); border-radius: 3px; background: var(--surface); color: var(--fg); cursor: pointer; }",
  ".rv-btn[hidden] { display: none; }",
  // over the display it gets on a phone
  '.rv-btn[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--bg); }',
  ".rv-btn:hover { border-color: var(--accent); }",
  ".rv-small { padding: 0 0.4rem; font-size: 0.8rem; }",
  ".rv-state { display: inline-block; min-width: 7em; color: var(--muted); }",
  ".rv-skip { margin: 0 0 0.3rem; font-size: 0.85rem; color: var(--muted); }",
  ".rv-status { color: var(--muted); }",
  // its space is kept, so nothing moves when a box takes focus
  ".rv-hint { color: var(--muted); font-size: 0.8rem; visibility: hidden; }",
  ".rv-field:focus-within .rv-hint { visibility: visible; }",
  "@media (hover: none), (pointer: coarse) { .rv-hint { display: none; } }",
  ".rv-field { margin: 0.3rem 0; }",
  ".rv-overrule { margin: 0.3rem 0; } .rv-overrule .rv-field label { color: inherit; font-weight: 600; }",
  ".rv-field label { display: block; color: var(--muted); }",
  ".rv-text { font: inherit; width: 100%; max-width: 40rem; box-sizing: border-box; background: var(--bg); color: var(--fg); border: 1px solid var(--rule); border-radius: 3px; padding: 0.3rem; }",
  ".rv-more > summary { cursor: pointer; color: var(--accent); display: inline-block; }",
  ".rv-more[open] { flex-basis: 100%; }",
  ".rv-missing { margin: 0.2rem 0; }",
  ".rv-fail { margin: 0.3rem 0; padding: 0.3rem 0.5rem; border-left: 3px solid var(--accent); background: var(--accent-tint); font-size: 0.88rem; overflow-wrap: anywhere; }",
  ".rv-btn:disabled, .ia-btn:disabled { opacity: 0.5; cursor: not-allowed; }",
  // in the page itself, not in a preview of a finished item; one a link has just gone to shows all the same
  "html.rv-open-only :is(main, header) [data-rv-done]:not(:target, :has(:target)) { display: none; }",
  ".rv-check { display: inline-flex; align-items: center; gap: 0.5rem; cursor: pointer; }",
  ".rv-check input { width: 1.2rem; height: 1.2rem; margin: 0; }",
  ".rv-missing li { overflow-wrap: anywhere; }",
  // touch: every control at least 44px, text boxes at 16px so focusing one doesn't zoom the page
  "@media (pointer: coarse), (max-width: 700px) {",
  "  .rv-btn, .rv-more > summary, .rv-check { min-height: 44px; min-width: 44px; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; }",
  "  .rv-more > summary { padding: 0 0.8rem; border: 1px solid var(--rule); border-radius: 3px; }",
  "  .rv-check { padding-right: 0.6rem; }",
  "  .rv-text { font-size: 16px; padding: 0.5rem; max-width: 100%; }",
  "}"
].join("\n");
var STATE_CSS = [
  ".doc-item[data-rv-finished]:not(.rv-open):not(:target) > :not(.doc-head):not(.ia-outcome):not(.rv) { display: none; }",
  ".doc-item[data-rv-finished]:not(.rv-open):not(:target) > .doc-head { cursor: pointer; }"
].join("\n");
var CSS2 = [MOUNT_CSS, STATE_CSS, BARS_CSS, GIT_REFS_CSS, REVIEWER_SETTINGS_CSS, CHANGES_CSS, ATTENTION_CSS, PROGRESS_CSS, THREAD_CSS, ITEM_ACTIONS_CSS, CONTROLS_CSS].join("\n");

// src/ui/Attention.jsx
import { useMutation as useMutation2 } from "@apollo/client/react";
import { Fragment as Fragment12, useContext as useContext12, useEffect as useEffect12, useLayoutEffect as useLayoutEffect4, useMemo as useMemo5, useRef as useRef7, useState as useState13 } from "react";

// src/ui/error-text.mjs
import { CombinedGraphQLErrors, ServerError, ServerParseError } from "@apollo/client/errors";
function errorText(error) {
  if (CombinedGraphQLErrors.is(error)) return error.errors.map((e) => e.message).join("\n") || "Not saved";
  if (ServerError.is(error) || ServerParseError.is(error)) {
    const status = error.statusCode;
    if (status === 403 || status === 421) return EXPIRED;
    let said = "";
    try {
      said = JSON.parse(error.bodyText).error || "";
    } catch {
    }
    return said || `HTTP ${status}`;
  }
  return UNREACHABLE;
}

// src/ui/review-saves.mjs
import { useCallback as useCallback2, useState as useState12 } from "react";
import { useApolloClient as useApolloClient2, useMutation } from "@apollo/client/react";

// src/ui/review-index.mjs
var isObject = (v) => Boolean(v) && typeof v === "object";
function newMarks(index, qs, id) {
  const marks = {};
  for (const q of qs) if (index.isNew(q)) marks[q.id] = q.replied || "yes";
  if (id && index.outcomeNew(id)) marks[`o:${id}`] = index.answers[id].resolved || "yes";
  return marks;
}
function allMarks(index) {
  const marks = newMarks(index, index.review.questions.filter(isObject), null);
  for (const id of Object.keys(index.answers)) Object.assign(marks, newMarks(index, [], id));
  return marks;
}

// src/ui/review-saves.mjs
function newSendKey() {
  if (globalThis.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}
function useSendKeys() {
  const [keys, setKeys] = useState12({});
  return {
    keyFor(what) {
      if (keys[what]) return keys[what];
      const key = newSendKey();
      setKeys((k) => k[what] ? k : { ...k, [what]: key });
      return key;
    },
    done(what) {
      setKeys((k) => {
        if (!(what in k)) return k;
        const { [what]: _gone, ...rest } = k;
        return rest;
      });
    }
  };
}

// src/ui/Attention.jsx
import { Fragment as Fragment13, jsx as jsx22, jsxs as jsxs13 } from "react/jsx-runtime";
var FACTORS = [
  { key: "decided", name: "Already decided", values: ["yes", "partly", "no"] },
  { key: "uncertainty", name: "Agent uncertainty", values: ["high", "medium", "low"] },
  { key: "impact", name: "Impact", values: ["high", "medium", "low"] },
  { key: "leverage", name: "Reviewer leverage", values: ["high", "medium", "low"] }
];
function routeText(route) {
  if (!route || route === "reviewer") return "Reviewer";
  return route.indexOf("specialist:") === 0 ? `Specialist: ${route.slice(11)}` : route;
}
function specialistText(ss) {
  const name = `The ${ss.specialist ? `${ss.specialist} ` : ""}specialist`;
  const on = ss.date ? ` (${ss.date})` : "";
  return {
    waiting: `${name} hasn’t reviewed this yet, or their review isn’t recorded.`,
    "needs-approval": `${name} has reviewed this${on}. Their decision is waiting for your approval.`,
    "cant-decide": `${name} reviewed this${on} but couldn’t decide, so it’s yours to decide.`,
    decided: `${name} reviewed and decided this${on}. Nothing to approve.`,
    agreed: `${name} reviewed this${on} and agrees with your decision.`
  }[ss.state] || "";
}
var qTarget = (q) => q.note != null ? `note:${q.note}` : q.finding != null ? `finding:${q.finding}` : q.at != null ? `at:${q.at}` : `on:${q.on}`;
function findQuestion(items, questions, id) {
  const v = items[id];
  const ids = [id];
  if (v) {
    for (const k of Object.keys(items)) if (items[k].ref === v.ref && ids.indexOf(k) < 0) ids.push(k);
  }
  let found = null;
  for (const q of questions) if (q && q.kind === "find-decision" && ids.indexOf(qTarget(q)) >= 0) found = q;
  return found;
}
function Factor({ f, id, v, editable, finding, act }) {
  const [status, setStatus] = useState13("");
  const [picked, setPicked] = useState13(null);
  const corr = v.corrections || {};
  const rated = v.factors[f.key] || {};
  let now = corr[f.key] || rated.value;
  if (f.key === "decided" && finding && !v.decision) now = "yes";
  const value = editable ? /* @__PURE__ */ jsx22(
    "select",
    {
      "aria-label": f.name,
      value: picked == null ? now : picked,
      onChange: (e) => {
        const x = e.target.value;
        setPicked(x);
        if (f.key === "decided" && x === "yes" && rated.value !== "yes" && !v.decision) {
          act.startFinding(id, setStatus);
          setPicked(null);
        } else act.correct(id, f.key, x, setStatus).then(() => setPicked(null));
      },
      children: f.values.map((x) => /* @__PURE__ */ jsx22("option", { value: x, children: x + (x === rated.value && corr[f.key] ? " (rater)" : "") }, x))
    }
  ) : /* @__PURE__ */ jsx22("span", { className: "rv-att-value", children: now || "?" });
  const d = v.decision;
  return /* @__PURE__ */ jsxs13(Fragment13, { children: [
    /* @__PURE__ */ jsx22("dt", { children: f.name }),
    /* @__PURE__ */ jsxs13("dd", { children: [
      value,
      corr[f.key] && now === corr[f.key] ? /* @__PURE__ */ jsx22("span", { className: "rv-att-was", children: ` corrected from ${rated.value}` }) : null,
      /* @__PURE__ */ jsx22("span", { className: "rv-att-status", "aria-live": "polite", children: status }),
      rated.why ? /* @__PURE__ */ jsx22("div", { className: "rv-att-why", children: /* @__PURE__ */ jsx22(Refs, { text: rated.why }) }) : null,
      f.key === "decided" && d ? /* @__PURE__ */ jsxs13(Fragment13, { children: [
        /* @__PURE__ */ jsx22("div", { className: "rv-att-why", children: `You decided it${d.how === "typed" ? ", in your words here" : ""}${d.date ? `, ${d.date}` : ""}:` }),
        /* @__PURE__ */ jsx22("blockquote", { className: "rv-att-quote", children: /* @__PURE__ */ jsx22(Refs, { text: d.quote }) })
      ] }) : f.key === "decided" && rated.origin ? /* @__PURE__ */ jsxs13(Fragment13, { children: [
        /* @__PURE__ */ jsx22("div", { className: "rv-att-why", children: /* @__PURE__ */ jsx22(Refs, { text: `Origin: ${rated.origin}${rated.on ? `, on ${rated.on}` : ""}${rated.date ? `, ${rated.date}` : ""}` }) }),
        rated.quote ? /* @__PURE__ */ jsx22("blockquote", { className: "rv-att-quote", children: /* @__PURE__ */ jsx22(Refs, { text: rated.quote }) }) : null
      ] }) : null
    ] })
  ] });
}
function FindPanel({ id, q, act }) {
  const [status, setStatus] = useState13("");
  const [hint, setHint] = useState13("");
  const [typed, setTyped] = useState13("");
  const p = q && q.proposalView;
  const reply = (html2) => /* @__PURE__ */ jsx22(Html, { className: "rv-att-reply", html: html2 });
  const statusEl = /* @__PURE__ */ jsx22("span", { className: "rv-att-status", "aria-live": "polite", children: status });
  let found = null;
  if (!q) {
    found = /* @__PURE__ */ jsx22("p", { children: "Asking where you said it…" });
  } else if (q.status !== "answered") {
    found = /* @__PURE__ */ jsx22("p", { children: q.wakeFailed ? "Nobody could look for it: the answerer failed. Type the decision below instead." : q.answering ? "Looking for where you said it…" : "Asked where you said it; waiting for an answer." });
  } else if (p && p.status === "open") {
    return /* @__PURE__ */ jsxs13("section", { className: "rv-att-find", "aria-label": "Where you decided it", children: [
      /* @__PURE__ */ jsx22("p", { className: "rv-att-find-head", children: "You say you already decided this." }),
      q.replyHtml ? reply(q.replyHtml) : null,
      /* @__PURE__ */ jsx22("p", { children: `Found what may be your words${p.fields.date ? `, from ${p.fields.date}` : ""}:` }),
      /* @__PURE__ */ jsx22("blockquote", { className: "rv-att-quote", children: /* @__PURE__ */ jsx22(Refs, { text: p.fields.quote }) }),
      /* @__PURE__ */ jsxs13("p", { children: [
        /* @__PURE__ */ jsx22("button", { type: "button", className: "rv-att-btn rv-att-main", onClick: () => act.useQuote(id, q, "use", setStatus), children: "That’s it" }),
        " ",
        /* @__PURE__ */ jsx22("button", { type: "button", className: "rv-att-btn", onClick: () => act.useQuote(id, q, "dismiss", setStatus), children: "Not this" }),
        statusEl
      ] })
    ] });
  } else {
    found = /* @__PURE__ */ jsxs13(Fragment13, { children: [
      reply(q.replyHtml),
      /* @__PURE__ */ jsxs13("p", { children: [
        /* @__PURE__ */ jsx22("input", { value: hint, onChange: (e) => setHint(e.target.value), type: "text", className: "rv-att-input", "aria-label": "Where you think you said it", placeholder: "Where you think you said it" }),
        " ",
        /* @__PURE__ */ jsx22("button", { type: "button", className: "rv-att-btn", onClick: () => {
          const h = hint.trim();
          if (h) act.find(id, h, setStatus);
        }, children: "Look there" })
      ] })
    ] });
  }
  return /* @__PURE__ */ jsxs13("section", { className: "rv-att-find", "aria-label": "Where you decided it", children: [
    /* @__PURE__ */ jsx22("p", { className: "rv-att-find-head", children: "You say you already decided this." }),
    found,
    /* @__PURE__ */ jsx22("textarea", { value: typed, onChange: (e) => setTyped(e.target.value), className: "rv-att-input", rows: 2, "aria-label": "The decision, in your words", placeholder: "Or type the decision, in your words" }),
    /* @__PURE__ */ jsxs13("p", { children: [
      /* @__PURE__ */ jsx22("button", { type: "button", className: "rv-att-btn", onClick: () => {
        const t = typed.trim();
        if (t) act.say(id, t, setStatus);
      }, children: "Save as decided" }),
      " ",
      /* @__PURE__ */ jsx22("button", { type: "button", className: "rv-att-btn", onClick: () => act.neverMind(id, q), children: "Never mind: it wasn’t decided" }),
      statusEl
    ] })
  ] });
}
function PopBody({ id, mark, att, items, questions, finding, putAside, act }) {
  const v = items[id];
  const why = mark ? `Marked ${mark} by whoever wrote it; the rater hasn’t rated it.` : "";
  const markLine = mark ? /* @__PURE__ */ jsx22("p", { className: "rv-att-sr", children: v ? `${why} It is about ${id.slice(id.lastIndexOf(".") + 1).replace(/^on:/, "")}, rated below. Correcting a factor re-rates that.` : `${why} Nothing it is about has been rated, so there are no factors to show.` }) : null;
  if (!v) return markLine;
  const ss = v.specialistState;
  const editable = att.canCorrect ? att.correctable || [] : [];
  const fq = findQuestion(items, questions, id);
  return /* @__PURE__ */ jsxs13(Fragment13, { children: [
    markLine,
    /* @__PURE__ */ jsxs13("p", { className: "rv-att-head", children: [
      /* @__PURE__ */ jsx22("strong", { children: levelText(v.level) }),
      " ",
      /* @__PURE__ */ jsx22("span", { className: "rv-att-route", children: ss && ss.state === "needs-approval" ? "Needs your approval" : routeText(v.route) }),
      v.rated && v.rated.level !== v.level ? /* @__PURE__ */ jsx22("span", { className: "rv-att-was", children: ` rated ${levelText(v.rated.level)} before your corrections` }) : null
    ] }),
    ss ? /* @__PURE__ */ jsxs13(Fragment13, { children: [
      /* @__PURE__ */ jsx22("p", { className: "rv-att-sr", "data-specialist-state": ss.state, children: specialistText(ss) }),
      ss.decision ? /* @__PURE__ */ jsx22("p", { className: "rv-att-sr", children: /* @__PURE__ */ jsx22(Refs, { text: `Their decision: ${ss.decision}` }) }) : null,
      ss.why ? /* @__PURE__ */ jsx22("p", { className: "rv-att-sr rv-att-why", children: /* @__PURE__ */ jsx22(Refs, { text: ss.why }) }) : null
    ] }) : null,
    /* @__PURE__ */ jsx22("dl", { className: "rv-att-factors", children: FACTORS.map((f) => /* @__PURE__ */ jsx22(Fragment12, { children: /* @__PURE__ */ jsx22(Factor, { f, id, v, editable: editable.indexOf(f.key) >= 0, finding: finding[id], act }) }, f.key)) }),
    !v.decision && (finding[id] || fq && !putAside[fq.id]) ? /* @__PURE__ */ jsx22(FindPanel, { id, q: fq, act }) : null,
    !att.canCorrect ? /* @__PURE__ */ jsx22("p", { className: "rv-att-note", children: "Read-only: correcting a factor needs the attention-rater skill, which this server could not load." }) : null
  ] });
}
function Attention() {
  const review = useReview();
  const att = review && review.attention || null;
  const questions = review && review.questions || [];
  const items = useMemo5(() => Object.fromEntries((att && att.items || []).map((r) => [r.target, r])), [att]);
  const open = useContext12(OpenPillContext);
  const { togglePill } = useContext12(ActionsContext);
  const popRef = useRef7(null);
  const [finding, setFinding] = useState13({});
  const [putAside, setPutAside] = useState13({});
  const [setFactor] = useMutation2(doc(SET_FACTOR));
  const [findDecision] = useMutation2(doc(FIND_DECISION));
  const sendKeys = useSendKeys();
  const [sayDecision] = useMutation2(doc(SAY_DECISION));
  const [actOnProposal] = useMutation2(doc(ACT_ON_PROPOSAL));
  const gone = Boolean(open) && !items[open.id] && !open.mark;
  useEffect12(() => {
    if (gone) togglePill(null);
  }, [gone, togglePill]);
  useLayoutEffect4(() => {
    if (!open || !popRef.current) return;
    const pop = popRef.current;
    const r = open.el.getBoundingClientRect();
    const gap = 6;
    const margin = 8;
    const vh = window.innerHeight || document.documentElement.clientHeight;
    pop.style.maxHeight = "";
    pop.style.overflowY = "";
    const h = pop.offsetHeight;
    const below = vh - r.bottom - gap - margin;
    const above = r.top - gap - margin;
    let top;
    if (h <= below || below >= above) {
      top = r.bottom + gap;
      if (h > below) {
        pop.style.maxHeight = `${Math.max(120, below)}px`;
        pop.style.overflowY = "auto";
      }
    } else if (h <= above) {
      top = r.top - gap - h;
    } else {
      pop.style.maxHeight = `${Math.max(120, above)}px`;
      pop.style.overflowY = "auto";
      top = r.top - gap - pop.offsetHeight;
    }
    pop.style.top = `${window.scrollY + top}px`;
    pop.style.left = `${Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - pop.offsetWidth - 8))}px`;
  });
  useEffect12(() => {
    if (!open) return void 0;
    const onClick = (e) => {
      if (!popRef.current?.contains(e.target)) togglePill(null);
    };
    const onKey = (e) => {
      if (e.key === "Escape") togglePill(null);
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, togglePill]);
  const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k));
  const act = {
    // the answer carries the item's new rating, which the cache takes in place: the pill and the popup follow
    correct(id, factor, value, setStatus) {
      setStatus(" Saving…");
      const before = items[id] ? items[id].page : null;
      return setFactor({ variables: { target: id, factor, value } }).then((r) => {
        const rating = r && r.data && r.data.setFactor && r.data.setFactor.rating;
        if (rating && rating.page !== before) {
          setStatus(" Saved. Regrouping the page…");
          if (window.reviewPage && window.reviewPage.savePlace) window.reviewPage.savePlace();
          setTimeout(() => window.location.reload(), 400);
        }
      }, (err) => setStatus(` Not saved: ${errorText(err)}`));
    },
    find(id, hint, setStatus) {
      if (setStatus) setStatus(" Asking…");
      const what = `${id}|${hint || ""}`;
      return findDecision({ variables: { target: id, hint: hint || "", key: sendKeys.keyFor(what) } }).then(() => {
        sendKeys.done(what);
        if (setStatus) setStatus("");
      }, (err) => {
        if (setStatus) setStatus(` Not asked: ${errorText(err)}`);
      });
    },
    startFinding(id, setStatus) {
      setFinding((f) => ({ ...f, [id]: true }));
      if (!findQuestion(items, questions, id)) act.find(id, "", setStatus);
    },
    say(id, text, setStatus) {
      setStatus(" Saving…");
      sayDecision({ variables: { target: id, text } }).then(() => {
        setFinding((f) => without(f, id));
        setStatus("");
      }, (err) => setStatus(` Not saved: ${errorText(err)}`));
    },
    useQuote(id, q, action, setStatus) {
      setStatus(action === "use" ? " Saving…" : "");
      actOnProposal({ variables: { question: q.id, action, fp: q.proposalView.fp } }).then(() => {
        if (action === "use") setFinding((f) => without(f, id));
        setStatus("");
      }, (err) => setStatus(` Not saved: ${errorText(err)}`));
    },
    neverMind(id, q) {
      setFinding((f) => without(f, id));
      if (q) setPutAside((o) => ({ ...o, [q.id]: true }));
    }
  };
  if (!open || gone) return null;
  return /* @__PURE__ */ jsx22("div", { className: "rv-att-pop", role: "dialog", "aria-label": "Why this level", ref: popRef, children: /* @__PURE__ */ jsx22(PopBody, { id: open.id, mark: open.mark, att, items, questions, finding, putAside, act }, open.key) });
}

// src/ui/ProgressWidget.jsx
import { useEffect as useEffect14, useEffectEvent as useEffectEvent4, useLayoutEffect as useLayoutEffect5, useRef as useRef9, useState as useState15 } from "react";
import { flushSync as flushSync4 } from "react-dom";

// src/ui/ReviewShared.jsx
import { useCallback as useCallback3, useContext as useContext13, useEffect as useEffect13, useMemo as useMemo6, useRef as useRef8, useState as useState14 } from "react";
import { jsx as jsx23 } from "react/jsx-runtime";
var useReviewShared = () => ({ ...useContext13(ReviewContext), ...useContext13(ActionsContext) });

// src/ui/ProgressWidget.jsx
import { Fragment as Fragment14, jsx as jsx24, jsxs as jsxs14 } from "react/jsx-runtime";
var KIND = { choice: "Choice", inferred: "Inferred", provisional: "Provisional", unresolved: "Unresolved", "left-out": "Left out" };
var STATE = { new: "New reply", waiting: "Waiting", answered: "Answered" };
var tid = (e) => e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`;
var plural2 = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
function shortOn(on) {
  if (on === "solution-spec") return "the whole plan";
  return String(on || "").replace(/(?:solution-spec\.(?:components|connections|constraints|no-gos)\.|requirements\.|solution-spec\.)/g, "");
}
function answeringText(q, words) {
  if (q.answering === "watcher") return `the ${words.agent} is answering`;
  if (q.answering === "waking") return `waking the ${words.agent}`;
  if (q.wakeFailed) return "couldn't be answered automatically; queued for the next session";
  return "";
}
function labelsOf(state) {
  const labels = {};
  for (const n of state.notes || []) labels[`note:${n.note}`] = `${KIND[n.kind] || n.kind}: ${n.name || n.note}`;
  for (const it of state.items || []) labels[`on:${it.on}`] = shortOn(it.on);
  for (const f of state.findings || []) labels[`finding:${f.finding}`] = `finding: ${f.name || f.finding}`;
  for (const w of state.walkthrough || []) labels[`at:${w.at}`] = w.block ? w.name : w.at === "summary" ? "the summary" : `section: ${w.name}`;
  return labels;
}
function viewOf2(index, selection, words) {
  const state = index.review;
  const labels = labelsOf(state);
  const { rows, left, first, total } = selection;
  const { isNew } = index;
  const gone = {};
  for (const s of (state.stale || {}).questions || []) gone[s.id] = true;
  const qs = (state.questions || []).filter((q) => q && typeof q === "object" && q.id).map((q, i) => {
    const st2 = isNew(q) ? "new" : q.status !== "answered" ? "waiting" : "answered";
    return { q, i, st: st2, group: st2 === "new" ? 0 : st2 === "waiting" ? 1 : 2 };
  });
  qs.sort((a, b) => a.group - b.group || a.i - b.i);
  const nNew = qs.filter((x) => x.st === "new").length;
  const nOut = index.newOutcomes();
  const nFresh = nNew + nOut;
  const nWait = qs.filter((x) => x.st === "waiting").length;
  for (const x of qs) {
    x.target = x.q.target || tid(x.q);
    x.on = labels[x.target] || (gone[x.q.id] ? `something no longer in the ${words.work}` : shortOn(x.target.replace(/^\w+:/, "")));
    const text = String(x.q.text || "").replace(/\s+/g, " ").trim();
    x.text = text.length > 140 ? `${text.slice(0, 137)}…` : text;
  }
  const st = state.stale || {};
  const stale = (st.answers || []).length + (st.questions || []).length;
  const problems = state.problems || [];
  const pillText = leftText(selection);
  return {
    rows,
    pillText,
    fill: `${total ? Math.round((total - left) / total * 100) : 100}%`,
    title: left ? `${left} still to decide${first ? `, ${first} to review` : ""}` : "Nothing left to decide",
    qs,
    nNew,
    nFresh,
    qTitle: qs.length ? [nWait ? `${nWait} waiting` : "", nNew ? plural2(nNew, "new reply", "new replies") : "", `${qs.length - nWait - nNew} answered`].filter(Boolean).join(" · ") : "Questions",
    stale: stale ? { n: stale, answers: st.answers || [], questions: st.questions || [] } : null,
    problems,
    // the pill's flag is for problems only: entries left behind by a plan revision are normal, and the fold lists them
    notices: problems.length,
    canClear: Boolean(nFresh),
    pillLabel: pillText + (nNew ? `, ${plural2(nNew, "new reply", "new replies")}` : "") + (nOut ? `, ${plural2(nOut, "new outcome")}` : "") + (nWait ? `, ${plural2(nWait, "question")} waiting` : "") + (problems.length ? `, ${plural2(problems.length, "notice")}` : "")
  };
}
function LeftRow({ row, onPick }) {
  const button = (id, children) => /* @__PURE__ */ jsx24("li", { children: /* @__PURE__ */ jsx24("button", { type: "button", className: "pw-item", "data-id": id, onClick: () => onPick(row), children }) });
  if (row.kind === "list") {
    return button(`approve:${row.list.at}`, /* @__PURE__ */ jsxs14(Fragment14, { children: [
      /* @__PURE__ */ jsx24("span", { className: "pw-meta", children: /* @__PURE__ */ jsx24("span", { className: "pw-kind", children: "Findings" }) }),
      /* @__PURE__ */ jsx24("span", { className: "pw-name", children: `Dismiss what isn’t a problem, then approve the list (${plural2(row.findings, "finding")})` })
    ] }));
  }
  if (row.kind === "finding") {
    return button(row.id, /* @__PURE__ */ jsxs14(Fragment14, { children: [
      /* @__PURE__ */ jsx24("span", { className: "pw-meta", children: /* @__PURE__ */ jsx24("span", { className: "pw-kind", children: "Finding" }) }),
      /* @__PURE__ */ jsx24("span", { className: "pw-name", children: /* @__PURE__ */ jsx24(Refs, { text: row.finding.name || row.finding.finding, control: true }) })
    ] }));
  }
  if (row.kind === "cases") {
    const key = row.item.dom.replace(/^requirement-/, "");
    return button(`cases:${key}`, /* @__PURE__ */ jsxs14(Fragment14, { children: [
      /* @__PURE__ */ jsx24("span", { className: "pw-meta", children: /* @__PURE__ */ jsx24("span", { className: "pw-high", children: "Look" }) }),
      /* @__PURE__ */ jsx24("span", { className: "pw-name", children: `Read the ${plural2(row.item.casesCount, "test case")} of ${key}${row.again ? " again: changed since checked" : ""}` })
    ] }));
  }
  const n = row.note;
  return button(n.note, /* @__PURE__ */ jsxs14(Fragment14, { children: [
    /* @__PURE__ */ jsxs14("span", { className: "pw-meta", children: [
      /* @__PURE__ */ jsx24("span", { className: "pw-kind", children: KIND[n.kind] || n.kind }),
      row.level === "high" ? /* @__PURE__ */ jsx24("span", { className: "pw-high", children: "Look" }) : null,
      n.on ? /* @__PURE__ */ jsx24("span", { className: "pw-on", children: `on ${shortOn(n.on)}` }) : null
    ] }),
    /* @__PURE__ */ jsx24("span", { className: "pw-name", children: /* @__PURE__ */ jsx24(Refs, { text: n.name || n.note, control: true }) })
  ] }));
}
function ProgressWidget() {
  const shared = useReviewShared();
  const { index } = shared;
  const words = index ? index.words : null;
  const conn = useLive().connection;
  const state = index ? index.review : null;
  const [open, setOpen] = useState15(false);
  const [tab, setTab] = useState15("notes");
  const [menu, setMenu] = useState15(false);
  const [away, setAway] = useState15(false);
  const [openOnly, setOpenOnly] = useState15(() => document.documentElement.classList.contains("rv-open-only"));
  const [focused, setFocused] = useState15(null);
  const root = useRef9(null);
  const pill = useRef9(null);
  const closeBtn = useRef9(null);
  const more = useRef9(null);
  const allRead = useRef9(null);
  const tabNotes = useRef9(null);
  const tabQs = useRef9(null);
  const list = useRef9(null);
  const qList = useRef9(null);
  const view = state ? viewOf2(index, shared.selection, words) : null;
  function showMenu(on, refocus) {
    flushSync4(() => setMenu(on));
    if (on) allRead.current.focus({ preventScroll: true });
    else if (refocus) more.current.focus({ preventScroll: true });
  }
  function selectTab(which, focus) {
    flushSync4(() => setTab(which));
    if (focus) (which === "qs" ? tabQs : tabNotes).current.focus({ preventScroll: true });
  }
  function openPanel() {
    flushSync4(() => {
      if (view && view.nNew) setTab("qs");
      setOpen(true);
    });
    const q2 = tabQs.current.getAttribute("aria-selected") === "true";
    const pane = root.current.querySelector(q2 ? "#pw-pane-qs" : "#pw-pane-notes");
    const first = pane.querySelector(".pw-item") || (q2 ? tabQs : tabNotes).current;
    first.focus({ preventScroll: true });
  }
  function closePanel(refocus) {
    if (root.current.querySelector(".pw-panel").hidden) return;
    flushSync4(() => {
      setMenu(false);
      setOpen(false);
    });
    if (refocus) pill.current.focus({ preventScroll: true });
  }
  useEffect14(() => {
    const html2 = document.documentElement;
    html2.classList.add("pw-on");
    const watch = new MutationObserver(() => setOpenOnly(html2.classList.contains("rv-open-only")));
    watch.observe(html2, { attributes: true, attributeFilter: ["class"] });
    return () => {
      html2.classList.remove("pw-on");
      watch.disconnect();
    };
  }, []);
  if (view && !view.canClear && menu) setMenu(false);
  useLayoutEffect5(() => {
    if (!focused) return;
    const ul = (focused === "qs" ? qList : list).current;
    const a = document.activeElement;
    if (!ul || a && a !== document.body && a.isConnected) return;
    setFocused(null);
    (ul.querySelector(".pw-item") || closeBtn.current).focus({ preventScroll: true });
  });
  const dialogOpen = () => Boolean(document.querySelector("dialog[open]"));
  const onKey = useEffectEvent4((e) => {
    if (e.key === "Escape" && open && !dialogOpen()) {
      e.preventDefault();
      closePanel(true);
    }
  });
  const onDown = useEffectEvent4((e) => {
    if (open && root.current && !root.current.contains(e.target) && !dialogOpen()) closePanel(false);
  });
  const onAway = useEffectEvent4((isAway) => {
    setAway(isAway);
    if (isAway && open) closePanel(false);
  });
  useEffect14(() => {
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    function typing() {
      const a = document.activeElement;
      if (!a || a.closest && a.closest(".ia-panel, .pw")) return false;
      if (a.tagName === "TEXTAREA" || a.isContentEditable) return true;
      return a.tagName === "INPUT" && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(a.type);
    }
    let tallest = { width: 0, height: 0 };
    function keyboardUp() {
      const vv = window.visualViewport;
      if (!vv) return false;
      const w = window.innerWidth;
      const h = vv.height * vv.scale;
      if (w !== tallest.width) tallest = { width: w, height: 0 };
      if (h > tallest.height) tallest.height = h;
      return tallest.height - h > 120;
    }
    function placeAway() {
      const up = keyboardUp();
      onAway(up && typing());
    }
    let soon = 0;
    const onOut = () => {
      clearTimeout(soon);
      soon = setTimeout(placeAway, 0);
    };
    document.addEventListener("focusin", placeAway);
    document.addEventListener("focusout", onOut);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", placeAway);
    placeAway();
    return () => {
      clearTimeout(soon);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("focusin", placeAway);
      document.removeEventListener("focusout", onOut);
      if (window.visualViewport) window.visualViewport.removeEventListener("resize", placeAway);
    };
  }, []);
  function show(node, block, fold) {
    if (!node.hasAttribute("tabindex")) node.setAttribute("tabindex", "-1");
    window.reviewPage.jumpTo(node, block, fold);
    node.focus({ preventScroll: true });
    node.classList.remove("pw-flash");
    void node.offsetWidth;
    node.classList.add("pw-flash");
  }
  const filteredOut = (target) => openOnly && !target.startsWith("at:") && shared.selection.get(target).done;
  function cardFor(key) {
    const all = document.querySelectorAll(`[data-accepts][data-target="${CSS.escape(`note:${key}`)}"]`);
    for (const a of all) {
      if (a.closest("template, [data-preview], [data-copy], [hidden]")) continue;
      return a;
    }
    return null;
  }
  function placeOf(target) {
    const s = state;
    const i = target.indexOf(":");
    const kind = target.slice(0, i);
    const v2 = target.slice(i + 1);
    if (kind === "note") return cardFor(v2);
    const hit = kind === "on" ? (s.items || []).find((x) => x.on === v2) : (s.walkthrough || []).find((w) => w.at === v2);
    if (!hit) return null;
    return hit.dom ? document.getElementById(hit.dom) : hit.sel ? document.querySelector(hit.sel) : null;
  }
  const pick = (row) => {
    const { dom } = row.list || row.item || row.finding || {};
    const node = row.kind === "note" ? cardFor(row.note.note) : dom ? document.getElementById(dom) : null;
    closePanel(false);
    if (!node) pill.current.focus({ preventScroll: true });
    else if (row.kind === "cases" || row.kind === "list") show(node, "start", node.querySelector(":scope > [data-cases-fold]"));
    else show(node);
  };
  const pickQuestion = (target) => {
    closePanel(false);
    if (shared.openThread(target, null, pill.current)) return;
    const node = placeOf(target);
    if (node && !filteredOut(target)) show(node);
    else pill.current.focus({ preventScroll: true });
  };
  const onPanelKey = (e) => {
    const ul = e.target.closest && e.target.closest(".pw-list");
    if (!ul) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step && e.key !== "Home" && e.key !== "End") return;
    const items = [...ul.querySelectorAll(".pw-item")];
    const i = items.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : Math.max(0, Math.min(items.length - 1, i + step));
    items[next].focus();
  };
  const onTabsKey = (e) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].indexOf(e.key) < 0) return;
    e.preventDefault();
    const toQs = e.key === "End" || e.key !== "Home" && document.activeElement === tabNotes.current;
    selectTab(toQs ? "qs" : "notes", true);
  };
  const track = (which) => ({
    onFocus: (e) => {
      if (e.target.classList.contains("pw-item")) setFocused(which);
    },
    onBlur: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null);
    }
  });
  const off = conn.status !== "connected";
  const q = tab === "qs";
  const v = view || { rows: [], qs: [], stale: null, problems: [], notices: 0, nNew: 0, nFresh: 0, canClear: false, pillText: "", pillLabel: "", fill: "0%", title: "", qTitle: "" };
  const cls = ["pw", open ? "pw-is-open" : "", off ? "pw-offline-on" : "", away ? "pw-away" : ""].filter(Boolean).join(" ");
  return /* @__PURE__ */ jsxs14("div", { className: cls, hidden: !view, ref: root, children: [
    /* @__PURE__ */ jsxs14(
      "div",
      {
        className: "pw-panel",
        id: "pw-panel",
        role: "dialog",
        "aria-label": "Review progress",
        hidden: !open,
        onKeyDown: onPanelKey,
        onPointerDownCapture: (e) => {
          if (menu && !e.target.closest(".pw-menu, .pw-more")) showMenu(false);
        },
        children: [
          /* @__PURE__ */ jsxs14("div", { className: "pw-head", children: [
            /* @__PURE__ */ jsxs14("div", { className: "pw-tabs", role: "tablist", "aria-label": "Lists", onKeyDown: onTabsKey, children: [
              /* @__PURE__ */ jsx24("button", { type: "button", className: "pw-tab", role: "tab", id: "pw-tab-notes", "aria-controls": "pw-pane-notes", "aria-selected": q ? "false" : "true", tabIndex: q ? -1 : 0, ref: tabNotes, onClick: () => selectTab("notes", true), children: `To decide (${v.rows.length})` }),
              /* @__PURE__ */ jsxs14("button", { type: "button", className: "pw-tab", role: "tab", id: "pw-tab-qs", "aria-controls": "pw-pane-qs", "aria-selected": q ? "true" : "false", tabIndex: q ? 0 : -1, ref: tabQs, onClick: () => selectTab("qs", true), children: [
                `Questions (${v.qs.length})`,
                v.nNew ? /* @__PURE__ */ jsx24("span", { className: "pw-dot", "aria-label": plural2(v.nNew, "new reply", "new replies") }) : null
              ] })
            ] }),
            /* @__PURE__ */ jsx24("button", { type: "button", className: "pw-more", "aria-haspopup": "menu", "aria-expanded": menu ? "true" : "false", "aria-label": "More", hidden: !v.canClear, ref: more, onClick: () => showMenu(!menu), children: "⋯" }),
            /* @__PURE__ */ jsx24("button", { type: "button", className: "pw-close", "aria-label": "Close", ref: closeBtn, onClick: () => closePanel(true), children: "×" }),
            /* @__PURE__ */ jsx24("div", { className: "pw-menu", role: "menu", "aria-label": "More", hidden: !menu, onKeyDown: (e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                showMenu(false, true);
              }
            }, children: /* @__PURE__ */ jsx24(
              "button",
              {
                type: "button",
                className: "pw-menuitem pw-allread",
                role: "menuitem",
                ref: allRead,
                onClick: () => {
                  shared.markAllRead(allMarks(index));
                  showMenu(false, true);
                },
                children: `Mark all as read (${v.nFresh})`
              }
            ) })
          ] }),
          /* @__PURE__ */ jsxs14("div", { className: "pw-pane", role: "tabpanel", id: "pw-pane-notes", "aria-labelledby": "pw-tab-notes", hidden: q, children: [
            /* @__PURE__ */ jsx24("p", { className: "pw-title", id: "pw-title", children: v.title }),
            /* @__PURE__ */ jsx24("ul", { className: "pw-list", "aria-labelledby": "pw-title", hidden: !v.rows.length, ref: list, ...track("notes"), children: v.rows.map((r) => /* @__PURE__ */ jsx24(LeftRow, { row: r, onPick: pick }, r.id)) }),
            /* @__PURE__ */ jsx24("p", { className: "pw-empty", hidden: !!v.rows.length, children: "Every note has a verdict or an answer, and the cases of every requirement rated Look are checked." })
          ] }),
          /* @__PURE__ */ jsxs14("div", { className: "pw-pane", role: "tabpanel", id: "pw-pane-qs", "aria-labelledby": "pw-tab-qs", hidden: !q, children: [
            /* @__PURE__ */ jsx24("p", { className: "pw-title", id: "pw-qtitle", children: v.qTitle }),
            /* @__PURE__ */ jsx24("ul", { className: "pw-list", "aria-labelledby": "pw-qtitle", hidden: !v.qs.length, ref: qList, ...track("qs"), children: v.qs.map((x) => /* @__PURE__ */ jsx24("li", { children: /* @__PURE__ */ jsxs14("button", { type: "button", className: `pw-item pw-q pw-q-${x.st}`, "data-id": x.q.id, "data-target": x.target, onClick: () => pickQuestion(x.target), children: [
              /* @__PURE__ */ jsxs14("span", { className: "pw-meta", children: [
                /* @__PURE__ */ jsx24("span", { className: `pw-qstate pw-st-${x.st}`, children: STATE[x.st] }),
                /* @__PURE__ */ jsx24("span", { className: "pw-on", children: `on ${x.on}` }),
                x.st === "waiting" && answeringText(x.q, words) ? /* @__PURE__ */ jsx24("span", { className: "pw-answering", children: answeringText(x.q, words) }) : null
              ] }),
              /* @__PURE__ */ jsx24("span", { className: "pw-name", children: /* @__PURE__ */ jsx24(Refs, { text: x.text, control: true }) })
            ] }) }, x.q.id)) }),
            /* @__PURE__ */ jsx24("p", { className: "pw-empty", hidden: !!v.qs.length, children: "No questions asked yet. Use Ask on any item." })
          ] }),
          /* @__PURE__ */ jsxs14("div", { className: "pw-foot", children: [
            /* @__PURE__ */ jsx24("button", { type: "button", className: "pw-filter", "aria-pressed": openOnly ? "true" : "false", onClick: () => document.documentElement.classList.toggle("rv-open-only"), children: "Hide finished items" }),
            /* @__PURE__ */ jsxs14("div", { className: "pw-extra", children: [
              v.stale ? /* @__PURE__ */ jsxs14("details", { className: "pw-stale", children: [
                /* @__PURE__ */ jsx24("summary", { children: `${v.stale.n} saved ${v.stale.n === 1 ? "entry points" : "entries point"} at things no longer in the ${words.work}` }),
                /* @__PURE__ */ jsxs14("ul", { children: [
                  v.stale.answers.map((s, i) => /* @__PURE__ */ jsx24("li", { children: /* @__PURE__ */ jsx24(Refs, { text: `Answer: ${s.reason}` }) }, `a${i}`)),
                  v.stale.questions.map((s, i) => /* @__PURE__ */ jsx24("li", { children: /* @__PURE__ */ jsx24(Refs, { text: `Question ${s.id}: ${s.reason}` }) }, `q${i}`))
                ] })
              ] }) : null,
              v.problems.map((p, i) => /* @__PURE__ */ jsx24("p", { className: "pw-problem", children: /* @__PURE__ */ jsx24(Refs, { text: p }) }, i))
            ] })
          ] })
        ]
      }
    ),
    /* @__PURE__ */ jsxs14("button", { type: "button", className: "pw-pill", "aria-expanded": open ? "true" : "false", "aria-controls": "pw-panel", "aria-label": v.pillLabel || void 0, ref: pill, onClick: () => {
      if (open) closePanel(true);
      else openPanel();
    }, children: [
      /* @__PURE__ */ jsxs14("span", { className: "pw-pill-row", children: [
        /* @__PURE__ */ jsx24("span", { className: "pw-pill-text", children: v.pillText }),
        /* @__PURE__ */ jsx24("span", { className: "pw-new", hidden: !v.nFresh, children: v.nFresh ? `${v.nFresh} new` : "" }),
        /* @__PURE__ */ jsx24("span", { className: "pw-flag", hidden: !v.notices, children: v.notices ? "!" : "" }),
        /* @__PURE__ */ jsx24("span", { className: "pw-offline", hidden: !off, children: conn.status === "expired" ? "Link expired" : "Offline" })
      ] }),
      /* @__PURE__ */ jsx24("span", { className: "pw-bar", "aria-hidden": "true", children: /* @__PURE__ */ jsx24("span", { className: "pw-fill", style: { width: v.fill } }) })
    ] })
  ] });
}
export {
  App,
  Attention,
  CSS2 as CSS,
  Contents,
  PageShared,
  ProgressWidget,
  ReviewBars,
  ThreadView,
  TopBars2 as TopBars,
  UpdateNotice2 as UpdateNotice,
  menuEffect
};

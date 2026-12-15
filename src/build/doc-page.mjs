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

// src/ui/words.mjs
var wordsOf = (cfg) => {
  const w = cfg && cfg.words || {};
  return { agent: w.agent || "planner", work: w.work || "plan" };
};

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
function scrollAnchor(doc = document) {
  let best = null;
  for (const el of doc.querySelectorAll("main [id], .top [id]")) {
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
  const doc = useDocument();
  const { summaryTarget: at } = doc;
  const hydrated = useHydrated();
  return /* @__PURE__ */ jsxs10("header", { className: "top", id: "top", children: [
    doc.kicker && /* @__PURE__ */ jsxs10("p", { className: "kicker", children: [
      doc.kindIcon && /* @__PURE__ */ jsx16(Icon, { name: doc.kindIcon, size: 15 }),
      /* @__PURE__ */ jsx16(Refs, { text: doc.kicker })
    ] }),
    /* @__PURE__ */ jsxs10("div", { className: "doc-title-row", children: [
      /* @__PURE__ */ jsx16("h1", { children: doc.titleCode ? /* @__PURE__ */ jsx16("code", { children: doc.title }) : /* @__PURE__ */ jsx16(Refs, { text: doc.title }) }),
      hydrated && /* @__PURE__ */ jsx16(ReturnOffer, { name: doc.titleCode ? doc.title.trim() : doc.pageTitle ?? doc.title }),
      doc.status && /* @__PURE__ */ jsxs10("span", { className: `doc-status${doc.status.draft ? " doc-status-draft" : ""}`, children: [
        /* @__PURE__ */ jsx16(Icon, { name: doc.status.draft ? "draft" : "approved" }),
        doc.status.text
      ] }),
      /* @__PURE__ */ jsx16(LeftToDecide, {}),
      /* @__PURE__ */ jsx16("span", { className: "doc-tools", "data-head-tools": "", children: tools })
    ] }),
    (doc.lines ?? []).map((l, i) => /* @__PURE__ */ jsxs10("p", { className: "doc-line", children: [
      l.label != null && /* @__PURE__ */ jsx16("strong", { children: l.label }),
      l.label != null && l.text ? " " : null,
      l.text != null && /* @__PURE__ */ jsx16(InlineProse, { text: l.text })
    ] }, i)),
    doc.summary && /* @__PURE__ */ jsxs10("div", { className: "summary", ...address(at, COMMENT), "data-target-head": at != null ? "" : void 0, children: [
      /* @__PURE__ */ jsx16(PartHead, { at, how: "head" }),
      /* @__PURE__ */ jsx16("div", { className: "summary-text", children: /* @__PURE__ */ jsx16(Prose, { text: doc.summary }) }),
      at != null && /* @__PURE__ */ jsx16("span", { className: "summary-tags", "data-chg-slot": "" })
    ] }),
    doc.summaryLive && /* @__PURE__ */ jsx16(SummaryLive, {}),
    /* @__PURE__ */ jsx16(Blocks2, { blocks: doc.topBlocks }),
    /* @__PURE__ */ jsxs10("p", { className: "counts", "data-progress-after": "", children: [
      doc.counts ?? null,
      doc.countsLink && /* @__PURE__ */ jsxs10(Fragment10, { children: [
        doc.counts ? " · " : null,
        /* @__PURE__ */ jsx16("a", { href: `#${doc.countsLink.dom}`, children: doc.countsLink.text })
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
export {
  App
};

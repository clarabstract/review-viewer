// Built by scripts/build.mjs (npm run build). Do not edit.

// src/doc/App.jsx
import { useCallback as useCallback5, useContext as useContext17, useMemo as useMemo5, useState as useState8 } from "react";
import useLocalStorageState2 from "use-local-storage-state";

// src/ui/Menu.jsx
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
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
function Menu({ inMenu = false, where = "", view = null, first = null, changes = null, children = null }) {
  const btn = useRef(null);
  const dlg = useRef(null);
  const body = useRef(null);
  const closeBtn = useRef(null);
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const size = () => {
    const vv = window.visualViewport;
    const keyboard = vv && vv.scale <= 1.01 && window.innerHeight - vv.height > 120;
    if (keyboard) dlg.current.style.setProperty("--menu-h", `${Math.round(vv.height)}px`);
    else dlg.current.style.removeProperty("--menu-h");
  };
  const openMenu = () => {
    if (!inMenu || dlg.current.open) return;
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
      /* @__PURE__ */ jsx("button", { type: "button", className: "menu-btn", "aria-label": "Menu", "aria-haspopup": "dialog", "aria-expanded": open, ref: btn, onClick: openMenu, children: /* @__PURE__ */ jsx(BarIcon, {}) }),
      /* @__PURE__ */ jsx("span", { className: "menu-where", "aria-hidden": "true", children: where })
    ] }),
    inMenu && /* @__PURE__ */ jsxs("dialog", { className: "menu-dialog", "aria-label": "Contents", ref: dlg, onClick, onClose: closed, children: [
      /* @__PURE__ */ jsxs("div", { className: "menu-head", children: [
        /* @__PURE__ */ jsx("span", { className: "menu-title", children: "Contents" }),
        /* @__PURE__ */ jsx("button", { type: "button", className: "menu-close", "aria-label": "Close menu", ref: closeBtn, onClick: close, children: "×" }),
        /* @__PURE__ */ jsx("p", { className: "menu-effect", "aria-live": "polite", children: used ? menuEffect({ view, first, changes }) : "" })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "menu-body", ref: body, children })
    ] })
  ] });
}

// src/doc/Contents.jsx
import { Fragment as Fragment2, useContext as useContext3, useEffect as useEffect2, useRef as useRef2, useState as useState2 } from "react";

// src/doc/hidden.mjs
import { useCallback, useContext as useContext2 } from "react";

// src/doc/context.mjs
import { createContext, useContext } from "react";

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

// src/doc/context.mjs
var DocumentContext = createContext(null);
var useDocument = () => useContext(DocumentContext).document;
var usePlaces = () => useContext(DocumentContext).places;
var documentValue = (document2) => ({ document: document2, places: placesOf(document2), holders: holdersOf(document2), nav: navOf(document2) });
var ReviewContext = createContext(null);
var ActionsContext = createContext(null);
var OffContext = createContext("");
var OpenPillContext = createContext(null);
var ViewContext = createContext(null);
var PreviewedContext = createContext(null);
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
var FiltersContext = createContext({ openOnly: false, setOpenOnly: nothing, chooseView: nothing });
var TargetContext = createContext(null);
var LandedContext = createContext(null);
var DiagramContext = createContext(null);
var ComparisonContext = createContext(null);
var ChangesContext = createContext(null);
var JumpContext = createContext(nothing);
var DraftsContext = createContext(null);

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
function useHidden() {
  const { document: document2, holders } = useContext2(DocumentContext);
  const review = useContext2(ReviewContext);
  const { openOnly } = useContext2(FiltersContext);
  const target = useContext2(TargetContext);
  const landed = useContext2(LandedContext);
  const selection = review?.selection;
  return useCallback((dom) => {
    if (!openOnly || !selection) return false;
    const item = document2.items[dom];
    if (!selection.get(item.target ?? `#${dom}`).done) return false;
    return ![target, landed && domOf(landed)].some((to) => to && (to === dom || holders.get(to)?.items.includes(dom)));
  }, [openOnly, selection, document2, holders, target, landed]);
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

// src/doc/Contents.jsx
import { Fragment as Fragment3, jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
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
function ViewControl({ live, view }) {
  const { chooseView: choose } = useContext3(FiltersContext);
  const ref = useRef2(null);
  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = VIEWS.findIndex(([v]) => v === view);
    const next = VIEWS[(i + step + VIEWS.length) % VIEWS.length][0];
    choose(next);
    ref.current?.querySelector(`[data-view="${next}"]`)?.focus();
  };
  return /* @__PURE__ */ jsx2("div", { className: "view-ctl", role: "radiogroup", "aria-label": "Detail", hidden: !live, ref, onKeyDown, children: VIEWS.map(([v, label]) => /* @__PURE__ */ jsx2("button", { type: "button", role: "radio", "aria-checked": String(v === view), tabIndex: live ? v === view ? 0 : -1 : void 0, "data-view": v, onClick: () => choose(v), children: label }, v)) });
}
var Title = ({ item }) => item.code ? /* @__PURE__ */ jsx2("code", { children: item.title }) : item.title;
function Section({ s, current, item, open, onToggle }) {
  const isHidden = useHidden();
  const items = s.items.filter((it) => !isHidden(it.dom));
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
      /* @__PURE__ */ jsx2("span", { className: "doc-count", children: String(s.count) })
    ] })
  ] });
  if (!items.length) return /* @__PURE__ */ jsx2("li", { children: head });
  return /* @__PURE__ */ jsx2("li", { children: /* @__PURE__ */ jsxs2("details", { suppressHydrationWarning: true, className: "toc-sec", open, onToggle: (e) => onToggle(s.dom, e.currentTarget.open), children: [
    /* @__PURE__ */ jsx2("summary", { children: head }),
    /* @__PURE__ */ jsx2("ul", { children: items.map((it) => /* @__PURE__ */ jsx2("li", { children: /* @__PURE__ */ jsx2("a", { href: `#${it.dom}`, "aria-current": it.dom === item ? "true" : void 0, children: /* @__PURE__ */ jsx2(Title, { item: it }) }) }, it.dom)) })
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
function useContents(nav) {
  const live = useHydrated();
  const [where, setWhere] = useState2({ section: null, item: null });
  const [opened, setOpened] = useState2({});
  const [listOpen, setListOpen] = useState2(true);
  useEffect2(() => {
    if (!live || !nav) return void 0;
    let queued = false;
    let reading = null;
    const mark = () => {
      queued = false;
      const now = whereNow(nav.sections);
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
  }, [live, nav]);
  const onToggle = (dom, isOpen) => setOpened((o) => Boolean(o[dom]) === isOpen ? o : { ...o, [dom]: isOpen });
  return { where, opened, onToggle, listOpen, setListOpen };
}
function Contents({ nav, contents, indexHref = null }) {
  const { where, opened, onToggle, listOpen, setListOpen } = contents;
  const detail = useContext3(ViewContext);
  const changes = useContext3(ChangesContext);
  const live = detail !== null;
  const view = detail ?? "default";
  const listRef = useRef2(null);
  useEffect2(() => {
    const a = listRef.current?.querySelector(".toc-sec ul a[aria-current]");
    const side = a?.closest(".toc-nav");
    if (!a || !side || side.scrollHeight <= side.clientHeight || getComputedStyle(side).position !== "sticky") return;
    const r = a.getBoundingClientRect();
    const b = side.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) side.scrollTop += r.top - b.top - side.clientHeight / 3;
  }, [where.item]);
  return /* @__PURE__ */ jsxs2(Fragment3, { children: [
    indexHref && /* @__PURE__ */ jsx2("p", { className: "toc-index", children: /* @__PURE__ */ jsx2("a", { href: indexHref, children: "← All reviews" }) }),
    nav.view === "ctl" ? /* @__PURE__ */ jsxs2(Fragment3, { children: [
      /* @__PURE__ */ jsx2(ViewControl, { live, view }),
      /* @__PURE__ */ jsx2("p", { className: "view-hint", hidden: !live, children: HIDES[view] })
    ] }) : /* @__PURE__ */ jsx2("p", { className: "view-none", children: "No attention ratings yet, so there is no detail filter and every item shows in full." }),
    /* @__PURE__ */ jsx2("div", { className: "chg-slot", children: changes?.control }),
    /* @__PURE__ */ jsxs2("details", { suppressHydrationWarning: true, className: "toc", open: listOpen, onToggle: (e) => {
      if (e.target === e.currentTarget) setListOpen(e.currentTarget.open);
    }, ref: listRef, children: [
      /* @__PURE__ */ jsx2("summary", { children: "Contents" }),
      runsOf(nav.sections).map((run, i) => /* @__PURE__ */ jsxs2(Fragment2, { children: [
        run.group != null && /* @__PURE__ */ jsx2("p", { className: "toc-group", children: run.group }),
        /* @__PURE__ */ jsx2("ul", { children: run.sections.map((s) => /* @__PURE__ */ jsx2(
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

// src/doc/Folds.jsx
import { useMemo as useMemo2, useState as useState3 } from "react";
import { jsx as jsx3 } from "react/jsx-runtime";
var changeAll = (folds, change) => Object.fromEntries(Object.entries(folds).map(([id, f]) => [id, change(f)]));
function Folds({ view, children }) {
  const [folds, setFolds] = useState3({});
  const [seen, setSeen] = useState3(view);
  if (seen !== view) {
    setSeen(view);
    if (seen !== null) setFolds(forView);
  }
  const actions = useMemo2(() => ({
    // the reader opened or closed one: it is no jump's any more
    setFold: (id, open) => setFolds((f) => ({ ...f, [id]: { open } })),
    // opens these, for the jump `by` when there is one; an item a jump shows whole stays so, whatever Back does
    openFolds: (ids, by) => setFolds((f) => ({ ...f, ...Object.fromEntries(ids.map((id) => [id, by && kindOf(id) !== "shown" ? { open: true, by } : { open: true }])) })),
    // Back and Forward: what the jumps `undone` opened closes, what those `redone` opened opens again
    moveFolds: (undone, redone) => setFolds((f) => changeAll(f, (x) => undone.includes(x.by) ? { ...x, open: false } : redone.includes(x.by) ? { ...x, open: true } : x)),
    // those kept from before a reload
    putFolds: (kept) => setFolds((f) => ({ ...f, ...kept }))
  }), []);
  return /* @__PURE__ */ jsx3(FoldActionsContext.Provider, { value: actions, children: /* @__PURE__ */ jsx3(FoldsContext.Provider, { value: folds, children }) });
}

// src/doc/Page.jsx
import { Fragment as Fragment11, memo, useContext as useContext16, useEffect as useEffect7, useMemo as useMemo4, useRef as useRef6, useState as useState7 } from "react";

// src/client/ReturnOffer.jsx
import { useContext as useContext4, useEffect as useEffect3, useEffectEvent as useEffectEvent2, useState as useState4 } from "react";
import useLocalStorageState from "use-local-storage-state";

// src/client/place.mjs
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
import { jsx as jsx4, jsxs as jsxs3 } from "react/jsx-runtime";
var RETURN_AFTER = 2e4;
var usable = (r) => r && typeof r.id === "string" && typeof r.at === "number" ? r : null;
function ReturnOffer({ name }) {
  const [kept, keep] = useLocalStorageState(`review-return:${name}`);
  const { holders } = useContext4(DocumentContext);
  const places = usePlaces();
  const titleOf = (id) => {
    const s = places.get(holders.get(id)?.section)?.section;
    return s ? `${s.num != null ? `${s.num}. ` : ""}${s.title}`.slice(0, 80) : "";
  };
  const [offer, setOffer] = useState4(null);
  const [gone, setGone] = useState4(null);
  const remember = useEffectEvent2(() => {
    const a = scrollAnchor();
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
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", now);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, []);
  const check = useEffectEvent2(() => {
    if (location.hash || window.scrollY > window.innerHeight / 2) return;
    const r = usable(kept);
    if (!r || !document.getElementById(r.id) || Date.now() - r.at < RETURN_AFTER || !(r.y > window.innerHeight)) return;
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
  return /* @__PURE__ */ jsxs3("p", { className: "rv-return", hidden: gone === "closed", style: gone === "away" ? { visibility: "hidden" } : void 0, children: [
    /* @__PURE__ */ jsx4("a", { className: "rv-go", href: `#${encodeURIComponent(offer.id)}`, onClick: close, children: `Back to where you were${offer.title ? `: ${offer.title}` : ""}` }),
    /* @__PURE__ */ jsx4("button", { type: "button", className: "rv-x", "aria-label": "Dismiss: back to where you were", onClick: close, children: "×" })
  ] });
}

// src/ui/Acts.jsx
import { useContext as useContext6 } from "react";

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

// src/doc/spots.mjs
import { useCallback as useCallback2, useContext as useContext5 } from "react";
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
    }
  };
}
function useSpot(names, { around, at } = {}) {
  const spots = useContext5(SpotsContext);
  const here = useContext5(AroundContext);
  const place = usePlace();
  const scope = useContext5(ScopeContext);
  const folds = around ?? here;
  const dom = at ?? domOf(scope);
  const key = place === "preview" ? "" : names.filter(Boolean).join("\n");
  return useCallback2((el) => {
    if (!el || !spots || !key) return void 0;
    const offs = key.split("\n").map((name) => spots.add(name, { el, around: folds, at: dom, own: place === "page" }));
    return () => {
      for (const off of offs) off();
    };
  }, [spots, key, folds, dom, place]);
}

// src/ui/Acts.jsx
import { jsx as jsx6, jsxs as jsxs4 } from "react/jsx-runtime";
function Acts({ view, how }) {
  const { openPanel } = useContext6(ActionsContext);
  const preview = useContext6(PreviewedContext);
  const { target, name, comments, outcome, questions, waiting, fresh } = view;
  const anchor = useSpot([`bubble:${target}`]);
  if (!view.known || preview && target.startsWith("at:")) return null;
  const total = comments + (outcome && !comments ? 1 : 0) + questions;
  const parts = [];
  if (comments) parts.push("your comment");
  if (outcome) parts.push("the outcome");
  if (questions) parts.push(`${questions} question${questions === 1 ? "" : "s"}${waiting ? ` (${waiting} waiting)` : ""}`);
  if (fresh) parts.push(`${fresh} new`);
  return /* @__PURE__ */ jsx6("span", { className: `ia-acts ia-${how}`, "data-target": target, children: /* @__PURE__ */ jsxs4(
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
import { useContext as useContext7 } from "react";

// src/select-review.mjs
var reviewedNow = (a) => Boolean(a && a.cases === "reviewed" && !a.casesChanged);
var STATE_LABEL = { open: "Open", decided: "Decided", fixed: "Fixed", moot: "Moot", skip: "Rated Skip" };
var NOTHING = Object.freeze({ state: "decided", level: null, needsCases: false, listId: null, done: true });

// src/ui/ItemState.jsx
import { Fragment as Fragment4, jsx as jsx7, jsxs as jsxs5 } from "react/jsx-runtime";
var useSelection = () => useContext7(ReviewContext)?.selection ?? null;
var useStateOf = (target) => {
  const selection = useSelection();
  return selection?.targets[target]?.state;
};
function StateIcon({ state }) {
  return /* @__PURE__ */ jsxs5(Fragment4, { children: [
    /* @__PURE__ */ jsx7(Icon, { name: state, size: 15 }),
    /* @__PURE__ */ jsx7("span", { className: "doc-sr-only", children: STATE_LABEL[state] })
  ] });
}
var CardState = ({ state }) => /* @__PURE__ */ jsx7("span", { className: "doc-state doc-card-state", "data-state": state, title: STATE_LABEL[state], children: /* @__PURE__ */ jsx7(StateIcon, { state }) });
var leftText = ({ left }) => left ? `${left} left to decide` : "All decided";
function LeftToDecide() {
  const selection = useSelection();
  return /* @__PURE__ */ jsx7("span", { className: "doc-left", "data-left-count": "", "data-done": selection && !selection.left ? "" : void 0, children: selection && /* @__PURE__ */ jsxs5(Fragment4, { children: [
    selection.left ? null : /* @__PURE__ */ jsx7(Icon, { name: "decided" }),
    leftText(selection)
  ] }) });
}
function OpenCount({ count, targets }) {
  const selection = useSelection();
  const { open, total } = selection && targets.length ? selection.count(targets) : {};
  return /* @__PURE__ */ jsx7("span", { className: "doc-list-count", "data-open-count": targets.length ? "" : void 0, children: total === void 0 ? String(count) : open ? `${open} of ${total} left` : /* @__PURE__ */ jsxs5(Fragment4, { children: [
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
  const { index, selection, ratings, fails } = review;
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
    // nothing in it is open, so Hide approved leaves it out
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
import { useContext as useContext8, useId } from "react";
import { jsx as jsx8, jsxs as jsxs6 } from "react/jsx-runtime";
var LABEL = { review: "Look", maybe: "Maybe", skip: "Skip" };
var levelText = (level) => LABEL[level] || level;
function PillButton({ target, mark, className, title, spot = null, children, ...rest }) {
  const { togglePill } = useContext8(ActionsContext);
  const key = useId();
  const open = useContext8(OpenPillContext)?.key === key;
  const ref = useSpot([spot]);
  return /* @__PURE__ */ jsx8(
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
function LevelPill({ target, level }) {
  return /* @__PURE__ */ jsxs6(PillButton, { target, spot: `pill:${target}`, className: "rv-att-pill", "data-level": level || "", title: `Attention: ${levelText(level)}. Click for why.`, children: [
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
import { useActionState, useCallback as useCallback4, useContext as useContext11, useEffect as useEffect4, useId as useId2, useState as useState5 } from "react";

// src/doc/Fold.jsx
import { useCallback as useCallback3, useContext as useContext9, useEffectEvent as useEffectEvent3, useLayoutEffect as useLayoutEffect2, useMemo as useMemo3, useRef as useRef3 } from "react";
import { jsx as jsx9 } from "react/jsx-runtime";
function useFold(kind, { drawn = false, high = false } = {}) {
  const id = foldId(useContext9(ScopeContext), kind);
  const view = useContext9(ViewContext);
  const folds = useContext9(FoldsContext);
  const { setFold } = useContext9(FoldActionsContext);
  return { id, open: folds[id]?.open ?? openInView(kind, view, { drawn, high }), set: (open) => setFold(id, open) };
}
function Details({ fold, children, ...props }) {
  const { id, open, set } = fold;
  const ref = useRef3(null);
  const outside = useContext9(AroundContext);
  const around = useMemo3(() => [...outside, { id, open }], [outside, id, open]);
  const spot = useSpot([`fold:${id}`], { around });
  const hold = useCallback3((el) => {
    ref.current = el;
    return spot(el);
  }, [spot]);
  const takeUp = useEffectEvent3(() => {
    if (ref.current.open !== open) set(ref.current.open);
  });
  useLayoutEffect2(() => takeUp(), []);
  return /* @__PURE__ */ jsx9(
    "details",
    {
      ...props,
      ref: hold,
      open,
      suppressHydrationWarning: true,
      onToggle: (e) => {
        if (e.target === e.currentTarget && e.currentTarget.open !== open) set(e.currentTarget.open);
      },
      children: /* @__PURE__ */ jsx9(AroundContext.Provider, { value: around, children })
    }
  );
}
function Fold({ kind, drawn, high, ...props }) {
  return /* @__PURE__ */ jsx9(Details, { fold: useFold(kind, { drawn, high }), ...props });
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

// src/ui/drafts.jsx
import { useContext as useContext10 } from "react";
import { jsx as jsx10, jsxs as jsxs7 } from "react/jsx-runtime";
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
  const drafts = useContext10(DraftsContext);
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
  return /* @__PURE__ */ jsxs7("div", { className: "rv-newer", role: "alert", children: [
    /* @__PURE__ */ jsx10("p", { children: box.newer ? "Something newer was saved here since you started typing:" : "What was saved here was removed since you started typing." }),
    box.newer && /* @__PURE__ */ jsx10("blockquote", { children: box.newer }),
    /* @__PURE__ */ jsxs7("p", { children: [
      /* @__PURE__ */ jsx10("button", { type: "button", className: button, onClick: box.takeSaved, children: box.newer ? "Use the saved text" : "Remove mine too" }),
      " ",
      /* @__PURE__ */ jsx10("button", { type: "button", className: button, onClick: box.keepMine, children: "Keep mine" })
    ] })
  ] });
}

// src/ui/NoteControls.jsx
import { jsx as jsx11, jsxs as jsxs8 } from "react/jsx-runtime";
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
function said({ box, saved, fresh, sending, result, landed, fail }) {
  if (box.draft != null ? box.sending : sending) return "Saving…";
  if (result?.error && fail) return box.text === result.text ? `Not saved: ${result.error}` : "";
  return landed != null && box.draft == null && (fresh || asKept(saved) === asKept(landed)) ? "Saved" : "";
}
function TextBox({ view, label, button, change, check = () => "", onSaved, savedIn = null, about, single = false, fresh = false, draft, className = "", answer = false, spot = null }) {
  const off = useContext11(OffContext);
  const { save } = useContext11(ActionsContext);
  const drafts = useContext11(DraftsContext);
  const id = `rv-${useId2()}`;
  const saved = savedIn ? savedIn(view.answer ?? {}) ?? "" : null;
  const box = useDraft(draft, saved, { fresh, about: () => `${about} ${view.name}` });
  const ref = useSpot([spot]);
  const [inUse, setInUse] = useState5(false);
  const [caughtUp, setCaughtUp] = useState5(box.text);
  useEffect4(() => {
    const t = setTimeout(() => setCaughtUp(box.text), 200);
    return () => clearTimeout(t);
  }, [box.text]);
  const [refused, setRefused] = useState5("");
  const [landed, setLanded] = useState5(null);
  const done = (text) => {
    setLanded(text);
    onSaved?.();
  };
  const [result, send, sending] = useActionState(async (_was, text) => {
    const error = await save(view.target, null, { box: { draft, text, change, savedIn, onSaved: done } });
    return { text, error };
  }, null);
  const action = useCallback4(() => send(drafts.now(draft)?.text ?? (fresh ? "" : saved ?? "")), [send, drafts, draft, fresh, saved]);
  const onSubmit = (e) => {
    const why = off || (box.newer != null ? CHOOSE_FIRST : check(box.text));
    setRefused(why);
    if (why || (box.draft != null ? box.sending : sending)) e.preventDefault();
    else onItsWay(drafts, draft, box.text);
  };
  const Box = single ? "input" : "textarea";
  return /* @__PURE__ */ jsxs8("form", { className: `rv-field${className ? ` ${className}` : ""}`, onSubmit, action, children: [
    /* @__PURE__ */ jsx11("label", { htmlFor: id, children: label }),
    /* @__PURE__ */ jsx11(
      Box,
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
    /* @__PURE__ */ jsx11(NewerSaved, { box }),
    /* @__PURE__ */ jsxs8("div", { className: "rv-row", children: [
      /* @__PURE__ */ jsx11("button", { type: "submit", className: "rv-btn", disabled: off ? true : void 0, title: off || void 0, children: button }),
      /* @__PURE__ */ jsx11("span", { className: "rv-status", "aria-live": "polite", children: refused || said({ box, saved, fresh, sending, result, landed, fail: view.fail }) }),
      /* @__PURE__ */ jsx11("span", { className: "rv-hint", children: keyHint(single, /^Send/.test(button) ? "send" : "save") })
    ] })
  ] });
}
function Wrap({ view, cls, children }) {
  const { target: id, fail } = view;
  const { retry } = useContext11(ActionsContext);
  const box = fail?.opts.box;
  const choose = useDraft(box?.draft ?? null, box?.savedIn ? box.savedIn(view.answer ?? {}) ?? "" : null).newer != null;
  return /* @__PURE__ */ jsxs8("div", { className: `rv ${cls}`, "data-rv": id, children: [
    children,
    fail ? /* @__PURE__ */ jsxs8("p", { className: "rv-fail", role: "alert", children: [
      /* @__PURE__ */ jsx11("span", { children: `Not saved: ${fail.message}. What you entered is kept. ` }),
      /* @__PURE__ */ jsx11("button", { type: "button", className: "rv-btn rv-small", disabled: choose, title: choose ? CHOOSE_FIRST : void 0, onClick: () => retry(id, fail), children: "Retry" })
    ] }) : null
  ] });
}
function Sender({ why = "", ...props }) {
  const off = useContext11(OffContext) || why;
  return /* @__PURE__ */ jsx11("button", { type: "button", className: "rv-btn", disabled: off ? true : void 0, title: off || void 0, ...props });
}
function NoteBox({ view, answerable }) {
  const { save } = useContext11(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  const [asking, setAsking] = useState5(false);
  if (answerable) {
    return /* @__PURE__ */ jsx11(Wrap, { view, cls: "rv-note", children: /* @__PURE__ */ jsx11(TextBox, { view, label: "Your answer", button: "Save answer", answer: true, about: "Your answer to", spot: `answer:${id}`, savedIn: (x) => x.answer, draft: `${id}|answer`, change: (answer) => ({ answer }) }) });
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
  const skipped = view.state === "skip";
  return /* @__PURE__ */ jsxs8(Wrap, { view, cls: "rv-note", children: [
    skipped ? /* @__PURE__ */ jsx11("p", { className: "rv-skip", "data-rv-skip": "", children: "Rated Skip: goes ahead as chosen unless you overrule it" }) : null,
    /* @__PURE__ */ jsxs8("div", { className: "rv-row", role: "group", "aria-label": "Verdict", children: [
      /* @__PURE__ */ jsx11(Sender, { "data-verdict": "accept", "aria-pressed": String(a.verdict === "accept"), onClick: () => verdict("accept"), children: "Accept" }),
      /* @__PURE__ */ jsx11(Sender, { "data-verdict": "overrule", "aria-pressed": String(a.verdict === "overrule"), onClick: () => verdict("overrule"), children: "Overrule" }),
      /* @__PURE__ */ jsx11("span", { className: "rv-state", "data-rv-state": "", "aria-live": "polite", children: a.verdict === "accept" ? "Accepted" : a.verdict === "overrule" ? "Overruled" : "Not decided" })
    ] }),
    asking ? /* @__PURE__ */ jsxs8("div", { className: "rv-overrule", "data-rv-overrule": "", children: [
      /* @__PURE__ */ jsx11(
        TextBox,
        {
          view,
          label: "To overrule, say what to do instead",
          button: "Overrule",
          fresh: true,
          about: "What to do instead of",
          savedIn: (x) => x.comment,
          draft: `${id}|overrule`,
          check: (text) => text.trim() ? "" : "Say what to do instead first: an overrule needs it.",
          change: (text) => ({ verdict: "overrule", comment: text.trim() }),
          onSaved: () => setAsking(false)
        }
      ),
      /* @__PURE__ */ jsx11("button", { type: "button", className: "rv-btn rv-small", onClick: () => setAsking(false), children: "Cancel" })
    ] }) : null
  ] });
}
function FindingBox({ view }) {
  const { save } = useContext11(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  return /* @__PURE__ */ jsx11(Wrap, { view, cls: "rv-finding", children: /* @__PURE__ */ jsxs8("div", { className: "rv-row", role: "group", "aria-label": "Finding", children: [
    /* @__PURE__ */ jsx11(Sender, { why: finishedState(view) ? "Fixed or moot: there is nothing to dismiss" : "", "data-verdict": "overrule", "aria-pressed": String(a.verdict === "overrule"), onClick: () => save(id, { verdict: a.verdict === "overrule" ? "" : "overrule" }), children: "Dismiss" }),
    /* @__PURE__ */ jsx11("span", { className: "rv-state", "data-rv-state": "", "aria-live": "polite", children: findingText(a, view) })
  ] }) });
}
function ApproveBox({ view }) {
  const { save } = useContext11(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  return /* @__PURE__ */ jsx11(Wrap, { view, cls: "rv-approve", children: /* @__PURE__ */ jsxs8("div", { className: "rv-row", role: "group", "aria-label": "The list", children: [
    /* @__PURE__ */ jsx11(Sender, { "data-verdict": "accept", "aria-pressed": String(a.verdict === "accept"), onClick: () => save(id, { verdict: a.verdict === "accept" ? "" : "accept" }), children: "Approve list" }),
    /* @__PURE__ */ jsx11("span", { className: "rv-state", "data-rv-state": "", "aria-live": "polite", children: a.verdict === "accept" ? "Approved: every finding not dismissed is agreed" : "Not approved yet" })
  ] }) });
}
function ReqBox({ view }) {
  const { save, tickCases } = useContext11(ActionsContext);
  const { target: id } = view;
  const a = view.answer || {};
  const high = view.level === "high";
  const off = useContext11(OffContext);
  const add = (text) => ({ missing: missing2 }) => ({ missing: missing2?.includes(text) ? missing2 : [...missing2 ?? [], text] });
  const remove = (i, text) => save(id, ({ missing: missing2 }) => {
    const list = (missing2 ?? []).slice();
    const at = list[i] === text ? i : list.indexOf(text);
    if (at >= 0) list.splice(at, 1);
    return { missing: list };
  });
  const missing = (a.missing || []).map((m, i) => (
    // eslint-disable-next-line react/no-array-index-key
    /* @__PURE__ */ jsxs8("li", { children: [
      /* @__PURE__ */ jsx11("span", { children: m }),
      " ",
      /* @__PURE__ */ jsx11(Sender, { className: "rv-btn rv-small", "aria-label": `Remove missing case: ${m}`, onClick: () => remove(i, m), children: "remove" })
    ] }, `${i}:${m}`)
  ));
  const changed = /* @__PURE__ */ jsx11("p", { className: "rv-changed", "data-rv-changed": "", hidden: !a.casesChanged, children: changedText(a) });
  if (!high) {
    return /* @__PURE__ */ jsxs8(Wrap, { view, cls: "rv-req rv-req-routine", children: [
      /* @__PURE__ */ jsx11("p", { className: "rv-reviewed", "data-rv-reviewed": "", hidden: !reviewedNow(a), children: "Cases checked" }),
      changed,
      /* @__PURE__ */ jsx11("ul", { className: "rv-missing", "data-rv-missing": "", "aria-label": "Missing cases", children: missing })
    ] });
  }
  return /* @__PURE__ */ jsxs8(Wrap, { view, cls: "rv-req", children: [
    /* @__PURE__ */ jsx11("div", { className: "rv-row", children: /* @__PURE__ */ jsxs8("label", { className: "rv-check", children: [
      /* @__PURE__ */ jsx11(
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
    /* @__PURE__ */ jsx11("ul", { className: "rv-missing", "data-rv-missing": "", children: missing }),
    /* @__PURE__ */ jsxs8(Fold, { kind: "missing", className: "rv-more", children: [
      /* @__PURE__ */ jsx11("summary", { children: "add a missing case" }),
      /* @__PURE__ */ jsx11(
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
import { Fragment as Fragment5, useEffect as useEffect5, useRef as useRef4, useState as useState6 } from "react";

// src/ui/Refs.jsx
import { createContext as createContext2, useContext as useContext12 } from "react";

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
    return segments(s, false, commitOf).map((p) => typeof p === "string" ? p : `<span class="git-ref" data-git-ref="${p.ref}" aria-describedby="git-ref-pop"${inLink ? "" : ' tabindex="0"'}>${p.ref}</span>`).join("");
  }).join("");
}

// src/ui/Refs.jsx
import { jsx as jsx12 } from "react/jsx-runtime";
var CommitsContext = createContext2(null);
function Marked({ text, refs, compared, control }) {
  const useCommits = useContext12(CommitsContext);
  return segments(text, compared, useCommits(refs)).map((p, i) => typeof p === "string" ? p : /* @__PURE__ */ jsx12("span", { className: "git-ref", "data-git-ref": p.ref, "aria-describedby": "git-ref-pop", tabIndex: control ? void 0 : 0, children: p.ref }, i));
}
function Refs({ text, compared = false, control = false }) {
  const served = useContext12(CommitsContext);
  const s = text == null ? "" : String(text);
  if (!served) return s;
  const refs = refsIn(s, compared).join(",");
  return refs ? /* @__PURE__ */ jsx12(Marked, { text: s, refs, compared, control }) : s;
}
function MarkedCode({ html: html2, refs, className }) {
  const useCommits = useContext12(CommitsContext);
  return /* @__PURE__ */ jsx12("code", { className, dangerouslySetInnerHTML: { __html: markRefs(html2, useCommits(refs)) } });
}
function Code({ html: html2 }) {
  const served = useContext12(CommitsContext);
  const refs = served && refsInHtml(html2).join(",");
  return refs ? /* @__PURE__ */ jsx12(MarkedCode, { html: html2, refs }) : /* @__PURE__ */ jsx12("code", { dangerouslySetInnerHTML: { __html: html2 } });
}
var Html = ({ html: html2, className, tag: Tag3 = "div" }) => /* @__PURE__ */ jsx12(Tag3, { className, dangerouslySetInnerHTML: { __html: html2 || "" } });

// src/ui/Marks.jsx
import { Fragment as Fragment6, jsx as jsx13, jsxs as jsxs9 } from "react/jsx-runtime";
var SYMBOL = { added: "+", changed: "•", removed: "−" };
var VERDICT = { major: "breaking", check: "check for callers" };
var VERDICT_TEXT = { major: "Breaks callers", check: "May break callers", minor: "Additive" };
function Words({ list }) {
  return /* @__PURE__ */ jsx13("span", { className: "chg-words", children: (list || []).map((w, i) => /* @__PURE__ */ jsxs9(Fragment5, { children: [
    i ? " " : null,
    w[0] === "+" ? /* @__PURE__ */ jsx13("ins", { className: "chg-ins", children: /* @__PURE__ */ jsx13(Refs, { text: w[1] }) }) : w[0] === "-" ? /* @__PURE__ */ jsx13("del", { className: "chg-del", children: /* @__PURE__ */ jsx13(Refs, { text: w[1] }) }) : /* @__PURE__ */ jsx13(Refs, { text: w[1] })
  ] }, i)) });
}
function Entries({ list }) {
  return /* @__PURE__ */ jsx13("ul", { className: "chg-sub", children: list.map((e, i) => /* @__PURE__ */ jsxs9("li", { children: [
    /* @__PURE__ */ jsx13(Refs, { text: e.t }),
    e.words ? /* @__PURE__ */ jsxs9(Fragment6, { children: [
      ": ",
      /* @__PURE__ */ jsx13(Words, { list: e.words })
    ] }) : null,
    e.sub && e.sub.length ? /* @__PURE__ */ jsx13(Entries, { list: e.sub }) : null
  ] }, i)) });
}
function Lines({ list, all }) {
  return /* @__PURE__ */ jsx13("ul", { className: "chg-lines", children: (list || []).filter((l) => all || l[0] !== "=").map((l, i) => /* @__PURE__ */ jsx13("li", { className: l[0] === "+" ? "op-add" : l[0] === "-" ? "op-del" : "op-same", children: `${l[0] === "=" ? "  " : l[0] === "+" ? "+ " : "− "}${Array.isArray(l[1]) ? `| ${l[1].join(" | ")} |` : l[1]}` }, i)) });
}
function CaseChanges({ cases }) {
  return cases.map((c, i) => /* @__PURE__ */ jsxs9("div", { className: "chg-case", children: [
    /* @__PURE__ */ jsxs9("p", { children: [
      /* @__PURE__ */ jsx13("span", { className: `chg-mark chg-mark-${c.change}`, children: SYMBOL[c.change] }),
      " ",
      c.label,
      c.oldLabel ? ` (was ${c.oldLabel})` : "",
      /* @__PURE__ */ jsx13("span", { className: "chg-why", children: ` ${c.change}` })
    ] }),
    c.description ? /* @__PURE__ */ jsx13(Words, { list: c.description }) : null,
    c.steps ? /* @__PURE__ */ jsx13(Lines, { list: c.steps, all: c.change === "changed" }) : null,
    (c.tables || []).map((t, j) => /* @__PURE__ */ jsxs9(Fragment5, { children: [
      /* @__PURE__ */ jsx13("p", { className: "chg-table", children: t.label }),
      /* @__PURE__ */ jsx13(Lines, { list: t.rows, all: true })
    ] }, j))
  ] }, i));
}
function ChangeBox({ row, open }) {
  return /* @__PURE__ */ jsxs9("div", { className: "chg-box", hidden: !open, children: [
    /* @__PURE__ */ jsxs9("dl", { children: [
      row.breaking ? /* @__PURE__ */ jsxs9(Fragment6, { children: [
        /* @__PURE__ */ jsx13("dt", { children: "For callers" }),
        /* @__PURE__ */ jsx13("dd", { children: /* @__PURE__ */ jsx13(Refs, { text: `${VERDICT_TEXT[row.breaking.verdict]}: ${row.breaking.why}` }) })
      ] }) : null,
      (row.fields || []).map((f, i) => /* @__PURE__ */ jsxs9(Fragment5, { children: [
        /* @__PURE__ */ jsx13("dt", { children: f.label }),
        /* @__PURE__ */ jsxs9("dd", { children: [
          f.note ? /* @__PURE__ */ jsx13(Refs, { text: f.note }) : f.words ? /* @__PURE__ */ jsx13(Words, { list: f.words }) : null,
          f.sub && f.sub.length ? /* @__PURE__ */ jsx13(Entries, { list: f.sub }) : null
        ] })
      ] }, i))
    ] }),
    row.cases && row.cases.length ? /* @__PURE__ */ jsx13(CaseChanges, { cases: row.cases }) : null
  ] });
}
function Tag({ row, open, toggle, tagRef }) {
  const verdict = row.breaking && row.breaking.verdict !== "minor" ? row.breaking : null;
  return /* @__PURE__ */ jsxs9("span", { className: "chg-host", children: [
    /* @__PURE__ */ jsx13("button", { type: "button", ref: tagRef, className: `chg-tag chg-tag-${row.change}`, "aria-expanded": open, "aria-label": `${row.change}: ${row.change === "added" ? "new since the comparison" : "what changed?"}`, title: row.change === "added" ? "New since the comparison" : "What changed?", onClick: toggle, children: `${SYMBOL[row.change]} ${row.change}` }),
    verdict ? /* @__PURE__ */ jsx13("button", { type: "button", className: `chg-tag chg-tag-${verdict.verdict}`, "aria-expanded": "false", title: verdict.why, onClick: toggle, children: VERDICT[verdict.verdict] }) : null
  ] });
}
var NO_MARK = { className: "", tag: null, box: null };
function useMark(row, as = "item") {
  const [opened, setOpened] = useState6(null);
  const tag = useRef4(null);
  const open = Boolean(row) && opened === row;
  useEffect5(() => {
    if (!open) return void 0;
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      setOpened(null);
      tag.current?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  if (!row) return NO_MARK;
  const changed = row.change === "changed";
  return {
    className: as === "block" ? ` chg-has chg-block-${row.change}` : ` chg chg-${row.change}`,
    tag: /* @__PURE__ */ jsx13(Tag, { row, open, toggle: changed ? () => setOpened(open ? null : row) : void 0, tagRef: tag }),
    box: changed ? /* @__PURE__ */ jsx13(ChangeBox, { row, open }) : null
  };
}

// src/ui/OutcomeBlock.jsx
import { useContext as useContext14, useEffect as useEffect6, useEffectEvent as useEffectEvent4, useRef as useRef5 } from "react";

// src/ui/ThreadView.jsx
import { createContext as createContext3, useContext as useContext13 } from "react";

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
import { Fragment as Fragment7, jsx as jsx14, jsxs as jsxs10 } from "react/jsx-runtime";
var cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
var pageWords = () => wordsOf(typeof window !== "undefined" ? window.REVIEW_SERVER : null);
function Label({ who, iso, now, fresh }) {
  const w = when(iso, now);
  return /* @__PURE__ */ jsxs10("p", { className: "th-k", children: [
    /* @__PURE__ */ jsx14("span", { className: "th-who", children: who }),
    w ? /* @__PURE__ */ jsx14("span", { className: "th-when", children: w }) : null,
    fresh ? /* @__PURE__ */ jsx14("span", { className: "th-new", children: "new" }) : null
  ] });
}
var Meta = ({ text }) => text ? /* @__PURE__ */ jsx14("p", { className: "th-meta", children: text }) : null;
function Outcome({ html: html2, resolved, fresh, now }) {
  return /* @__PURE__ */ jsxs10("section", { className: "th-blk th-them th-outcome", children: [
    /* @__PURE__ */ jsx14(Label, { who: "Outcome", iso: resolved, now, fresh }),
    /* @__PURE__ */ jsx14(Html, { className: "th-body", html: html2 })
  ] });
}
var FIELD = { verdict: "Verdict", answer: "Answer", comment: "Comment", quote: "Your words", date: "Said on" };
var VERDICT2 = { accept: "Accept", overrule: "Overrule" };
function Fields({ f }) {
  return /* @__PURE__ */ jsx14("dl", { className: "th-prop-fields", children: ["verdict", "answer", "comment", "quote", "date"].filter((k) => f && f[k]).map((k) => [
    /* @__PURE__ */ jsx14("dt", { children: FIELD[k] }, `${k}t`),
    /* @__PURE__ */ jsx14("dd", { className: "th-text", children: k === "verdict" ? VERDICT2[f[k]] || f[k] : f[k] }, `${k}d`)
  ]) });
}
var PropContext = createContext3(null);
function PropBtn({ action, q, p, text, primary, off }) {
  const onProp = useContext13(PropContext);
  const records = action !== "edit" && off;
  return /* @__PURE__ */ jsx14("button", { type: "button", className: `th-prop-btn${primary ? " th-prop-main" : ""}`, "data-prop": action, "data-q": q.id, "data-fp": p.fp, disabled: records ? true : void 0, title: records ? off : void 0, onClick: onProp ? () => onProp(q.id, action, p.fp) : void 0, children: text });
}
function Status({ text }) {
  return text ? /* @__PURE__ */ jsx14("span", { className: "th-prop-status", role: "alert", children: text }) : /* @__PURE__ */ jsx14("span", { className: "th-prop-status", "aria-live": "polite" });
}
function Proposal({ item, now, readOnly, off }) {
  const { q } = item;
  const p = q.proposalView;
  const status = /* @__PURE__ */ jsx14(Status, { text: item.propStatus });
  if (p.status === "dismissed") {
    return /* @__PURE__ */ jsx14("section", { className: "th-prop th-prop-off", "aria-label": "Proposed answer, dismissed", children: /* @__PURE__ */ jsxs10("p", { className: "th-prop-row", children: [
      "Proposed answer dismissed.",
      readOnly ? null : /* @__PURE__ */ jsxs10(Fragment7, { children: [
        " ",
        /* @__PURE__ */ jsx14(PropBtn, { action: "restore", q, p, text: "Show it again", off }),
        status
      ] })
    ] }) });
  }
  if (p.kind === "decision") return /* @__PURE__ */ jsx14(Decision, { item, q, p, status, now, readOnly, off });
  const hasRecorded = p.recorded && Object.keys(p.recorded).length;
  const used = p.used && when(p.used, now);
  return /* @__PURE__ */ jsxs10("section", { className: `th-prop th-prop-${p.status}`, "aria-label": "Proposed answer", children: [
    /* @__PURE__ */ jsx14(Label, { who: "Proposed answer" }),
    /* @__PURE__ */ jsxs10("p", { className: "th-prop-on", children: [
      `${p.status === "used" || p.status === "changed" ? "For " : "Would record on "}${p.targetName}`,
      p.elsewhere ? /* @__PURE__ */ jsxs10(Fragment7, { children: [
        " ",
        /* @__PURE__ */ jsx14("strong", { children: "(not what you asked about)" })
      ] }) : null,
      ":"
    ] }),
    /* @__PURE__ */ jsx14(Fields, { f: p.fields }),
    p.status === "open" && p.replace ? /* @__PURE__ */ jsxs10(Fragment7, { children: [
      /* @__PURE__ */ jsx14("p", { className: "th-prop-on", children: "Recorded there now, which this would replace:" }),
      /* @__PURE__ */ jsx14(Fields, { f: p.recorded })
    ] }) : null,
    p.status === "stale" ? /* @__PURE__ */ jsxs10(Fragment7, { children: [
      /* @__PURE__ */ jsx14("p", { className: "th-prop-warn", children: `Out of date: ${p.reason}. ${p.gone ? "It can no longer be used." : "Check it with Edit first."}` }),
      hasRecorded ? /* @__PURE__ */ jsxs10(Fragment7, { children: [
        /* @__PURE__ */ jsx14("p", { className: "th-prop-on", children: "Recorded there now:" }),
        /* @__PURE__ */ jsx14(Fields, { f: p.recorded })
      ] }) : null
    ] }) : null,
    p.status === "used" ? /* @__PURE__ */ jsx14("p", { className: "th-prop-done", children: `Recorded${used ? ` ${used}` : ""}. Nothing else was changed.` }) : null,
    p.status === "changed" ? /* @__PURE__ */ jsx14("p", { className: "th-prop-done", children: "Recorded from this proposal, then changed by you." }) : null,
    !readOnly && (p.status === "open" || p.status === "stale") ? /* @__PURE__ */ jsxs10("div", { className: "th-prop-btns", children: [
      p.status === "open" ? /* @__PURE__ */ jsx14(PropBtn, { action: "use", q, p, text: item.propRetry === "use" ? "Retry" : p.replace ? "Replace" : "Use this", primary: true, off }) : null,
      p.gone ? null : /* @__PURE__ */ jsx14(PropBtn, { action: "edit", q, p, text: "Edit first", off }),
      /* @__PURE__ */ jsx14(PropBtn, { action: "dismiss", q, p, text: item.propRetry === "dismiss" ? "Retry dismiss" : "Dismiss", off }),
      status
    ] }) : null
  ] });
}
function Decision({ item, q, p, status, now, readOnly, off }) {
  const used = p.used && when(p.used, now);
  return /* @__PURE__ */ jsxs10("section", { className: `th-prop th-prop-${p.status}`, "aria-label": "Where you decided it", children: [
    /* @__PURE__ */ jsx14(Label, { who: "Where you decided it" }),
    /* @__PURE__ */ jsx14(Fields, { f: p.fields }),
    p.status === "stale" ? /* @__PURE__ */ jsx14("p", { className: "th-prop-warn", children: `Out of date: ${p.reason}. It can no longer be used.` }) : null,
    p.status === "used" ? /* @__PURE__ */ jsx14("p", { className: "th-prop-done", children: `Recorded as decided by you${used ? ` ${used}` : ""}.` }) : null,
    !readOnly && p.status === "open" ? /* @__PURE__ */ jsxs10("div", { className: "th-prop-btns", children: [
      /* @__PURE__ */ jsx14(PropBtn, { action: "use", q, p, text: item.propRetry === "use" ? "Retry" : "That’s it", primary: true, off }),
      /* @__PURE__ */ jsx14(PropBtn, { action: "dismiss", q, p, text: item.propRetry === "dismiss" ? "Retry dismiss" : "Not this", off }),
      status
    ] }) : null
  ] });
}
function Question({ item, now, readOnly, off, words }) {
  const { q } = item;
  return /* @__PURE__ */ jsxs10("div", { className: "th-qa", "data-qid": q.id, children: [
    /* @__PURE__ */ jsxs10("section", { className: "th-blk th-you th-question", children: [
      /* @__PURE__ */ jsx14(Label, { who: "You asked", iso: q.asked, now }),
      /* @__PURE__ */ jsx14("p", { className: "th-text", children: q.text })
    ] }),
    q.replyHtml ? /* @__PURE__ */ jsxs10(Fragment7, { children: [
      /* @__PURE__ */ jsxs10("section", { className: `th-blk th-them th-reply${item.fresh ? " th-fresh" : ""}`, children: [
        /* @__PURE__ */ jsx14(Label, { who: `${cap(words.agent)} replied`, iso: q.replied, now, fresh: item.fresh }),
        /* @__PURE__ */ jsx14(Meta, { text: q.replyHead }),
        /* @__PURE__ */ jsx14(Html, { className: "th-body", html: q.replyHtml }),
        /* @__PURE__ */ jsx14(Meta, { text: q.replyFoot })
      ] }),
      q.proposalView ? /* @__PURE__ */ jsx14(Proposal, { item, now, readOnly, off }) : q.proposalDropped ? /* @__PURE__ */ jsx14("p", { className: "th-prop-note", children: `A proposed answer came with this reply and was left out: ${q.proposalDropped}.` }) : null
    ] }) : /* @__PURE__ */ jsx14("p", { className: "th-wait", role: "status", children: item.waiting || "Waiting for a reply" })
  ] });
}
function ThreadView({ comment, outcomeHtml, resolved, outcomeFresh, questions = [], now, readOnly = false, propsOff = "", onProp = null, words = pageWords() }) {
  if (!comment && !outcomeHtml && !questions.length) return null;
  return /* @__PURE__ */ jsxs10("div", { className: "th", children: [
    comment || outcomeHtml ? (
      // the comment and what was done about it are one group
      /* @__PURE__ */ jsxs10("div", { className: "th-qa", children: [
        comment ? /* @__PURE__ */ jsxs10("section", { className: "th-blk th-you th-comment", children: [
          /* @__PURE__ */ jsx14(Label, { who: "You commented" }),
          /* @__PURE__ */ jsx14("p", { className: "th-text", children: comment })
        ] }) : null,
        outcomeHtml ? /* @__PURE__ */ jsx14(Outcome, { html: outcomeHtml, resolved, fresh: outcomeFresh, now }) : null
      ] })
    ) : null,
    /* @__PURE__ */ jsx14(PropContext.Provider, { value: onProp, children: questions.map((x, i) => /* @__PURE__ */ jsx14(Question, { item: x, now, readOnly, off: propsOff, words }, x.q.id || i)) })
  ] });
}

// src/ui/OutcomeBlock.jsx
import { jsx as jsx15 } from "react/jsx-runtime";
function OutcomeBlock({ view }) {
  const { markSeen } = useContext14(ActionsContext);
  const a = view.answer;
  const ref = useRef5(null);
  const key = `${a.outcomeHtml}|${a.resolved || ""}`;
  const read = useEffectEvent4(() => {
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
  return /* @__PURE__ */ jsx15("div", { className: "ia-outcome", ref, children: /* @__PURE__ */ jsx15(ThreadView, { outcomeHtml: a.outcomeHtml, resolved: a.resolved, outcomeFresh: false }) });
}

// src/doc/HideApproved.jsx
import { Component, useContext as useContext15 } from "react";
import { jsx as jsx16, jsxs as jsxs11 } from "react/jsx-runtime";
function HideApproved({ hidden, all, approved }) {
  const { openOnly, setOpenOnly } = useContext15(FiltersContext);
  const count = all ? `${hidden} finding${hidden === 1 ? "" : "s"} hidden` : `${hidden} hidden`;
  return /* @__PURE__ */ jsxs11("span", { className: "doc-hide", children: [
    /* @__PURE__ */ jsx16("span", { className: "doc-hide-said", role: "status", children: hidden ? `${all && approved ? "Approved · " : ""}${count}` : "" }),
    /* @__PURE__ */ jsx16("button", { type: "button", className: "rv-btn", "data-hide-approved": "", "aria-pressed": String(openOnly), onClick: () => setOpenOnly(!openOnly), children: "Hide approved" })
  ] });
}
var shows = (el) => el.getClientRects().length > 0;
var PARTS = "main .doc-item, main .doc-section";
var CONTROLS = "button:not([disabled]), summary, a[href], textarea, input";
var Keep = class extends Component {
  getSnapshotBeforeUpdate(was) {
    if (!this.props.on && !was.on) return null;
    const el = document.activeElement;
    if (!el?.closest("main") || !shows(el)) return null;
    const parts = [];
    for (let p = el.closest(PARTS); p; p = p.parentElement.closest(PARTS)) parts.push({ el: p, ...edges(p) });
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
    const items = [...part.el.querySelectorAll(".doc-item")].filter(shows);
    const next = gone && (items.find((i) => gone.el.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING) ?? items.at(-1));
    const to = (next && [...next.querySelectorAll(CONTROLS)].find(shows)) ?? part.el.querySelector("[data-hide-approved]");
    to?.focus({ preventScroll: true });
    if (part.top < 0 && !items.length) stay(edges(part.el).bottom - part.bottom);
    else if (gone && gone.top < 0 && next && edges(next).top < gone.bottom) stay(edges(next).top - gone.bottom);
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
  useContext15(ReviewContext);
  const { openOnly } = useContext15(FiltersContext);
  return /* @__PURE__ */ jsx16(Keep, { on: openOnly });
}

// src/doc/Gherkin.jsx
import { Fragment as Fragment9 } from "react";

// src/doc/Prose.jsx
import { Fragment as Fragment8 } from "react";
import { jsx as jsx17 } from "react/jsx-runtime";
var PARTS2 = /(`[^`]*`|\{[^{}]+\})/;
function Inline({ text, control = false }) {
  const document2 = useDocument();
  const named = (name, to, label) => to ? /* @__PURE__ */ jsx17("a", { className: "ref", href: `#${to.dom}`, children: /* @__PURE__ */ jsx17("code", { children: /* @__PURE__ */ jsx17(Refs, { text: label, control: true }) }) }) : /* @__PURE__ */ jsx17("code", { children: /* @__PURE__ */ jsx17(Refs, { text: name, control }) });
  return String(text ?? "").replace(/\s*\n\s*/g, " ").split(PARTS2).map((part, i) => {
    if (!part) return null;
    if (/^`[^`]*`$/.test(part)) {
      const name = part.slice(1, -1);
      return /* @__PURE__ */ jsx17(Fragment8, { children: named(name, linkOf(document2, name), name) }, i);
    }
    const ref = /^\{([^{}]+)\}$/.exec(part);
    const to = ref && linkOf(document2, ref[1]);
    if (to || ref && !/\s/.test(ref[1])) return /* @__PURE__ */ jsx17(Fragment8, { children: named(ref[1], to, to?.label ?? ref[1]) }, i);
    return /* @__PURE__ */ jsx17(Refs, { text: part, control }, i);
  });
}
var paragraphsOf = (text) => String(text ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
function Prose({ text }) {
  return paragraphsOf(text).map((p, i) => /* @__PURE__ */ jsx17("p", { children: /* @__PURE__ */ jsx17(Inline, { text: p }) }, i));
}
function InlineProse({ text, control }) {
  return /* @__PURE__ */ jsx17(Inline, { text: paragraphsOf(text).join(" "), control });
}

// src/doc/Gherkin.jsx
import { Fragment as Fragment10, jsx as jsx18, jsxs as jsxs12 } from "react/jsx-runtime";
var Paragraphs = ({ text }) => paragraphsOf(text).map((p, i) => /* @__PURE__ */ jsx18("p", { children: /* @__PURE__ */ jsx18(Refs, { text: p.replace(/\s*\n\s*/g, " ") }) }, i));
function Tags({ tags }) {
  if (!(tags ?? []).length) return null;
  return /* @__PURE__ */ jsx18("p", { className: "gk-tags", children: tags.map((t, i) => /* @__PURE__ */ jsxs12(Fragment9, { children: [
    i > 0 && " ",
    /* @__PURE__ */ jsx18("code", { children: t })
  ] }, i)) });
}
function Steps({ steps }) {
  return /* @__PURE__ */ jsx18("ol", { className: "gk-steps", children: (steps ?? []).map((s, i) => /* @__PURE__ */ jsxs12("li", { children: [
    /* @__PURE__ */ jsx18("span", { className: "gk-kw", children: s.keyword }),
    " ",
    /* @__PURE__ */ jsx18(Refs, { text: s.text }),
    s.table && /* @__PURE__ */ jsx18("table", { className: "gk-table", children: /* @__PURE__ */ jsx18("tbody", { children: s.table.map((r, j) => /* @__PURE__ */ jsx18("tr", { children: r.map((c, k) => /* @__PURE__ */ jsx18("td", { children: /* @__PURE__ */ jsx18(Refs, { text: c }) }, k)) }, j)) }) }),
    s.docString !== void 0 && /* @__PURE__ */ jsx18("pre", { children: /* @__PURE__ */ jsx18(Refs, { text: s.docString }) })
  ] }, i)) });
}
function Background({ steps }) {
  return /* @__PURE__ */ jsxs12("div", { className: "gk-background", children: [
    /* @__PURE__ */ jsx18("h6", { children: "Background" }),
    /* @__PURE__ */ jsx18(Steps, { steps })
  ] });
}
function Examples({ ex }) {
  const about = (ex.tags ?? []).length > 0 || Boolean(ex.description);
  return /* @__PURE__ */ jsxs12(Fragment10, { children: [
    about && /* @__PURE__ */ jsxs12("div", { className: "gk-examples-about", children: [
      /* @__PURE__ */ jsx18(Tags, { tags: ex.tags }),
      ex.description && /* @__PURE__ */ jsx18(Paragraphs, { text: ex.description })
    ] }),
    /* @__PURE__ */ jsxs12("table", { className: "gk-table gk-examples", children: [
      /* @__PURE__ */ jsx18("caption", { children: ex.name ? `Examples: ${ex.name}` : "Examples" }),
      /* @__PURE__ */ jsx18("thead", { children: /* @__PURE__ */ jsx18("tr", { children: (ex.header ?? []).map((h, i) => /* @__PURE__ */ jsx18("th", { children: h }, i)) }) }),
      /* @__PURE__ */ jsx18("tbody", { children: (ex.rows ?? []).map((r, i) => /* @__PURE__ */ jsx18("tr", { children: r.map((v, j) => /* @__PURE__ */ jsx18("td", { children: /* @__PURE__ */ jsx18(Refs, { text: v }) }, j)) }, i)) })
    ] })
  ] });
}
var nameOf = ({ c, n }) => c.name ? `${c.keyword}: ${c.name}` : `${c.keyword} ${n}`;
function Case({ c, n }) {
  return /* @__PURE__ */ jsxs12("section", { className: "gk-case", children: [
    /* @__PURE__ */ jsx18("h5", { children: /* @__PURE__ */ jsx18(Refs, { text: nameOf({ c, n }) }) }),
    /* @__PURE__ */ jsx18(Tags, { tags: c.tags }),
    c.description && /* @__PURE__ */ jsx18(Paragraphs, { text: c.description }),
    /* @__PURE__ */ jsx18(Steps, { steps: c.steps }),
    (c.examples ?? []).map((ex, i) => /* @__PURE__ */ jsx18(Examples, { ex }, i))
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
    (x, i) => x.run ? /* @__PURE__ */ jsxs12(Fold, { kind: `unchanged ${x.run[0].n}`, className: "chg-unchanged", children: [
      /* @__PURE__ */ jsx18("summary", { children: `${x.run.length} unchanged case${x.run.length === 1 ? "" : "s"}` }),
      x.run.map(({ c, n }) => /* @__PURE__ */ jsx18(Case, { c, n }, n))
    ] }, i) : x.rule ? /* @__PURE__ */ jsxs12("section", { className: "gk-rule", children: [
      /* @__PURE__ */ jsx18("h5", { children: x.rule.name ? `Rule: ${x.rule.name}` : "Rule" }),
      /* @__PURE__ */ jsx18(Tags, { tags: x.rule.tags }),
      x.rule.description && /* @__PURE__ */ jsx18(Paragraphs, { text: x.rule.description }),
      x.rule.background && /* @__PURE__ */ jsx18(Background, { steps: x.rule.background }),
      /* @__PURE__ */ jsx18(Items, { list: x.items, changed })
    ] }, i) : /* @__PURE__ */ jsx18(Case, { c: x.c, n: x.n }, `case ${x.n}`)
  );
}
function Gherkin({ body, changed = null }) {
  if (body.error) return /* @__PURE__ */ jsxs12("p", { className: "gk-error", children: [
    "This file could not be parsed: ",
    body.error
  ] });
  return /* @__PURE__ */ jsxs12("div", { className: "gk", children: [
    /* @__PURE__ */ jsx18(Tags, { tags: body.tags }),
    body.background && /* @__PURE__ */ jsx18(Background, { steps: body.background }),
    /* @__PURE__ */ jsx18(Items, { list: numbered(body.items), changed })
  ] });
}

// src/doc/Page.jsx
import { Fragment as Fragment12, jsx as jsx19, jsxs as jsxs13 } from "react/jsx-runtime";
var html = (h) => ({ __html: h });
function Tag2({ tag }) {
  if (tag.icon)
    return /* @__PURE__ */ jsxs13("span", { className: `doc-kind${tag.tone ? ` doc-tag-${tag.tone}` : ""}`, title: tag.title ?? void 0, children: [
      /* @__PURE__ */ jsx19(Icon, { name: tag.icon }),
      tag.text ? /* @__PURE__ */ jsx19("span", { children: /* @__PURE__ */ jsx19(Refs, { text: tag.text }) }) : /* @__PURE__ */ jsx19("span", { className: "doc-sr-only", children: tag.title ?? tag.icon })
    ] });
  return /* @__PURE__ */ jsxs13("span", { className: `doc-tag${tag.tone ? ` doc-tag-${tag.tone}` : ""}${tag.dot ? " doc-tag-dotted" : ""}`, title: tag.title ?? void 0, children: [
    tag.dot && /* @__PURE__ */ jsx19("span", { className: `doc-dot doc-dot-${tag.dot}`, "aria-hidden": "true" }),
    /* @__PURE__ */ jsx19(Refs, { text: tag.text })
  ] });
}
function Tags2({ tags }) {
  return (tags ?? []).map((tag, i) => /* @__PURE__ */ jsx19(Tag2, { tag }, i));
}
var plainText = (s) => paragraphsOf(s).join(" ").replace(/\s*\n\s*/g, " ").replace(/`([^`]*)`/g, "$1").replace(/\{([^{}\s]+)\}/g, "$1");
var isLink = (v) => v !== null && typeof v === "object" && typeof v.href === "string";
function LinkValue({ v }) {
  return /^https?:\/\//i.test(v.href) ? /* @__PURE__ */ jsx19("a", { href: v.href, children: /* @__PURE__ */ jsx19(Refs, { text: v.text ?? v.href, control: true }) }) : /* @__PURE__ */ jsx19("code", { children: /* @__PURE__ */ jsx19(Refs, { text: v.text ?? v.href }) });
}
var markOf = (v) => v !== null && typeof v === "object" && !isLink(v) ? v.mark ?? null : null;
function CheckLine({ v, list }) {
  return /* @__PURE__ */ jsxs13("li", { className: "doc-line-check", children: [
    /* @__PURE__ */ jsx19("span", { className: "doc-level-mark", children: v.label ?? "Check" }),
    " ",
    list != null && /* @__PURE__ */ jsxs13(Fragment12, { children: [
      /* @__PURE__ */ jsxs13("span", { className: "doc-line-list", children: [
        list,
        ":"
      ] }),
      " "
    ] }),
    /* @__PURE__ */ jsx19("span", { className: "doc-line-text", children: /* @__PURE__ */ jsx19(InlineProse, { text: v.text }) }),
    v.why && /* @__PURE__ */ jsxs13(Fragment12, { children: [
      " ",
      /* @__PURE__ */ jsx19("span", { className: "doc-line-why", children: /* @__PURE__ */ jsx19(InlineProse, { text: v.why }) })
    ] })
  ] });
}
function FieldLine({ v }) {
  const mark = markOf(v);
  if (mark === "check") return /* @__PURE__ */ jsx19(CheckLine, { v });
  if (mark === "routine") {
    const label = v.label ?? "Routine";
    return /* @__PURE__ */ jsxs13("li", { className: "doc-line-routine", title: v.why ? `${label}: ${plainText(v.why)}` : label, children: [
      /* @__PURE__ */ jsxs13("span", { className: "doc-sr-only", children: [
        label,
        ": "
      ] }),
      /* @__PURE__ */ jsx19(InlineProse, { text: v.text })
    ] });
  }
  return /* @__PURE__ */ jsx19("li", { children: isLink(v) ? /* @__PURE__ */ jsx19(LinkValue, { v }) : /* @__PURE__ */ jsx19(InlineProse, { text: v !== null && typeof v === "object" ? v.text : v }) });
}
function FieldValue({ f }) {
  if (Array.isArray(f.value))
    return !f.value.length && f.empty != null ? /* @__PURE__ */ jsx19("span", { className: "doc-empty", children: f.empty }) : /* @__PURE__ */ jsx19("ul", { children: f.value.map((v, j) => /* @__PURE__ */ jsx19(FieldLine, { v }, j)) });
  return isLink(f.value) ? /* @__PURE__ */ jsx19(LinkValue, { v: f.value }) : /* @__PURE__ */ jsx19(InlineProse, { text: f.value });
}
function Cols({ fields }) {
  return /* @__PURE__ */ jsx19("div", { className: "doc-cols", children: fields.map((f, i) => /* @__PURE__ */ jsxs13("div", { className: "doc-col", children: [
    /* @__PURE__ */ jsx19("h5", { children: /* @__PURE__ */ jsx19(Refs, { text: f.label }) }),
    /* @__PURE__ */ jsx19(FieldValue, { f })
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
    (r, k) => r.col === "heading" ? /* @__PURE__ */ jsx19("div", { className: "doc-headed", children: r.fields.map((f, i) => /* @__PURE__ */ jsxs13("div", { className: "doc-col", children: [
      /* @__PURE__ */ jsx19("h5", { children: /* @__PURE__ */ jsx19(Refs, { text: f.label }) }),
      /* @__PURE__ */ jsx19(FieldValue, { f })
    ] }, i)) }, k) : r.col === "col" ? /* @__PURE__ */ jsx19(Cols, { fields: r.fields }, k) : /* @__PURE__ */ jsx19("dl", { className: "doc-fields", children: r.fields.map((f, i) => [
      /* @__PURE__ */ jsx19("dt", { children: f.label }, `t${i}`),
      /* @__PURE__ */ jsx19("dd", { children: /* @__PURE__ */ jsx19(FieldValue, { f }) }, `d${i}`)
    ]) }, k)
  );
}
var flaggedLines = (item) => (item.fields ?? []).flatMap((f) => Array.isArray(f.value) ? f.value.filter((v) => markOf(v) === "check").map((v) => ({ v, list: f.label })) : []);
var plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
function useFilled(open) {
  const [opened, setOpened] = useState7(false);
  const hydrated = useHydrated();
  if (open && hydrated && !opened) setOpened(true);
  return opened || open && hydrated;
}
var Elsewhere = ({ item }) => /* @__PURE__ */ jsx19("p", { children: /* @__PURE__ */ jsx19("a", { href: `#${item.dom}`, children: /* @__PURE__ */ jsx19(Refs, { text: item.title, control: true }) }) });
function Cases({ item, copy, view, changed, children }) {
  const c = item.cases;
  const fold = useFold("cases", { drawn: Boolean(c.open) && !copy });
  const filled = useFilled(fold.open) || !copy;
  const mark = c.unreviewed ? caseMark(view) : null;
  return /* @__PURE__ */ jsxs13(Details, { fold, className: "doc-cases", "data-cases-fold": "", children: [
    /* @__PURE__ */ jsxs13("summary", { children: [
      c.summary != null ? /* @__PURE__ */ jsx19(InlineProse, { text: c.summary, control: true }) : c.body?.error ? "cases unavailable" : plural(casesCount(c), "test case"),
      mark && /* @__PURE__ */ jsx19("span", { className: "doc-case-state", "data-case-state": "", children: mark })
    ] }),
    /* @__PURE__ */ jsx19("div", { className: "doc-cases-body", children: filled ? /* @__PURE__ */ jsxs13(Fragment12, { children: [
      c.text && /* @__PURE__ */ jsx19(Prose, { text: c.text }),
      c.body && /* @__PURE__ */ jsx19(Gherkin, { body: c.body, changed })
    ] }) : /* @__PURE__ */ jsx19(Elsewhere, { item }) }),
    children
  ] });
}
function Brief({ brief }) {
  return /* @__PURE__ */ jsxs13("summary", { className: "doc-brief", children: [
    /* @__PURE__ */ jsx19("span", { className: "doc-brief-text", children: /* @__PURE__ */ jsx19(InlineProse, { text: brief.text, control: true }) }),
    brief.counts != null && /* @__PURE__ */ jsxs13(Fragment12, { children: [
      " ",
      /* @__PURE__ */ jsx19("span", { className: "doc-brief-counts", children: brief.counts })
    ] }),
    brief.flag != null && /* @__PURE__ */ jsxs13(Fragment12, { children: [
      " ",
      /* @__PURE__ */ jsx19("span", { className: "doc-to-check", children: brief.flag })
    ] })
  ] });
}
function CodeFold({ item }) {
  const narrow = useNarrow();
  if (!item.codeHtml) return null;
  return /* @__PURE__ */ jsxs13(Fold, { kind: "code", className: "doc-code", drawn: Boolean(item.codeOpen) && !narrow, children: [
    /* @__PURE__ */ jsx19("summary", { children: item.codeLabel ?? "Declaration" }),
    /* @__PURE__ */ jsx19("pre", { className: "wrap", children: /* @__PURE__ */ jsx19(Code, { html: item.codeHtml }) })
  ] });
}
var Blocks2 = ({ blocks, list = "b" }) => blocks.map((b, i) => /* @__PURE__ */ jsx19(Block, { block: b, at: `${list}${i}` }, i));
var Why = ({ item }) => item.why ? /* @__PURE__ */ jsx19("div", { className: "doc-why-line", children: /* @__PURE__ */ jsx19(Prose, { text: item.why }) }) : null;
function BriefBody({ item }) {
  return /* @__PURE__ */ jsxs13(Fragment12, { children: [
    item.body && /* @__PURE__ */ jsx19(Prose, { text: item.body }),
    /* @__PURE__ */ jsx19(Fields2, { fields: item.fields }),
    /* @__PURE__ */ jsx19(Blocks2, { blocks: item.blocks.filter((b) => !b.lead) }),
    /* @__PURE__ */ jsx19(CodeFold, { item })
  ] });
}
function Brieffed({ item, level, compact }) {
  const fold = useFold("body", { high: level === "high" });
  const filled = useFilled(fold.open) || !compact;
  const flagged = flaggedLines(item);
  return /* @__PURE__ */ jsxs13(Fragment12, { children: [
    /* @__PURE__ */ jsx19(Why, { item }),
    /* @__PURE__ */ jsx19(Blocks2, { blocks: item.blocks.filter((b) => b.lead), list: "lead" }),
    /* @__PURE__ */ jsxs13(Details, { fold, className: "doc-body", children: [
      /* @__PURE__ */ jsx19(Brief, { brief: item.brief }),
      /* @__PURE__ */ jsx19("div", { className: "doc-body-inner", children: filled ? /* @__PURE__ */ jsx19(BriefBody, { item }) : /* @__PURE__ */ jsx19(Elsewhere, { item }) })
    ] }),
    flagged.length > 0 && /* @__PURE__ */ jsx19("ul", { className: "doc-flags", children: flagged.map((f, i) => /* @__PURE__ */ jsx19(CheckLine, { v: f.v, list: f.list }, i)) })
  ] });
}
function ItemHead({ item, view, copy = false, onShow = null, collapsible = false, mark = null, tags = item.tags }) {
  const inPreview = usePlace() === "preview";
  const title = /* @__PURE__ */ jsx19(Refs, { text: item.title, control: copy });
  const named = item.code ? /* @__PURE__ */ jsx19("code", { children: title }) : title;
  return /* @__PURE__ */ jsxs13(
    "div",
    {
      className: onShow ? "doc-head doc-opens" : "doc-head",
      "data-target-head": "flex",
      onClick: onShow ? (e) => {
        if (!e.target.closest("a, input, select, textarea, button")) onShow();
      } : void 0,
      children: [
        view && /* @__PURE__ */ jsx19(Acts, { view, how: "flex" }),
        view?.asks && !inPreview && /* @__PURE__ */ jsx19(CardState, { state: view.state }),
        view?.rated && /* @__PURE__ */ jsx19(LevelPill, { target: item.target, level: view.rating }),
        /* @__PURE__ */ jsx19("h4", { children: copy ? /* @__PURE__ */ jsx19("a", { className: "ref", href: `#${item.dom}`, children: named }) : named }),
        /* @__PURE__ */ jsx19(Tags2, { tags }),
        item.levelMark && /* @__PURE__ */ jsx19(LevelMark, { mark: item.levelMark, view, about: item.about }),
        item.where && /* @__PURE__ */ jsx19("span", { className: "doc-where", children: /* @__PURE__ */ jsx19(Refs, { text: item.where }) }),
        collapsible && onShow && /* @__PURE__ */ jsx19("button", { type: "button", className: "doc-show", onClick: onShow, children: "show" }),
        mark
      ]
    }
  );
}
var SAID = { note: NoteBox, finding: FindingBox };
function ItemControls({ item, view, copy }) {
  const inPreview = usePlace() === "preview";
  if (!view?.known || inPreview) return null;
  const kind = item.target.slice(0, item.target.indexOf(":"));
  const Box = kind === "note" || !copy ? SAID[kind] ?? (item.accepts.includes("cases") ? ReqBox : null) : null;
  return /* @__PURE__ */ jsxs13(Fragment12, { children: [
    Box && /* @__PURE__ */ jsx19(Box, { view, answerable: item.accepts.includes("answer") }),
    kind !== "on" && view.outcome && /* @__PURE__ */ jsx19(OutcomeBlock, { view })
  ] });
}
var levelOf = (item, view) => (view?.rated ? view.page : item.level) ?? null;
function ItemElement({ item, view, copy = false, inPreview = false, hidden = false, around, className = "", children }) {
  const { target } = item;
  const level = levelOf(item, view);
  const Tag3 = target && /^(note|finding):/.test(target) ? "aside" : "article";
  const spot = useSpot([copy ? null : `dom:${item.dom}`, target && `card:${target}`], { around });
  return /* @__PURE__ */ jsx19(
    Tag3,
    {
      className: `doc-item doc-${item.kindSlug}${copy ? " doc-occurrence" : ""}${className}${item.edge ? ` doc-edge-${item.edge}` : ""}`,
      id: copy || inPreview ? void 0 : item.dom,
      hidden,
      ref: spot,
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
var ItemCard = memo(function ItemCard2({ item, compact, copy, grouped, view, scope, folded, hidden, isTarget, row }) {
  const { hasLevels, collapse } = useDocument();
  const inPreview = usePlace() === "preview";
  const { setFold } = useContext16(FoldActionsContext);
  const outside = useContext16(AroundContext);
  const shown2 = foldId(scope, "shown");
  const around = useMemo4(() => [...outside, { id: shown2, open: !folded }], [outside, shown2, folded]);
  const mark = useMark(row);
  const changedCases = useMemo4(() => row?.change === "changed" && row.cases?.length ? new Set(row.cases.map((c) => c.label)) : null, [row]);
  const level = levelOf(item, view);
  const body = /* @__PURE__ */ jsxs13(Fragment12, { children: [
    item.brief ? /* @__PURE__ */ jsx19(Brieffed, { item, level, compact }) : /* @__PURE__ */ jsxs13(Fragment12, { children: [
      /* @__PURE__ */ jsx19(Blocks2, { blocks: item.blocks.filter((b) => b.lead), list: "lead" }),
      !compact && item.body && /* @__PURE__ */ jsx19(Prose, { text: item.body }),
      /* @__PURE__ */ jsx19(Why, { item }),
      !compact && /* @__PURE__ */ jsx19(Fields2, { fields: item.fields }),
      !compact && /* @__PURE__ */ jsx19(Blocks2, { blocks: item.blocks.filter((b) => !b.lead) })
    ] }),
    item.cases && /* @__PURE__ */ jsx19(Cases, { item, copy, view, changed: changedCases, children: copy && !inPreview && view?.known && view.level === "high" && item.accepts.includes("cases") && /* @__PURE__ */ jsx19(ReqBox, { view }) }),
    !item.brief && !compact && /* @__PURE__ */ jsx19(CodeFold, { item })
  ] });
  const className = [grouped || hasLevels && !collapse ? " doc-lv" : "", folded ? ` doc-folded-${folded}` : "", isTarget ? " doc-target" : "", mark.className].join("");
  return /* @__PURE__ */ jsx19(AroundContext.Provider, { value: around, children: /* @__PURE__ */ jsx19(ScopeContext.Provider, { value: scope, children: /* @__PURE__ */ jsxs13(ItemElement, { item, view, copy, hidden, around, className, children: [
    /* @__PURE__ */ jsx19(ItemHead, { item, view, copy, collapsible: hasLevels && collapse && !grouped, onShow: folded ? () => setFold(shown2, true) : null, mark: mark.tag }),
    mark.box,
    copy && !inPreview ? /* @__PURE__ */ jsx19(PlaceContext.Provider, { value: "copy", children: body }) : body,
    /* @__PURE__ */ jsx19(ItemControls, { item, view, copy })
  ] }) }) });
}, (a, b) => Object.keys(a).every((k) => k === "view" ? sameView(a.view, b.view) : a[k] === b[k]));
function useItemView(item) {
  const review = useContext16(ReviewContext);
  if (!review) return null;
  return item.target ? viewOf(review, item.target) : { done: review.selection.get(`#${item.dom}`).done };
}
var Item = memo(function Item2({ entry, grouped, nth = 0 }) {
  const { document: document2 } = useContext16(DocumentContext);
  const { hasLevels, collapse } = document2;
  const item = document2.items[entryDom(entry)];
  const place = usePlace();
  const view = useItemView(item);
  const detail = useContext16(ViewContext);
  const folds = useContext16(FoldsContext);
  const { openOnly } = useContext16(FiltersContext);
  const isHidden = useHidden();
  const target = useContext16(TargetContext);
  const comparison = useContext16(ComparisonContext);
  const outside = useContext16(ScopeContext);
  const own = isOwn(entry) && place === "page";
  const scope = own ? item.dom : within(outside, `${item.dom}${nth ? ` ${nth + 1}` : ""}`);
  const landed = useContext16(LandedContext) === scope && place !== "preview";
  const isTarget = own && target === item.dom;
  const row = own ? comparison?.rows.get(item.dom) ?? null : null;
  const inPage = place !== "preview";
  const left = inPage && (!landed && (own ? isHidden(item.dom) : openOnly && Boolean(view?.done)) || Boolean(comparison?.only) && !row);
  let folded = null;
  if (!isTarget && !folds[foldId(scope, "shown")]?.open) {
    if (own && finishedState(view)) folded = "done";
    if (item.target && hasLevels && collapse && !grouped && hiddenInView(detail, levelOf(item, view))) folded = "view";
  }
  return /* @__PURE__ */ jsx19(ItemCard, { item, compact: Boolean(entry.compact), copy: !own, grouped, view, scope, folded, hidden: left, isTarget: isTarget || landed, row });
});
var hasFlags = (item) => flaggedLines(item).length > 0;
var nounOf = (noun) => {
  if (Array.isArray(noun)) return (n) => n === 1 ? noun[0] : noun[1];
  const many = noun ?? "items";
  return (n) => n === 1 ? many.replace(/s$/, "") : many;
};
function LevelGroups({ block, list }) {
  const { items } = useDocument();
  const ratings = useContext16(ReviewContext)?.ratings;
  const quiet = useContext16(ViewContext) !== "high";
  const rows = block.items.map((entry) => {
    const item = items[entryDom(entry)];
    return { entry, level: ratings?.[item.target]?.page ?? item.level ?? "normal", flagged: hasFlags(item), shown: Boolean(entry.shown || item.shown) };
  });
  const skipped = (r) => r.level === "low" && !r.flagged && !r.shown;
  const entriesOf = (f) => rows.filter(f).map((r) => r.entry);
  const high = [...entriesOf((r) => r.level === "high"), ...entriesOf((r) => r.level !== "high" && r.flagged)];
  const low = entriesOf(skipped);
  const normal = entriesOf((r) => r.level !== "high" && !r.flagged && !skipped(r));
  const word = nounOf(block.noun);
  return /* @__PURE__ */ jsxs13("div", { className: "doc-level-groups", children: [
    !high.length && !normal.length && block.empty ? /* @__PURE__ */ jsx19("p", { className: "doc-empty", children: block.empty }) : null,
    high.length > 0 && list(high),
    normal.length > 0 && /* @__PURE__ */ jsxs13(Fold, { kind: "normal", className: `doc-level-fold${quiet ? " doc-level-quiet" : ""}`, "data-fold": "normal", children: [
      /* @__PURE__ */ jsxs13("summary", { children: [
        normal.length,
        high.length ? " more" : "",
        " ",
        word(normal.length)
      ] }),
      list(normal)
    ] }),
    low.length > 0 && /* @__PURE__ */ jsxs13(Fold, { kind: "low", className: "doc-level-fold", "data-fold": "low", children: [
      /* @__PURE__ */ jsxs13("summary", { children: [
        /* @__PURE__ */ jsx19(Icon, { name: "skip" }),
        `${low.length} ${word(low.length)} rated Skip`
      ] }),
      list(low)
    ] })
  ] });
}
function Items2({ block }) {
  const { items: entries, fold } = block;
  const grouped = block.group === "level";
  const nth = (e) => isOwn(e) ? 0 : entries.slice(0, entries.indexOf(e)).filter((x) => x.ref === e.ref).length;
  const list = (es) => /* @__PURE__ */ jsx19("div", { className: block.ruled ? "doc-items doc-ruled" : "doc-items", children: es.map((e) => /* @__PURE__ */ jsx19(Item, { entry: e, nth: nth(e), grouped }, isOwn(e) ? e : `copy ${e.ref} ${nth(e)}`)) });
  if (grouped) return /* @__PURE__ */ jsx19(LevelGroups, { block, list });
  const open = fold ? entries.slice(0, fold.after) : entries;
  const folded = fold ? entries.slice(fold.after) : [];
  return /* @__PURE__ */ jsxs13(Fragment12, { children: [
    list(open),
    folded.length > 0 && /* @__PURE__ */ jsxs13(Fold, { kind: "more", className: "doc-fold", children: [
      /* @__PURE__ */ jsx19("summary", { children: fold.label ?? `${folded.length} more` }),
      list(folded)
    ] })
  ] });
}
function DiagramHints({ of }) {
  const [wide, setWide] = useState7(false);
  useEffect7(() => {
    const measure = () => setWide(of.current.scrollWidth > of.current.clientWidth + 1);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [of]);
  return /* @__PURE__ */ jsxs13("div", { className: "rv-hints", children: [
    /* @__PURE__ */ jsx19("p", { className: "rv-tap-hint", children: "Tap the diagram to open it full-screen." }),
    /* @__PURE__ */ jsx19("p", { className: "rv-scroll-hint", hidden: !wide, children: "Wider than the window: scroll sideways." })
  ] });
}
var withoutIds = (markup) => markup.replace(/(<[^>]*?)\sid="[^"]*"/g, "$1");
function Diagram({ drawn }) {
  const svg = useRef6(null);
  const own = usePlace() === "page";
  const hydrated = useHydrated();
  const narrow = useNarrow();
  const openDiagram = useContext16(DiagramContext);
  const redrawn = useContext16(ComparisonContext)?.maps.get(drawn);
  const shown2 = own && redrawn ? redrawn : drawn.svg;
  const markup = useMemo4(() => {
    const of = (m) => html(own ? m : withoutIds(m));
    return { svg: of(shown2), legend: drawn.legend ? of(drawn.legend) : null };
  }, [shown2, drawn, own]);
  const legend = markup.legend && /* @__PURE__ */ jsx19("ul", { className: "legend", "aria-label": "Legend", dangerouslySetInnerHTML: markup.legend });
  const opens = narrow && openDiagram;
  const onTap = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openDiagram({ svg: withoutIds(shown2), label: drawn.label ?? /\saria-label="([^"]*)"/.exec(shown2)?.[1] ?? "Diagram", from: svg.current });
  };
  return /* @__PURE__ */ jsxs13("figure", { className: "doc-diagram", children: [
    drawn.key != null && legend ? (
      // folded on a narrow screen
      /* @__PURE__ */ jsxs13(Fold, { kind: "key", className: "legend-key", drawn: drawn.keyOpen !== false && !narrow, children: [
        /* @__PURE__ */ jsx19("summary", { children: drawn.key }),
        legend
      ] })
    ) : legend,
    own && hydrated && /* @__PURE__ */ jsx19(DiagramHints, { of: svg }),
    /* @__PURE__ */ jsx19("div", { className: own && redrawn ? "diagram chg-ghostmap" : "diagram", ref: svg, onClickCapture: opens ? onTap : void 0, dangerouslySetInnerHTML: markup.svg }),
    drawn.caption && /* @__PURE__ */ jsx19("figcaption", { children: /* @__PURE__ */ jsx19(Prose, { text: drawn.caption }) })
  ] });
}
function FactValue({ value }) {
  if (Array.isArray(value))
    return /* @__PURE__ */ jsx19("ul", { children: value.map((v, i) => /* @__PURE__ */ jsx19("li", { children: /* @__PURE__ */ jsx19(FactValue, { value: v }) }, i)) });
  if (value !== null && typeof value === "object")
    return /* @__PURE__ */ jsx19("ul", { children: Object.entries(value).map(([k, v]) => /* @__PURE__ */ jsxs13("li", { children: [
      /* @__PURE__ */ jsx19("strong", { children: `${k}:` }),
      " ",
      /* @__PURE__ */ jsx19(FactValue, { value: v })
    ] }, k)) });
  return /* @__PURE__ */ jsx19(Prose, { text: value });
}
function FactsBlock({ block }) {
  const fields = (block.fields ?? []).filter((f) => f.value !== void 0);
  if (!fields.length) return null;
  if (block.cols) return /* @__PURE__ */ jsx19(Cols, { fields });
  return /* @__PURE__ */ jsx19("dl", { className: "doc-facts", children: fields.map((f, i) => [
    /* @__PURE__ */ jsx19("dt", { children: f.label }, `t${i}`),
    /* @__PURE__ */ jsx19("dd", { children: /* @__PURE__ */ jsx19(FactValue, { value: f.value }) }, `d${i}`)
  ]) });
}
function ListRow({ row }) {
  const state = useStateOf(row.target);
  return /* @__PURE__ */ jsxs13("li", { "data-state-row": row.target, "data-state": state, children: [
    row.target != null && /* @__PURE__ */ jsx19("span", { className: "doc-state", "data-state-of": row.target, "data-state": state, children: state && /* @__PURE__ */ jsx19(StateIcon, { state }) }),
    row.tag != null && /* @__PURE__ */ jsxs13(Fragment12, { children: [
      /* @__PURE__ */ jsx19(Tag2, { tag: { text: row.tag, tone: row.tone, icon: row.icon } }),
      " "
    ] }),
    /* @__PURE__ */ jsx19(InlineProse, { text: row.text }),
    row.why && /* @__PURE__ */ jsxs13(Fragment12, { children: [
      " ",
      /* @__PURE__ */ jsx19("span", { className: "doc-why", children: /* @__PURE__ */ jsx19(InlineProse, { text: row.why }) })
    ] }),
    (row.lines ?? []).length > 0 && /* @__PURE__ */ jsx19("ul", { className: "doc-sublines", children: row.lines.map((l, i) => /* @__PURE__ */ jsx19(ListRow, { row: l }, i)) })
  ] });
}
function ListBlock({ block }) {
  const rows = /* @__PURE__ */ jsx19("ul", { children: (block.rows ?? []).map((r, i) => /* @__PURE__ */ jsx19(ListRow, { row: r }, i)) });
  const count = block.count != null && /* @__PURE__ */ jsx19(OpenCount, { count: block.count, targets: block.targets ?? [] });
  if (block.callout)
    return /* @__PURE__ */ jsxs13("section", { className: "doc-callout", "aria-label": block.title ?? void 0, children: [
      block.title != null && /* @__PURE__ */ jsxs13("p", { className: "doc-callout-title", children: [
        block.title,
        count && /* @__PURE__ */ jsxs13(Fragment12, { children: [
          " ",
          count
        ] })
      ] }),
      rows
    ] });
  return /* @__PURE__ */ jsxs13("div", { className: "doc-list", children: [
    block.title != null && /* @__PURE__ */ jsxs13("h3", { children: [
      block.title,
      count && /* @__PURE__ */ jsxs13(Fragment12, { children: [
        " ",
        count
      ] })
    ] }),
    rows
  ] });
}
function StepsBlock({ block }) {
  return /* @__PURE__ */ jsx19("ol", { className: "doc-steps", children: (block.steps ?? []).map((st, i) => /* @__PURE__ */ jsxs13("li", { children: [
    /* @__PURE__ */ jsx19("h4", { children: /* @__PURE__ */ jsx19(Refs, { text: st.title }) }),
    st.text && /* @__PURE__ */ jsx19(Prose, { text: st.text }),
    st.line && /* @__PURE__ */ jsx19("p", { className: "doc-step-line", children: /* @__PURE__ */ jsx19(InlineProse, { text: st.line }) })
  ] }, i)) });
}
var Caption = ({ block }) => block.caption ? /* @__PURE__ */ jsx19("p", { className: "doc-caption", children: /* @__PURE__ */ jsx19(InlineProse, { text: block.caption }) }) : null;
function PartHead({ at, how }) {
  const review = useContext16(ReviewContext);
  const view = review && at != null ? viewOf(review, `at:${at}`) : null;
  return view ? /* @__PURE__ */ jsx19(PartActs, { view, how }) : null;
}
var PartActs = memo(function PartActs2({ view, how }) {
  return /* @__PURE__ */ jsxs13(Fragment12, { children: [
    /* @__PURE__ */ jsx19(Acts, { view, how }),
    view.rated && /* @__PURE__ */ jsx19(LevelPill, { target: view.target, level: view.rating })
  ] });
}, (a, b) => sameView(a.view, b.view));
function Approve({ at, accepts }) {
  const review = useContext16(ReviewContext);
  const inPreview = usePlace() === "preview";
  if (!review || inPreview || at == null || !accepts.includes("verdict")) return null;
  const view = viewOf(review, `at:${at}`);
  return view.known ? /* @__PURE__ */ jsx19(ApproveBox, { view }) : null;
}
var address = (at, accepts) => at != null ? { "data-target": `at:${at}`, "data-accepts": accepts.join(" ") } : {};
var COMMENT = ["comment"];
function Block({ block, at: place = "b" }) {
  const inPage = usePlace() === "page";
  const outside = useContext16(ScopeContext);
  const scope = inPage && block.own ? block.own.dom : within(outside, block.own?.dom ?? place);
  let inner = /* @__PURE__ */ jsxs13(Fragment12, { children: [
    /* @__PURE__ */ jsx19(BlockBody, { block }),
    /* @__PURE__ */ jsx19(Caption, { block })
  ] });
  if (block.heading != null)
    inner = /* @__PURE__ */ jsxs13(Fragment12, { children: [
      /* @__PURE__ */ jsx19("h4", { className: "doc-block-heading", children: /* @__PURE__ */ jsx19(Refs, { text: block.heading }) }),
      inner
    ] });
  if (block.label != null)
    inner = /* @__PURE__ */ jsxs13("div", { className: "doc-labelled", children: [
      /* @__PURE__ */ jsx19("h5", { className: "doc-block-label", children: /* @__PURE__ */ jsx19(Refs, { text: block.label }) }),
      inner
    ] });
  if (block.folded != null)
    inner = /* @__PURE__ */ jsxs13(Fold, { kind: "marker", className: "doc-marker", children: [
      /* @__PURE__ */ jsx19("summary", { children: /* @__PURE__ */ jsx19(Refs, { text: block.folded, control: true }) }),
      /* @__PURE__ */ jsx19("div", { className: "doc-marker-body", children: inner })
    ] });
  return /* @__PURE__ */ jsx19(ScopeContext.Provider, { value: scope, children: block.own ? /* @__PURE__ */ jsx19(OwnBlock, { block, children: inner }) : inner });
}
function OwnBlock({ block, children }) {
  const inPage = usePlace() === "page";
  const { dom, at } = block.own;
  const accepts = block.accepts ?? COMMENT;
  const row = useContext16(ComparisonContext)?.rows.get(dom);
  const mark = useMark(inPage && row ? row : null, "block");
  const spot = useSpot([`dom:${dom}`, at != null && `card:at:${at}`]);
  return /* @__PURE__ */ jsxs13("div", { className: `doc-block doc-block-${block.block}${mark.className}`, id: inPage ? dom : void 0, ref: spot, ...address(at, accepts), "data-target-head": at != null ? "row" : void 0, children: [
    mark.tag,
    mark.box,
    /* @__PURE__ */ jsx19(PartHead, { at, how: "row" }),
    children,
    /* @__PURE__ */ jsx19(Approve, { at, accepts })
  ] });
}
function BlockBody({ block }) {
  if (block.block === "prose") return /* @__PURE__ */ jsx19(Prose, { text: block.text });
  if (block.block === "code")
    return /* @__PURE__ */ jsx19("pre", { className: "doc-pre wrap", children: /* @__PURE__ */ jsx19(Code, { html: block.html }) });
  if (block.block === "diagram") return /* @__PURE__ */ jsx19(Diagram, { drawn: block.drawn });
  if (block.block === "items") return /* @__PURE__ */ jsx19(Items2, { block });
  if (block.block === "fields") return /* @__PURE__ */ jsx19(FactsBlock, { block });
  if (block.block === "list") return /* @__PURE__ */ jsx19(ListBlock, { block });
  if (block.block === "steps") return /* @__PURE__ */ jsx19(StepsBlock, { block });
  return null;
}
function Section2({ section: s }) {
  const place = usePlace();
  const inPage = place === "page";
  const comparison = useContext16(ComparisonContext);
  const has = inPage && Boolean(comparison?.has.has(s.dom));
  const mark = useMark(inPage && comparison?.rows.get(s.dom) || null);
  const spot = useSpot([`dom:${s.dom}`, s.at != null && `card:at:${s.at}`], { at: s.dom });
  const body = /* @__PURE__ */ jsxs13(Fragment12, { children: [
    s.text && /* @__PURE__ */ jsx19(Prose, { text: s.text }),
    /* @__PURE__ */ jsx19(Blocks2, { blocks: s.blocks })
  ] });
  const { document: document2, holders } = useContext16(DocumentContext);
  const review = useContext16(ReviewContext);
  const isHidden = useHidden();
  const target = useContext16(TargetContext);
  const { items, other } = useMemo4(() => listed(s.blocks), [s]);
  const findings = items.filter((dom) => document2.items[dom].target?.startsWith("finding:"));
  const list = inPage && Boolean(review) && findings.length > 0;
  const hidden = list ? findings.filter(isHidden).length : 0;
  const inside = target !== s.dom && holders.get(target)?.section === s.dom;
  const short = hidden > 0 && !other && !inside && items.every(isHidden);
  const H = s.headed ? "h3" : "h2";
  return /* @__PURE__ */ jsx19(ScopeContext.Provider, { value: s.dom, children: /* @__PURE__ */ jsxs13("section", { className: `doc-section${mark.className}${has ? " chg-has" : ""}${short ? " doc-section-short" : ""}`, id: inPage ? s.dom : void 0, hidden: inPage && Boolean(comparison?.only) && !has, ref: spot, ...address(s.at, s.accepts), children: [
    /* @__PURE__ */ jsxs13(H, { "data-target-head": s.at != null ? "" : void 0, children: [
      /* @__PURE__ */ jsx19(PartHead, { at: s.at, how: "head" }),
      s.num != null && /* @__PURE__ */ jsxs13(Fragment12, { children: [
        /* @__PURE__ */ jsxs13("span", { className: "num", children: [
          s.num,
          "."
        ] }),
        " "
      ] }),
      /* @__PURE__ */ jsx19(Refs, { text: s.title }),
      s.headed && s.count != null && /* @__PURE__ */ jsxs13(Fragment12, { children: [
        " ",
        /* @__PURE__ */ jsx19("small", { className: "doc-count", children: String(s.count) })
      ] }),
      mark.tag
    ] }),
    mark.box,
    list ? /* @__PURE__ */ jsxs13("div", { className: "doc-list-bar", children: [
      !short && /* @__PURE__ */ jsx19(Approve, { at: s.at, accepts: s.accepts }),
      /* @__PURE__ */ jsx19(HideApproved, { hidden, all: short, approved: s.at != null && review.index.answer(`at:${s.at}`)?.verdict === "accept" })
    ] }) : /* @__PURE__ */ jsx19(Approve, { at: s.at, accepts: s.accepts }),
    s.fold ? /* @__PURE__ */ jsxs13(Fold, { kind: "section", className: "doc-section-fold", children: [
      /* @__PURE__ */ jsx19("summary", { children: s.fold }),
      body
    ] }) : body,
    !short && /* @__PURE__ */ jsx19(Approve, { at: s.at, accepts: s.accepts })
  ] }) });
}
var Header = memo(function Header2({ tools = null }) {
  const doc = useDocument();
  const { summaryTarget: at } = doc;
  const hydrated = useHydrated();
  const { nav } = useContext16(DocumentContext);
  const changes = useContext16(ChangesContext);
  const comparison = useContext16(ComparisonContext);
  const mark = useMark(comparison?.rows.get("top") ?? null, "block");
  const here = useMemo4(() => comparison && { ...comparison, only: false }, [comparison]);
  const spot = useSpot([at != null && `card:at:${at}`], { at: "top" });
  return /* @__PURE__ */ jsxs13("header", { className: `top${mark.className}`, id: "top", children: [
    doc.kicker && /* @__PURE__ */ jsxs13("p", { className: "kicker", children: [
      doc.kindIcon && /* @__PURE__ */ jsx19(Icon, { name: doc.kindIcon, size: 15 }),
      /* @__PURE__ */ jsx19(Refs, { text: doc.kicker })
    ] }),
    /* @__PURE__ */ jsxs13("div", { className: "doc-title-row", children: [
      /* @__PURE__ */ jsx19("h1", { children: doc.titleCode ? /* @__PURE__ */ jsx19("code", { children: doc.title }) : /* @__PURE__ */ jsx19(Refs, { text: doc.title }) }),
      hydrated && /* @__PURE__ */ jsx19(ReturnOffer, { name: doc.titleCode ? doc.title.trim() : doc.pageTitle ?? doc.title }),
      doc.status && /* @__PURE__ */ jsxs13("span", { className: `doc-status${doc.status.draft ? " doc-status-draft" : ""}`, children: [
        /* @__PURE__ */ jsx19(Icon, { name: doc.status.draft ? "draft" : "approved" }),
        doc.status.text
      ] }),
      /* @__PURE__ */ jsx19(LeftToDecide, {}),
      /* @__PURE__ */ jsx19("span", { className: "doc-tools", "data-head-tools": "", children: tools })
    ] }),
    (doc.lines ?? []).map((l, i) => /* @__PURE__ */ jsxs13("p", { className: "doc-line", children: [
      l.label != null && /* @__PURE__ */ jsx19("strong", { children: l.label }),
      l.label != null && l.text ? " " : null,
      l.text != null && /* @__PURE__ */ jsx19(InlineProse, { text: l.text })
    ] }, i)),
    doc.summary && /* @__PURE__ */ jsxs13("div", { className: "summary", ref: spot, ...address(at, COMMENT), "data-target-head": at != null ? "" : void 0, children: [
      /* @__PURE__ */ jsx19(PartHead, { at, how: "head" }),
      /* @__PURE__ */ jsx19("div", { className: "summary-text", children: /* @__PURE__ */ jsx19(Prose, { text: doc.summary }) }),
      at != null && /* @__PURE__ */ jsx19("span", { className: "summary-tags", children: mark.tag })
    ] }),
    mark.box,
    doc.summaryLive && /* @__PURE__ */ jsx19(SummaryLive, {}),
    /* @__PURE__ */ jsx19(ScopeContext.Provider, { value: "top", children: /* @__PURE__ */ jsx19(ComparisonContext.Provider, { value: here, children: /* @__PURE__ */ jsx19(Blocks2, { blocks: doc.topBlocks }) }) }),
    /* @__PURE__ */ jsxs13("p", { className: "counts", "data-progress-after": "", children: [
      doc.counts ?? null,
      doc.countsLink && /* @__PURE__ */ jsxs13(Fragment12, { children: [
        doc.counts ? " · " : null,
        /* @__PURE__ */ jsx19("a", { href: `#${doc.countsLink.dom}`, children: doc.countsLink.text })
      ] })
    ] }),
    !nav && changes?.control
  ] });
});
var Main = memo(function Main2() {
  const changes = useContext16(ChangesContext);
  return /* @__PURE__ */ jsxs13("main", { children: [
    /* @__PURE__ */ jsx19(KeepPlace, {}),
    changes?.strip,
    useDocument().sections.map((s) => /* @__PURE__ */ jsxs13(Fragment11, { children: [
      s.groupHead && /* @__PURE__ */ jsx19(GroupHead, { head: s.groupHead }),
      /* @__PURE__ */ jsx19(Section2, { section: s })
    ] }, s.dom))
  ] });
});
function GroupHead({ head }) {
  const spot = useSpot([`dom:${head.dom}`], { at: head.dom });
  return /* @__PURE__ */ jsx19("h2", { className: "doc-group-head", id: usePlace() === "page" ? head.dom : void 0, ref: spot, children: head.title });
}

// src/doc/App.jsx
import { Fragment as Fragment13, jsx as jsx20, jsxs as jsxs14 } from "react/jsx-runtime";
var KEPT = { storageSync: false, serializer: { parse: String, stringify: String } };
function useKeptChoice(key, choices, hydrated) {
  const [first] = choices;
  const [kept, keep] = useLocalStorageState2(key, KEPT);
  const [chosen, setChosen] = useState8(null);
  if (hydrated && chosen === null) setChosen(choices.includes(kept) ? kept : first);
  const choose = useCallback5((next) => {
    setChosen(next);
    keep(next);
  }, [keep]);
  return [chosen ?? first, choose];
}
var VIEWS2 = ["default", "high", "all"];
var HIDE = ["show", "hide"];
function PageState({ document: document2, children }) {
  const value = useMemo5(() => documentValue(document2), [document2]);
  const [spots] = useState8(createSpots);
  const hydrated = useHydrated();
  const [detail, chooseView] = useKeptChoice("review-view", VIEWS2, hydrated);
  const [approved, chooseApproved] = useKeptChoice("review-approved", HIDE, hydrated);
  const openOnly = approved === "hide";
  const setOpenOnly = useCallback5((on) => chooseApproved(on ? "hide" : "show"), [chooseApproved]);
  const filters = useMemo5(() => ({ openOnly, setOpenOnly, chooseView }), [openOnly, setOpenOnly, chooseView]);
  const view = hydrated && value.nav?.view === "ctl" ? detail : null;
  return /* @__PURE__ */ jsx20(DocumentContext.Provider, { value, children: /* @__PURE__ */ jsx20(SpotsContext.Provider, { value: spots, children: /* @__PURE__ */ jsx20(FiltersContext.Provider, { value: filters, children: /* @__PURE__ */ jsx20(ViewContext.Provider, { value: view, children: /* @__PURE__ */ jsx20(Folds, { view, children }) }) }) }) });
}
function PageTree({ indexHref = null, tools, first = null }) {
  const { nav } = useContext17(DocumentContext);
  const contents = useContents(nav);
  const inMenu = useInMenu();
  const hydrated = useHydrated();
  const view = useContext17(ViewContext);
  const review = useContext17(ReviewContext);
  const changes = useContext17(ChangesContext);
  const list = nav && /* @__PURE__ */ jsx20("nav", { className: "toc-nav", "aria-label": "Contents", children: /* @__PURE__ */ jsx20(Contents, { nav, contents, indexHref: hydrated ? indexHref : null }) });
  const at = nav?.sections.find((s) => s.dom === contents.where.section);
  return /* @__PURE__ */ jsxs14(Fragment13, { children: [
    nav && /* @__PURE__ */ jsx20(Menu, { inMenu, where: at ? `${at.num != null ? `${at.num}. ` : ""}${at.title}` : "", view, first: review ? review.selection.first : first, changes: changes?.tally ? changes : null, children: list }),
    /* @__PURE__ */ jsxs14("div", { className: "page", children: [
      /* @__PURE__ */ jsx20(Header, { tools }),
      /* @__PURE__ */ jsxs14("div", { className: "layout", children: [
        !inMenu && list,
        /* @__PURE__ */ jsx20(Main, {})
      ] })
    ] })
  ] });
}
var App = ({ document: document2 }) => /* @__PURE__ */ jsx20(PageState, { document: document2, children: /* @__PURE__ */ jsx20(PageTree, {}) });
export {
  App,
  PageState,
  PageTree
};

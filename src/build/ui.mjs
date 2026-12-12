// Built by scripts/build.mjs (npm run build). Do not edit.

// src/doc/Sidebar.jsx
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
var VIEWS = [
  ["high", "Review only"],
  ["default", "Default"],
  ["all", "Everything"]
];
function ViewControl({ live, view, choose }) {
  const ref = useRef(null);
  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = VIEWS.findIndex(([v]) => v === view);
    const next = VIEWS[(i + step + VIEWS.length) % VIEWS.length][0];
    choose(next);
    ref.current?.querySelector(`[data-view="${next}"]`)?.focus();
  };
  return /* @__PURE__ */ jsx("div", { className: "view-ctl", role: "radiogroup", "aria-label": "Detail", hidden: !live, ref, onKeyDown, children: VIEWS.map(([v, label]) => /* @__PURE__ */ jsx("button", { type: "button", role: "radio", "aria-checked": String(v === view), tabIndex: live ? v === view ? 0 : -1 : void 0, "data-view": v, onClick: () => choose(v), children: label }, v)) });
}
var Title = ({ item }) => item.code ? /* @__PURE__ */ jsx("code", { children: item.title }) : item.title;
function Section({ s, current, item, open, onToggle }) {
  const head = /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsx("a", { href: `#${s.dom}`, "aria-current": current ? "location" : void 0, children: s.title }),
    s.count != null && /* @__PURE__ */ jsxs(Fragment, { children: [
      " ",
      /* @__PURE__ */ jsx("span", { className: "doc-count", children: String(s.count) })
    ] })
  ] });
  if (!s.items.length) return /* @__PURE__ */ jsx("li", { children: head });
  return /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs("details", { className: "toc-sec", open, onToggle: (e) => onToggle(s.dom, e.currentTarget.open), children: [
    /* @__PURE__ */ jsx("summary", { children: head }),
    /* @__PURE__ */ jsx("ul", { children: s.items.map((it) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsx("a", { href: `#${it.dom}`, "aria-current": it.dom === item ? "true" : void 0, children: /* @__PURE__ */ jsx(Title, { item: it }) }) }, it.dom)) })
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
var savedView = () => {
  try {
    const v = localStorage.getItem("review-view");
    if (v === "high" || v === "default" || v === "all") return v;
  } catch {
  }
  return "default";
};
function Sidebar({ nav, live = false }) {
  const [view, setView] = useState(() => live ? savedView() : "default");
  const [where, setWhere] = useState({ section: null, item: null });
  const [opened, setOpened] = useState({});
  const listRef = useRef(null);
  const choose = (v) => {
    try {
      localStorage.setItem("review-view", v);
    } catch {
    }
    setView(v);
  };
  useLayoutEffect(() => {
    if (!live || nav.view !== "ctl") return;
    document.documentElement.setAttribute("data-view", view);
    for (const n of document.querySelectorAll(".doc-item.rv-open")) n.classList.remove("rv-open");
  }, [live, nav.view, view]);
  useEffect(() => {
    if (!live) return void 0;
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
  }, [live, nav.sections]);
  useEffect(() => {
    const a = listRef.current?.querySelector(".toc-sec ul a[aria-current]");
    const side = a?.closest(".toc-nav");
    if (!a || !side || side.scrollHeight <= side.clientHeight || getComputedStyle(side).position !== "sticky") return;
    const r = a.getBoundingClientRect();
    const b = side.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) side.scrollTop += r.top - b.top - side.clientHeight / 3;
  }, [where.item]);
  useEffect(() => {
    if (where.section) setOpened((o) => o[where.section] ? o : { ...o, [where.section]: true });
  }, [where.section]);
  const onToggle = (dom, isOpen) => setOpened((o) => Boolean(o[dom]) === isOpen ? o : { ...o, [dom]: isOpen });
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    nav.view === "ctl" ? /* @__PURE__ */ jsx(ViewControl, { live, view, choose }) : /* @__PURE__ */ jsx("p", { className: "view-none", children: "No attention ratings yet, so there is no detail filter and every item shows in full." }),
    /* @__PURE__ */ jsx("div", { className: "chg-slot" }),
    /* @__PURE__ */ jsxs("details", { className: "toc", open: true, children: [
      /* @__PURE__ */ jsx("summary", { children: "Contents" }),
      /* @__PURE__ */ jsx("ul", { ref: listRef, children: nav.sections.map((s) => /* @__PURE__ */ jsx(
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
    ] })
  ] });
}

// src/ui/Banner.jsx
import { useEffect as useEffect4, useState as useState3 } from "react";

// src/live/hooks.jsx
import { useEffect as useEffect2, useState as useState2, useSyncExternalStore } from "react";
var use = (live, read) => useSyncExternalStore(live.subscribe, () => read(live));
var useConnection = (live) => use(live, (l) => l.connection());
var useNotice = (live) => use(live, (l) => l.notice());
var useServerState = (live) => use(live, (l) => l.state());
var useUnreadable = (live) => use(live, (l) => l.unreadable());
function useNow(on, ms = 1e3) {
  const [now, setNow] = useState2(() => Date.now());
  useEffect2(() => {
    if (!on) return void 0;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [on, ms]);
  return on ? now : Date.now();
}

// src/live/TopBars.jsx
import { useEffect as useEffect3, useLayoutEffect as useLayoutEffect2, useRef as useRef2 } from "react";
import { jsx as jsx2 } from "react/jsx-runtime";
function fit(nodes) {
  const root = document.documentElement;
  const heights = nodes.map((n) => n && !n.hidden ? n.offsetHeight : 0);
  const h = heights.reduce((a, b) => a + b, 0);
  root.classList.toggle("rv-conn-on", h > 0);
  for (const [name, v] of [["--banner-h", heights[0] || 0], ["--conn-h", h]]) {
    if (h) root.style.setProperty(name, `${v}px`);
    else root.style.removeProperty(name);
  }
}
function TopBars({ bars }) {
  const nodes = useRef2([]);
  const shown = useRef2(/* @__PURE__ */ new Set());
  for (const b of bars) if (b.show) shown.current.add(b.key);
  const refit = () => fit(bars.map((_, i) => nodes.current[i]));
  const latest = useRef2(refit);
  latest.current = refit;
  useLayoutEffect2(refit);
  useEffect3(() => {
    if (typeof ResizeObserver !== "function") return void 0;
    const sizes = new ResizeObserver(() => latest.current());
    for (const n of nodes.current) if (n) sizes.observe(n);
    return () => sizes.disconnect();
  });
  return bars.map(
    (b, i) => shown.current.has(b.key) ? /* @__PURE__ */ jsx2("div", { ref: (n) => {
      nodes.current[i] = n;
    }, className: b.className, role: b.role, hidden: !b.show, children: b.children }, b.key) : null
  );
}

// src/live/UpdateNotice.jsx
import { Fragment as Fragment2, jsx as jsx3, jsxs as jsxs2 } from "react/jsx-runtime";
function UpdateNotice({ text, actions }) {
  return /* @__PURE__ */ jsxs2(Fragment2, { children: [
    /* @__PURE__ */ jsx3("span", { className: "rv-update-msg", children: text }),
    actions.map((a) => /* @__PURE__ */ jsx3("button", { type: "button", className: `rv-btn${a.className ? ` ${a.className}` : ""}`, hidden: a.hidden, "aria-label": a.ariaLabel, onClick: a.onClick, children: a.label }, a.label))
  ] });
}

// src/live/connection.mjs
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
var noticeShows = (n) => Boolean(n && !n.dismissed && (n.content || n.build));

// src/ui/words.mjs
var wordsOf = (cfg) => {
  const w = cfg && cfg.words || {};
  return { agent: w.agent || "planner", work: w.work || "plan" };
};
var EXPIRED = "This link no longer works: the review server now uses a new one";
var connectionText = (words) => ({
  reconnected: "Reconnected",
  expired: `${EXPIRED}. Ask the ${words.agent} for it.`,
  error: "The review server reports an error. Nothing you enter is being saved. Retrying…",
  lost: "Lost contact with the review server. Nothing you enter is being saved. Reconnecting…",
  since: (ago2) => ` (lost ${ago2} ago)`
});
var banner = (s, now, words) => bannerText(s, now, connectionText(words));
function noticeText(n, words) {
  if (!noticeShows(n)) return null;
  return n.content ? `The ${words.work} has changed.${n.detail ? ` ${n.detail}` : ""}` : "The page has been updated. What you have typed is kept when you reload.";
}
function revisionBanner(r, words) {
  if (!r) return null;
  if (r.status === "holding") return { role: "status", text: `The ${words.agent} is revising the ${words.work}. You are seeing the version from before the revision.`, tone: "info" };
  if (r.status === "unfinished") return { role: "status", text: `The ${words.agent}'s revision didn't finish cleanly${r.reason ? ` (${r.reason})` : ""}. You are seeing the files as they are now, which may be half-revised.`, tone: "bad" };
  return null;
}
function bannerWith(s, now, r, words) {
  const a = banner(s, now, words);
  const b = revisionBanner(r, words);
  if (!a || !b) return a || b;
  return { role: a.role === "alert" || b.role === "alert" ? "alert" : "status", text: `${a.text} ${b.text}`, tone: a.tone === "ok" ? b.tone : a.tone };
}

// src/ui/Banner.jsx
import { jsx as jsx4 } from "react/jsx-runtime";
function useChangesSource(live, notice) {
  const [source, setSource] = useState3(void 0);
  useEffect4(() => {
    if (!notice.content || notice.dismissed || source !== void 0) return;
    setSource(null);
    live.get("/api/changes/sources").then((r) => r.ok ? r.json() : {}).then((s) => {
      const first = s && s.sources && s.sources[0];
      setSource(first && typeof first.id === "string" ? first.id : false);
    }, () => setSource(void 0));
  }, [notice]);
  return source;
}
function ReviewBars({ live }) {
  const words = wordsOf(window.REVIEW_SERVER);
  const conn = useConnection(live);
  const state = useServerState(live);
  const revision = useUnreadable(live) ? null : state && state.revision || null;
  const losing = conn.status !== "connected" && conn.status !== "expired";
  const now = useNow(losing);
  const b = bannerWith(conn, now, revision, words);
  const notice = useNotice(live);
  const text = noticeText(notice, words);
  const source = useChangesSource(live, notice);
  const bars = [
    { key: "banner", show: Boolean(b), className: b ? `rv-conn rv-conn-${b.tone}` : "rv-conn", role: b ? b.role : "status", children: b ? b.text : "" },
    {
      key: "notice",
      show: Boolean(text),
      className: "rv-update",
      role: "status",
      children: /* @__PURE__ */ jsx4(
        UpdateNotice,
        {
          text: text || "",
          actions: [
            { label: "Reload", onClick: () => live.reload() },
            { label: "Reload and show changes", className: "rv-update-changes", hidden: !(notice.content && source), onClick: () => live.reload({ changes: source }) },
            { label: "Dismiss", ariaLabel: "Dismiss this notice", onClick: () => live.dismiss() }
          ]
        }
      )
    }
  ];
  return /* @__PURE__ */ jsx4(TopBars, { bars });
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
  ".rv-rs-btn, .rv-rs-open { font: inherit; font-size: 0.85rem; padding: 0.15rem 0.7rem; cursor: pointer; }",
  ".rv-rs-main { font-weight: 600; }",
  ".rv-rs-name { font: inherit; }",
  ".rv-rs-float { position: fixed; left: 8px; bottom: 8px; z-index: 4; }"
].join("\n");
var CHANGES_CSS = [
  ":root { --chg-add: #1d6b35; --chg-mod: #7a4d00; --chg-del: #a3261e; --chg-add-bg: #e3f3e7; --chg-del-bg: #fbe5e3; }",
  "@media (prefers-color-scheme: dark) { :root { --chg-add: #74d08f; --chg-mod: #f0c060; --chg-del: #ff8f85; --chg-add-bg: #17331f; --chg-del-bg: #3a1a18; } }",
  ".chg-ctl { border: 1px solid var(--rule); border-radius: 6px; padding: 0.4rem 0.5rem; margin: 0.6rem 0; font-size: 0.8rem; display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }",
  ".chg-ctl label { font-weight: 600; }",
  ".chg-ctl select, .chg-ctl input, .chg-ctl button { font: inherit; color: var(--fg); background: var(--surface); border: 1px solid var(--rule); border-radius: 3px; padding: 0.2rem 0.35rem; max-width: 100%; }",
  ".chg-ctl select { flex: 1 1 8rem; min-width: 0; }",
  ".chg-ctl input { flex: 1 1 7rem; min-width: 0; font-family: var(--mono); }",
  '.chg-ctl button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--bg); }',
  ".chg-ctl .chg-note { flex-basis: 100%; color: var(--muted); margin: 0; }",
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
  "ins.chg-ins { background: var(--chg-add-bg); color: var(--chg-add); text-decoration: none; }",
  "del.chg-del { background: var(--chg-del-bg); color: var(--chg-del); }",
  "html.chg-only main .doc-item:not(.chg), html.chg-only main .doc-section:not(.chg-has) { display: none; }",
  "@media (pointer: coarse), (max-width: 700px) {",
  "  .chg-ctl select, .chg-ctl input, .chg-ctl button { min-height: 44px; font-size: 16px; }",
  '  button.chg-tag::after { content: ""; position: absolute; inset: -0.7rem -0.35rem; }',
  "}"
].join("\n");
var ATTENTION_CSS = [
  ".rv-att-pill { font: inherit; font-size: 0.75rem; line-height: 1.4; padding: 0 0.5em; margin-right: 0.5em; border-radius: 1em; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; opacity: 0.85; vertical-align: middle; }",
  '.rv-att-pill[data-level="review"] { font-weight: 600; opacity: 1; }',
  '.rv-att-pill[data-level="skip"] { opacity: 0.6; }',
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
var CSS = [MOUNT_CSS, BARS_CSS, GIT_REFS_CSS, REVIEWER_SETTINGS_CSS, CHANGES_CSS, ATTENTION_CSS].join("\n");

// src/ui/Attention.jsx
import { Fragment as Fragment3, useEffect as useEffect6, useLayoutEffect as useLayoutEffect4, useRef as useRef4, useState as useState5 } from "react";
import { createPortal as createPortal2, flushSync as flushSync2 } from "react-dom";

// src/ui/GitRefs.jsx
import { createContext, useContext, useEffect as useEffect5, useLayoutEffect as useLayoutEffect3, useRef as useRef3, useState as useState4, useSyncExternalStore as useSyncExternalStore2 } from "react";
import { createPortal, flushSync } from "react-dom";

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

// src/ui/GitRefs.jsx
import { jsx as jsx5, jsxs as jsxs3 } from "react/jsx-runtime";
var CommitsContext = createContext(null);
var NEVER = () => () => {
};
function useCommits(commits) {
  useSyncExternalStore2(commits ? commits.subscribe : NEVER, commits ? commits.version : () => 0);
  return commits;
}
function Refs({ text, compared = false, control = false }) {
  const commits = useCommits(useContext(CommitsContext));
  const refs = commits ? refsIn(text, compared).join(",") : "";
  useEffect5(() => {
    if (refs) commits.lookUp(refs.split(","));
  }, [commits, refs]);
  if (!commits || !refs) return text;
  return segments(text, compared, commits.commitOf).map((p, i) => typeof p === "string" ? p : /* @__PURE__ */ jsx5("span", { className: "git-ref", "data-git-ref": p.ref, tabIndex: control ? void 0 : 0, children: p.ref }, i));
}
var OWNED = "[data-rv-root], [data-rv-mount], [data-island]";
var SKIP = `script, style, textarea, input, select, svg, [contenteditable], ${OWNED}, .rv-conn, .rv-update, .toc-nav, .git-ref, .git-ref-pop`;

// src/ui/Attention.jsx
import { Fragment as Fragment4, jsx as jsx6, jsxs as jsxs4 } from "react/jsx-runtime";
var LABEL = { review: "Review", maybe: "Maybe", skip: "Skip" };
var FACTORS = [
  { key: "decided", name: "Already decided", values: ["yes", "partly", "no"] },
  { key: "uncertainty", name: "Agent uncertainty", values: ["high", "medium", "low"] },
  { key: "impact", name: "Impact", values: ["high", "medium", "low"] },
  { key: "leverage", name: "Reviewer leverage", values: ["high", "medium", "low"] }
];
var TARGET = "[data-accepts][data-target]";
var skip = (node) => node.closest("[data-preview], template, [data-copy]");
var targetsFor = (id) => [...document.querySelectorAll(TARGET)].filter((n) => n.getAttribute("data-target") === id && !skip(n));
function headOf(node) {
  if (node.hasAttribute("data-target-head")) return node;
  return node.querySelector(":scope > [data-target-head]") || node;
}
function routeText(route) {
  if (!route || route === "reviewer") return "Reviewer";
  return route.indexOf("specialist:") === 0 ? `Specialist: ${route.slice(11)}` : route;
}
var levelText = (level) => LABEL[level] || level;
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
function findQuestion(att, questions, id) {
  const v = att && att.items[id];
  const ids = [id];
  if (v) {
    for (const k of Object.keys(att.items)) if (att.items[k].ref === v.ref && ids.indexOf(k) < 0) ids.push(k);
  }
  let found = null;
  for (const q of questions) if (q && q.kind === "find-decision" && ids.indexOf(qTarget(q)) >= 0) found = q;
  return found;
}
function makeHost(tag = "span") {
  const n = document.createElement(tag);
  n.setAttribute("data-rv-mount", "");
  return n;
}
function dressMark(m, items) {
  const t = m.closest(TARGET);
  if (!t || skip(m)) return;
  m.style.display = items[t.getAttribute("data-target")] ? "none" : "";
  if (m.tagName === "BUTTON") return;
  const b = document.createElement("button");
  b.setAttribute("type", "button");
  b.setAttribute("aria-haspopup", "dialog");
  b.setAttribute("aria-expanded", "false");
  b.setAttribute("title", `Attention: ${m.textContent}. Click for why.`);
  for (const a of m.attributes) b.setAttribute(a.name, a.value);
  b.classList.add("rv-att-mark");
  b.textContent = m.textContent;
  m.parentNode.replaceChild(b, m);
}
function Pill({ level }) {
  return /* @__PURE__ */ jsx6("button", { type: "button", className: "rv-att-pill", "aria-haspopup": "dialog", "data-level": level || "", title: `Attention: ${levelText(level)}. Click for why.`, children: levelText(level) || "?" });
}
function Factor({ f, id, v, editable, finding, act }) {
  const [status, setStatus] = useState5("");
  const corr = v.corrections || {};
  const rated = v.factors[f.key] || {};
  let now = corr[f.key] || rated.value;
  if (f.key === "decided" && finding && !v.decision) now = "yes";
  const value = editable ? /* @__PURE__ */ jsx6(
    "select",
    {
      "aria-label": f.name,
      defaultValue: now,
      onChange: (e) => {
        const x = e.target.value;
        if (f.key === "decided" && x === "yes" && rated.value !== "yes" && !v.decision) act.startFinding(id, setStatus);
        else act.correct(id, f.key, x, setStatus);
      },
      children: f.values.map((x) => /* @__PURE__ */ jsx6("option", { value: x, children: x + (x === rated.value && corr[f.key] ? " (rater)" : "") }, x))
    }
  ) : /* @__PURE__ */ jsx6("span", { className: "rv-att-value", children: now || "?" });
  const d = v.decision;
  return /* @__PURE__ */ jsxs4(Fragment4, { children: [
    /* @__PURE__ */ jsx6("dt", { children: f.name }),
    /* @__PURE__ */ jsxs4("dd", { children: [
      value,
      corr[f.key] ? /* @__PURE__ */ jsx6("span", { className: "rv-att-was", children: ` corrected from ${rated.value}` }) : null,
      /* @__PURE__ */ jsx6("span", { className: "rv-att-status", "aria-live": "polite", children: status }),
      rated.why ? /* @__PURE__ */ jsx6("div", { className: "rv-att-why", children: /* @__PURE__ */ jsx6(Refs, { text: rated.why }) }) : null,
      f.key === "decided" && d ? /* @__PURE__ */ jsxs4(Fragment4, { children: [
        /* @__PURE__ */ jsx6("div", { className: "rv-att-why", children: `You decided it${d.how === "typed" ? ", in your words here" : ""}${d.date ? `, ${d.date}` : ""}:` }),
        /* @__PURE__ */ jsx6("blockquote", { className: "rv-att-quote", children: /* @__PURE__ */ jsx6(Refs, { text: d.quote }) })
      ] }) : f.key === "decided" && rated.origin ? /* @__PURE__ */ jsxs4(Fragment4, { children: [
        /* @__PURE__ */ jsx6("div", { className: "rv-att-why", children: /* @__PURE__ */ jsx6(Refs, { text: `Origin: ${rated.origin}${rated.on ? `, on ${rated.on}` : ""}${rated.date ? `, ${rated.date}` : ""}` }) }),
        rated.quote ? /* @__PURE__ */ jsx6("blockquote", { className: "rv-att-quote", children: /* @__PURE__ */ jsx6(Refs, { text: rated.quote }) }) : null
      ] }) : null
    ] })
  ] });
}
function FindPanel({ id, q, act }) {
  const [status, setStatus] = useState5("");
  const hint = useRef4(null);
  const typed = useRef4(null);
  const p = q && q.proposalView;
  const reply = (html) => /* @__PURE__ */ jsx6("div", { className: "rv-att-reply", dangerouslySetInnerHTML: { __html: html || "" } });
  const statusEl = /* @__PURE__ */ jsx6("span", { className: "rv-att-status", "aria-live": "polite", children: status });
  let found = null;
  if (!q) {
    found = /* @__PURE__ */ jsx6("p", { children: "Asking where you said it…" });
  } else if (q.status !== "answered") {
    found = /* @__PURE__ */ jsx6("p", { children: q.wakeFailed ? "Nobody could look for it: the answerer failed. Type the decision below instead." : q.answering ? "Looking for where you said it…" : "Asked where you said it; waiting for an answer." });
  } else if (p && p.status === "open") {
    return /* @__PURE__ */ jsxs4("section", { className: "rv-att-find", "aria-label": "Where you decided it", children: [
      /* @__PURE__ */ jsx6("p", { className: "rv-att-find-head", children: "You say you already decided this." }),
      q.replyHtml ? reply(q.replyHtml) : null,
      /* @__PURE__ */ jsx6("p", { children: `Found what may be your words${p.fields.date ? `, from ${p.fields.date}` : ""}:` }),
      /* @__PURE__ */ jsx6("blockquote", { className: "rv-att-quote", children: /* @__PURE__ */ jsx6(Refs, { text: p.fields.quote }) }),
      /* @__PURE__ */ jsxs4("p", { children: [
        /* @__PURE__ */ jsx6("button", { type: "button", className: "rv-att-btn rv-att-main", onClick: () => act.useQuote(id, q, "use", setStatus), children: "That’s it" }),
        " ",
        /* @__PURE__ */ jsx6("button", { type: "button", className: "rv-att-btn", onClick: () => act.useQuote(id, q, "dismiss", setStatus), children: "Not this" }),
        statusEl
      ] })
    ] });
  } else {
    found = /* @__PURE__ */ jsxs4(Fragment4, { children: [
      reply(q.replyHtml),
      /* @__PURE__ */ jsxs4("p", { children: [
        /* @__PURE__ */ jsx6("input", { ref: hint, type: "text", className: "rv-att-input", "aria-label": "Where you think you said it", placeholder: "Where you think you said it" }),
        " ",
        /* @__PURE__ */ jsx6("button", { type: "button", className: "rv-att-btn", onClick: () => {
          const h = hint.current.value.trim();
          if (h) act.find(id, h, setStatus);
        }, children: "Look there" })
      ] })
    ] });
  }
  return /* @__PURE__ */ jsxs4("section", { className: "rv-att-find", "aria-label": "Where you decided it", children: [
    /* @__PURE__ */ jsx6("p", { className: "rv-att-find-head", children: "You say you already decided this." }),
    found,
    /* @__PURE__ */ jsx6("textarea", { ref: typed, className: "rv-att-input", rows: 2, "aria-label": "The decision, in your words", placeholder: "Or type the decision, in your words" }),
    /* @__PURE__ */ jsxs4("p", { children: [
      /* @__PURE__ */ jsx6("button", { type: "button", className: "rv-att-btn", onClick: () => {
        const t = typed.current.value.trim();
        if (t) act.say(id, t, setStatus);
      }, children: "Save as decided" }),
      " ",
      /* @__PURE__ */ jsx6("button", { type: "button", className: "rv-att-btn", onClick: () => act.neverMind(id, q), children: "Never mind: it wasn’t decided" }),
      statusEl
    ] })
  ] });
}
function PopBody({ id, mark, att, questions, finding, putAside, act }) {
  const v = att && att.items[id];
  const why = mark ? `Marked ${mark} by whoever wrote it; the rater hasn’t rated it.` : "";
  const markLine = mark ? /* @__PURE__ */ jsx6("p", { className: "rv-att-sr", children: v ? `${why} It is about ${id.slice(id.lastIndexOf(".") + 1).replace(/^on:/, "")}, rated below. Correcting a factor re-rates that.` : `${why} Nothing it is about has been rated, so there are no factors to show.` }) : null;
  if (!v) return markLine;
  const ss = v.specialistState;
  const editable = att.canCorrect ? att.correctable || [] : [];
  const fq = findQuestion(att, questions, id);
  return /* @__PURE__ */ jsxs4(Fragment4, { children: [
    markLine,
    /* @__PURE__ */ jsxs4("p", { className: "rv-att-head", children: [
      /* @__PURE__ */ jsx6("strong", { children: levelText(v.level) }),
      " ",
      /* @__PURE__ */ jsx6("span", { className: "rv-att-route", children: ss && ss.state === "needs-approval" ? "Needs your approval" : routeText(v.route) }),
      v.rated && v.rated.level !== v.level ? /* @__PURE__ */ jsx6("span", { className: "rv-att-was", children: ` rated ${levelText(v.rated.level)} before your corrections` }) : null
    ] }),
    ss ? /* @__PURE__ */ jsxs4(Fragment4, { children: [
      /* @__PURE__ */ jsx6("p", { className: "rv-att-sr", "data-specialist-state": ss.state, children: specialistText(ss) }),
      ss.decision ? /* @__PURE__ */ jsx6("p", { className: "rv-att-sr", children: /* @__PURE__ */ jsx6(Refs, { text: `Their decision: ${ss.decision}` }) }) : null,
      ss.why ? /* @__PURE__ */ jsx6("p", { className: "rv-att-sr rv-att-why", children: /* @__PURE__ */ jsx6(Refs, { text: ss.why }) }) : null
    ] }) : null,
    /* @__PURE__ */ jsx6("dl", { className: "rv-att-factors", children: FACTORS.map((f) => /* @__PURE__ */ jsx6(Fragment3, { children: /* @__PURE__ */ jsx6(Factor, { f, id, v, editable: editable.indexOf(f.key) >= 0, finding: finding[id], act }) }, f.key)) }),
    !v.decision && (finding[id] || fq && !putAside[fq.id]) ? /* @__PURE__ */ jsx6(FindPanel, { id, q: fq, act }) : null,
    !att.canCorrect ? /* @__PURE__ */ jsx6("p", { className: "rv-att-note", children: "Read-only: correcting a factor needs the attention-rater skill, which this server could not load." }) : null
  ] });
}
function Attention({ live }) {
  const state = useServerState(live);
  const att = state && state.attention || null;
  const questions = state && state.questions || [];
  const items = att && att.items || {};
  const [tick, setTick] = useState5(0);
  const [pills, setPills] = useState5([]);
  const [open, setOpenState] = useState5(null);
  const [draws, setDraws] = useState5(0);
  const openRef = useRef4(null);
  const popRef = useRef4(null);
  const finding = useRef4({});
  const putAside = useRef4({});
  const hosts = useRef4(/* @__PURE__ */ new Map());
  const keys = useRef4(/* @__PURE__ */ new WeakMap());
  const counter = useRef4(0);
  const [popHost] = useState5(() => makeHost("div"));
  const latest = useRef4(null);
  latest.current = { att, items };
  const setOpen = (o, sync) => {
    openRef.current = o;
    if (sync) flushSync2(() => {
      setOpenState(o);
      setDraws((n) => n + 1);
    });
    else {
      setOpenState(o);
      setDraws((n) => n + 1);
    }
  };
  const redraw = () => setDraws((n) => n + 1);
  function close(sync = true) {
    const o = openRef.current;
    if (o) o.pill.setAttribute("aria-expanded", "false");
    if (o) setOpen(null, sync);
  }
  function toggle(id, pill, mark) {
    if (openRef.current && openRef.current.pill === pill) return close();
    close();
    pill.setAttribute("aria-expanded", "true");
    return setOpen({ id, pill, mark }, true);
  }
  useLayoutEffect4(() => {
    const mine = new Set(hosts.current.values());
    for (const p of document.querySelectorAll(".rv-att-pill")) {
      const host = p.closest("[data-att-host]");
      if (host && mine.has(host)) continue;
      const t = p.closest(TARGET);
      if (!t || !items[t.getAttribute("data-target")]) (host || p).remove();
    }
    const used = /* @__PURE__ */ new Set();
    const next = [];
    for (const id of Object.keys(items)) {
      for (const node of targetsFor(id)) {
        const page = items[id].page;
        if (page) node.setAttribute("data-attention", page);
        else node.removeAttribute("data-attention");
        const head = headOf(node);
        let host = hosts.current.get(head);
        if (!host || host.parentNode !== head) {
          for (const old of head.querySelectorAll(":scope > [data-att-host], :scope > .rv-att-pill")) old.remove();
          host = makeHost();
          host.setAttribute("data-att-host", "");
          head.insertBefore(host, head.firstChild);
          hosts.current.set(head, host);
        }
        if (used.has(host)) continue;
        used.add(host);
        if (!keys.current.has(host)) keys.current.set(host, `pill${counter.current += 1}`);
        next.push({ host, level: items[id].level, key: keys.current.get(host) });
      }
    }
    for (const [head, host] of hosts.current) {
      if (!used.has(host)) {
        host.remove();
        hosts.current.delete(head);
      }
    }
    for (const m of document.querySelectorAll("[data-level-mark]")) dressMark(m, items);
    setPills(next);
  }, [state, tick]);
  const first = useRef4(true);
  useLayoutEffect4(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const o = openRef.current;
    if (!o) return;
    if (items[o.id] || o.mark) redraw();
    else close(false);
  }, [state]);
  useLayoutEffect4(() => {
    if (!open || !popRef.current) return;
    const pop = popRef.current;
    const r = open.pill.getBoundingClientRect();
    pop.style.top = `${window.scrollY + r.bottom + 6}px`;
    pop.style.left = `${Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - pop.offsetWidth - 8))}px`;
  }, [open]);
  useEffect6(() => {
    document.body.appendChild(popHost);
    const onPill = (e) => {
      const b = e.target.closest && e.target.closest(".rv-att-pill, .rv-att-mark");
      const t = b && b.closest(TARGET);
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      if (b.classList.contains("rv-att-mark")) toggle(t.getAttribute("data-about") || t.getAttribute("data-target"), b, b.textContent);
      else toggle(t.getAttribute("data-target"), b);
    };
    const onClick = (e) => {
      if (openRef.current && !(popRef.current && popRef.current.contains(e.target))) close();
    };
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("click", onPill, true);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onPill, true);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      popHost.remove();
    };
  }, []);
  const act = {
    correct(id, factor, value, setStatus) {
      setStatus(" Saving…");
      live.api("POST", "/api/factors", { target: id, factor, value }).then((r) => {
        const v = latest.current.att && latest.current.att.items[id];
        if (v) {
          v.level = r.attention.level;
          v.page = r.attention.page;
          v.route = r.attention.route;
          v.step = r.attention.step;
          v.corrections = r.entry && r.entry.factors || null;
        }
        setTick((n) => n + 1);
        if (openRef.current && openRef.current.id === id) redraw();
      }, (err) => setStatus(` Not saved: ${err.message}`));
    },
    find(id, hint, setStatus) {
      if (setStatus) setStatus(" Asking…");
      return live.api("POST", "/api/decided", { target: id, action: "find", text: hint || "" }).then(() => {
        if (setStatus) setStatus("");
      }, (err) => {
        if (setStatus) setStatus(` Not asked: ${err.message}`);
      });
    },
    startFinding(id, setStatus) {
      finding.current[id] = true;
      const { att: a } = latest.current;
      if (!findQuestion(a, questions, id)) act.find(id, "", setStatus);
      redraw();
    },
    say(id, text, setStatus) {
      setStatus(" Saving…");
      live.api("POST", "/api/decided", { target: id, action: "say", text }).then(() => {
        delete finding.current[id];
        setStatus("");
      }, (err) => setStatus(` Not saved: ${err.message}`));
    },
    useQuote(id, q, action, setStatus) {
      setStatus(action === "use" ? " Saving…" : "");
      live.api("POST", "/api/proposal", { question: q.id, action, fp: q.proposalView.fp }).then(() => {
        if (action === "use") delete finding.current[id];
        setStatus("");
      }, (err) => setStatus(` Not saved: ${err.message}`));
    },
    neverMind(id, q) {
      delete finding.current[id];
      if (q) putAside.current[q.id] = true;
      redraw();
    }
  };
  return /* @__PURE__ */ jsxs4(Fragment4, { children: [
    pills.map((p) => createPortal2(/* @__PURE__ */ jsx6(Pill, { level: p.level }), p.host, p.key)),
    open ? createPortal2(
      /* @__PURE__ */ jsx6("div", { className: "rv-att-pop", role: "dialog", "aria-label": "Why this level", ref: popRef, children: /* @__PURE__ */ jsx6(PopBody, { id: open.id, mark: open.mark, att, questions, finding: finding.current, putAside: putAside.current, act }, draws) }),
      popHost
    ) : null
  ] });
}
export {
  Attention,
  CSS,
  ReviewBars,
  Sidebar,
  TopBars,
  UpdateNotice
};

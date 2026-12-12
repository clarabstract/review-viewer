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
var CSS = [MOUNT_CSS, BARS_CSS, GIT_REFS_CSS, REVIEWER_SETTINGS_CSS, CHANGES_CSS].join("\n");
export {
  CSS,
  ReviewBars,
  Sidebar,
  TopBars,
  UpdateNotice
};

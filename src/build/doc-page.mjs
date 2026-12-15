// Built by scripts/build.mjs (npm run build). Do not edit.

// src/doc/Page.jsx
import { Fragment as Fragment5 } from "react";

// src/doc/Prose.jsx
import { jsx } from "react/jsx-runtime";
var PARTS = /(`[^`]*`|\{[^{}]+\})/;
function Inline({ text, links }) {
  return String(text ?? "").replace(/\s*\n\s*/g, " ").split(PARTS).map((part, i) => {
    if (/^`[^`]*`$/.test(part)) {
      const name = part.slice(1, -1);
      const to = links?.get(name);
      return to ? /* @__PURE__ */ jsx("a", { className: "ref", href: `#${to.dom}`, children: /* @__PURE__ */ jsx("code", { children: name }) }, i) : /* @__PURE__ */ jsx("code", { children: name }, i);
    }
    const ref = /^\{([^{}]+)\}$/.exec(part);
    if (ref && (links?.has(ref[1]) || !/\s/.test(ref[1]))) {
      const to = links?.get(ref[1]);
      return to ? /* @__PURE__ */ jsx("a", { className: "ref", href: `#${to.dom}`, children: /* @__PURE__ */ jsx("code", { children: to.label ?? ref[1] }) }, i) : /* @__PURE__ */ jsx("code", { children: ref[1] }, i);
    }
    return part;
  });
}
var paragraphsOf = (text) => String(text ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
function Prose({ text, links }) {
  return paragraphsOf(text).map((p, i) => /* @__PURE__ */ jsx("p", { children: /* @__PURE__ */ jsx(Inline, { text: p, links }) }, i));
}
function InlineProse({ text, links }) {
  return /* @__PURE__ */ jsx(Inline, { text: paragraphsOf(text).join(" "), links });
}

// src/doc/Sidebar.jsx
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Fragment as Fragment2, jsx as jsx2, jsxs } from "react/jsx-runtime";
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
  return /* @__PURE__ */ jsx2("div", { className: "view-ctl", role: "radiogroup", "aria-label": "Detail", hidden: !live, ref, onKeyDown, children: VIEWS.map(([v, label]) => /* @__PURE__ */ jsx2("button", { type: "button", role: "radio", "aria-checked": String(v === view), tabIndex: live ? v === view ? 0 : -1 : void 0, "data-view": v, onClick: () => choose(v), children: label }, v)) });
}
var Title = ({ item }) => item.code ? /* @__PURE__ */ jsx2("code", { children: item.title }) : item.title;
function Section({ s, current, item, open, onToggle }) {
  const head = /* @__PURE__ */ jsxs(Fragment2, { children: [
    /* @__PURE__ */ jsxs("a", { href: `#${s.dom}`, "aria-current": current ? "location" : void 0, children: [
      s.num != null && /* @__PURE__ */ jsxs(Fragment2, { children: [
        /* @__PURE__ */ jsxs("span", { className: "num", children: [
          s.num,
          "."
        ] }),
        " "
      ] }),
      s.title
    ] }),
    s.count != null && /* @__PURE__ */ jsxs(Fragment2, { children: [
      " ",
      /* @__PURE__ */ jsx2("span", { className: "doc-count", children: String(s.count) })
    ] })
  ] });
  if (!s.items.length) return /* @__PURE__ */ jsx2("li", { children: head });
  return /* @__PURE__ */ jsx2("li", { children: /* @__PURE__ */ jsxs("details", { className: "toc-sec", open, onToggle: (e) => onToggle(s.dom, e.currentTarget.open), children: [
    /* @__PURE__ */ jsx2("summary", { children: head }),
    /* @__PURE__ */ jsx2("ul", { children: s.items.map((it) => /* @__PURE__ */ jsx2("li", { children: /* @__PURE__ */ jsx2("a", { href: `#${it.dom}`, "aria-current": it.dom === item ? "true" : void 0, children: /* @__PURE__ */ jsx2(Title, { item: it }) }) }, it.dom)) })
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
function Sidebar({ nav, live = false, indexHref = null }) {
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
    for (const d of document.querySelectorAll("details[data-body]")) d.open = d.getAttribute("data-body") === "high" || view === "all";
    for (const d of document.querySelectorAll('details[data-fold="low"]')) d.open = view === "all";
    for (const d of document.querySelectorAll('details[data-fold="normal"]')) d.open = view !== "high";
    for (const d of document.querySelectorAll("main details.doc-marker, main details.doc-fold, main details.doc-section-fold")) {
      if (!d.hasAttribute("data-drawn-open")) d.setAttribute("data-drawn-open", String(d.open));
      d.open = view === "all" || d.getAttribute("data-drawn-open") === "true";
    }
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
  return /* @__PURE__ */ jsxs(Fragment2, { children: [
    indexHref && /* @__PURE__ */ jsx2("p", { className: "toc-index", children: /* @__PURE__ */ jsx2("a", { href: indexHref, children: "← All reviews" }) }),
    nav.view === "ctl" ? /* @__PURE__ */ jsxs(Fragment2, { children: [
      /* @__PURE__ */ jsx2(ViewControl, { live, view, choose }),
      /* @__PURE__ */ jsx2("p", { className: "view-hint", hidden: !live, children: HIDES[view] })
    ] }) : /* @__PURE__ */ jsx2("p", { className: "view-none", children: "No attention ratings yet, so there is no detail filter and every item shows in full." }),
    /* @__PURE__ */ jsx2("div", { className: "chg-slot" }),
    /* @__PURE__ */ jsxs("details", { className: "toc", open: true, ref: listRef, children: [
      /* @__PURE__ */ jsx2("summary", { children: "Contents" }),
      runsOf(nav.sections).map((run, i) => /* @__PURE__ */ jsxs(Fragment, { children: [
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

// src/doc/Gherkin.jsx
import { Fragment as Fragment3 } from "react";
import { Fragment as Fragment4, jsx as jsx3, jsxs as jsxs2 } from "react/jsx-runtime";
var countCases = (items) => (items ?? []).reduce((n, it) => n + (it.kind === "rule" ? countCases(it.items) : 1), 0);
var Paragraphs = ({ text }) => paragraphsOf(text).map((p, i) => /* @__PURE__ */ jsx3("p", { children: p.replace(/\s*\n\s*/g, " ") }, i));
function Tags({ tags }) {
  if (!(tags ?? []).length) return null;
  return /* @__PURE__ */ jsx3("p", { className: "gk-tags", children: tags.map((t, i) => /* @__PURE__ */ jsxs2(Fragment3, { children: [
    i > 0 && " ",
    /* @__PURE__ */ jsx3("code", { children: t })
  ] }, i)) });
}
function Steps({ steps }) {
  return /* @__PURE__ */ jsx3("ol", { className: "gk-steps", children: (steps ?? []).map((s, i) => /* @__PURE__ */ jsxs2("li", { children: [
    /* @__PURE__ */ jsx3("span", { className: "gk-kw", children: s.keyword }),
    " ",
    s.text,
    s.table && /* @__PURE__ */ jsx3("table", { className: "gk-table", children: /* @__PURE__ */ jsx3("tbody", { children: s.table.map((r, j) => /* @__PURE__ */ jsx3("tr", { children: r.map((c, k) => /* @__PURE__ */ jsx3("td", { children: c }, k)) }, j)) }) }),
    s.docString !== void 0 && /* @__PURE__ */ jsx3("pre", { children: s.docString })
  ] }, i)) });
}
function Background({ steps }) {
  return /* @__PURE__ */ jsxs2("div", { className: "gk-background", children: [
    /* @__PURE__ */ jsx3("h6", { children: "Background" }),
    /* @__PURE__ */ jsx3(Steps, { steps })
  ] });
}
function Examples({ ex }) {
  const about = (ex.tags ?? []).length > 0 || Boolean(ex.description);
  return /* @__PURE__ */ jsxs2(Fragment4, { children: [
    about && /* @__PURE__ */ jsxs2("div", { className: "gk-examples-about", children: [
      /* @__PURE__ */ jsx3(Tags, { tags: ex.tags }),
      ex.description && /* @__PURE__ */ jsx3(Paragraphs, { text: ex.description })
    ] }),
    /* @__PURE__ */ jsxs2("table", { className: "gk-table gk-examples", children: [
      /* @__PURE__ */ jsx3("caption", { children: ex.name ? `Examples: ${ex.name}` : "Examples" }),
      /* @__PURE__ */ jsx3("thead", { children: /* @__PURE__ */ jsx3("tr", { children: (ex.header ?? []).map((h, i) => /* @__PURE__ */ jsx3("th", { children: h }, i)) }) }),
      /* @__PURE__ */ jsx3("tbody", { children: (ex.rows ?? []).map((r, i) => /* @__PURE__ */ jsx3("tr", { children: r.map((v, j) => /* @__PURE__ */ jsx3("td", { children: v }, j)) }, i)) })
    ] })
  ] });
}
function Case({ c, n }) {
  return /* @__PURE__ */ jsxs2("section", { className: "gk-case", children: [
    /* @__PURE__ */ jsx3("h5", { children: c.name ? `${c.keyword}: ${c.name}` : `${c.keyword} ${n}` }),
    /* @__PURE__ */ jsx3(Tags, { tags: c.tags }),
    c.description && /* @__PURE__ */ jsx3(Paragraphs, { text: c.description }),
    /* @__PURE__ */ jsx3(Steps, { steps: c.steps }),
    (c.examples ?? []).map((ex, i) => /* @__PURE__ */ jsx3(Examples, { ex }, i))
  ] });
}
function numbered(items, counter = { n: 0 }) {
  return (items ?? []).map((it) => it.kind === "rule" ? { rule: it, items: numbered(it.items, counter) } : { c: it, n: ++counter.n });
}
function Items({ list }) {
  return list.map(
    (x, i) => x.rule ? /* @__PURE__ */ jsxs2("section", { className: "gk-rule", children: [
      /* @__PURE__ */ jsx3("h5", { children: x.rule.name ? `Rule: ${x.rule.name}` : "Rule" }),
      /* @__PURE__ */ jsx3(Tags, { tags: x.rule.tags }),
      x.rule.description && /* @__PURE__ */ jsx3(Paragraphs, { text: x.rule.description }),
      x.rule.background && /* @__PURE__ */ jsx3(Background, { steps: x.rule.background }),
      /* @__PURE__ */ jsx3(Items, { list: x.items })
    ] }, i) : /* @__PURE__ */ jsx3(Case, { c: x.c, n: x.n }, i)
  );
}
function Gherkin({ body }) {
  if (body.error) return /* @__PURE__ */ jsxs2("p", { className: "gk-error", children: [
    "This file could not be parsed: ",
    body.error
  ] });
  return /* @__PURE__ */ jsxs2("div", { className: "gk", children: [
    /* @__PURE__ */ jsx3(Tags, { tags: body.tags }),
    body.background && /* @__PURE__ */ jsx3(Background, { steps: body.background }),
    /* @__PURE__ */ jsx3(Items, { list: numbered(body.items) })
  ] });
}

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
import { jsx as jsx4 } from "react/jsx-runtime";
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
  return C ? /* @__PURE__ */ jsx4(C, { size, className, "aria-hidden": "true", focusable: "false", strokeWidth: 2, ...rest }) : null;
}

// src/doc/Page.jsx
import { Fragment as Fragment6, jsx as jsx5, jsxs as jsxs3 } from "react/jsx-runtime";
var casesCount = (c) => c.count ?? (c.body && !c.body.error ? countCases(c.body.items) : 0);
var html = (h) => ({ __html: h });
function Tag({ tag }) {
  if (tag.icon)
    return /* @__PURE__ */ jsxs3("span", { className: `doc-kind${tag.tone ? ` doc-tag-${tag.tone}` : ""}`, title: tag.title ?? void 0, children: [
      /* @__PURE__ */ jsx5(Icon, { name: tag.icon }),
      tag.text ? /* @__PURE__ */ jsx5("span", { children: tag.text }) : /* @__PURE__ */ jsx5("span", { className: "doc-sr-only", children: tag.title ?? tag.icon })
    ] });
  return /* @__PURE__ */ jsxs3("span", { className: `doc-tag${tag.tone ? ` doc-tag-${tag.tone}` : ""}${tag.dot ? " doc-tag-dotted" : ""}`, title: tag.title ?? void 0, children: [
    tag.dot && /* @__PURE__ */ jsx5("span", { className: `doc-dot doc-dot-${tag.dot}`, "aria-hidden": "true" }),
    tag.text
  ] });
}
function Tags2({ tags }) {
  return (tags ?? []).map((tag, i) => /* @__PURE__ */ jsx5(Tag, { tag }, i));
}
var plainText = (s) => paragraphsOf(s).join(" ").replace(/\s*\n\s*/g, " ").replace(/`([^`]*)`/g, "$1").replace(/\{([^{}\s]+)\}/g, "$1");
var isLink = (v) => v !== null && typeof v === "object" && typeof v.href === "string";
function LinkValue({ v }) {
  return /^https?:\/\//i.test(v.href) ? /* @__PURE__ */ jsx5("a", { href: v.href, children: v.text ?? v.href }) : /* @__PURE__ */ jsx5("code", { children: v.text ?? v.href });
}
var markOf = (v) => v !== null && typeof v === "object" && !isLink(v) ? v.mark ?? null : null;
function CheckLine({ v, links, list }) {
  return /* @__PURE__ */ jsxs3("li", { className: "doc-line-check", children: [
    /* @__PURE__ */ jsx5("span", { className: "doc-level-mark", children: v.label ?? "Check" }),
    " ",
    list != null && /* @__PURE__ */ jsxs3(Fragment6, { children: [
      /* @__PURE__ */ jsxs3("span", { className: "doc-line-list", children: [
        list,
        ":"
      ] }),
      " "
    ] }),
    /* @__PURE__ */ jsx5("span", { className: "doc-line-text", children: /* @__PURE__ */ jsx5(InlineProse, { text: v.text, links }) }),
    v.why && /* @__PURE__ */ jsxs3(Fragment6, { children: [
      " ",
      /* @__PURE__ */ jsx5("span", { className: "doc-line-why", children: /* @__PURE__ */ jsx5(InlineProse, { text: v.why, links }) })
    ] })
  ] });
}
function FieldLine({ v, links }) {
  const mark = markOf(v);
  if (mark === "check") return /* @__PURE__ */ jsx5(CheckLine, { v, links });
  if (mark === "routine") {
    const label = v.label ?? "Routine";
    return /* @__PURE__ */ jsxs3("li", { className: "doc-line-routine", title: v.why ? `${label}: ${plainText(v.why)}` : label, children: [
      /* @__PURE__ */ jsxs3("span", { className: "doc-sr-only", children: [
        label,
        ": "
      ] }),
      /* @__PURE__ */ jsx5(InlineProse, { text: v.text, links })
    ] });
  }
  return /* @__PURE__ */ jsx5("li", { children: isLink(v) ? /* @__PURE__ */ jsx5(LinkValue, { v }) : /* @__PURE__ */ jsx5(InlineProse, { text: v !== null && typeof v === "object" ? v.text : v, links }) });
}
function FieldValue({ f, links }) {
  if (Array.isArray(f.value))
    return !f.value.length && f.empty != null ? /* @__PURE__ */ jsx5("span", { className: "doc-empty", children: f.empty }) : /* @__PURE__ */ jsx5("ul", { children: f.value.map((v, j) => /* @__PURE__ */ jsx5(FieldLine, { v, links }, j)) });
  return isLink(f.value) ? /* @__PURE__ */ jsx5(LinkValue, { v: f.value }) : /* @__PURE__ */ jsx5(InlineProse, { text: f.value, links });
}
function Cols({ fields, links }) {
  return /* @__PURE__ */ jsx5("div", { className: "doc-cols", children: fields.map((f, i) => /* @__PURE__ */ jsxs3("div", { className: "doc-col", children: [
    /* @__PURE__ */ jsx5("h5", { children: f.label }),
    /* @__PURE__ */ jsx5(FieldValue, { f, links })
  ] }, i)) });
}
function Fields({ fields, links }) {
  if (!(fields ?? []).length) return null;
  const runs = [];
  for (const f of fields) {
    const col = f.heading ? "heading" : f.col ? "col" : "dl";
    if (!runs.length || runs[runs.length - 1].col !== col) runs.push({ col, fields: [] });
    runs[runs.length - 1].fields.push(f);
  }
  return runs.map(
    (r, k) => r.col === "heading" ? /* @__PURE__ */ jsx5("div", { className: "doc-headed", children: r.fields.map((f, i) => /* @__PURE__ */ jsxs3("div", { className: "doc-col", children: [
      /* @__PURE__ */ jsx5("h5", { children: f.label }),
      /* @__PURE__ */ jsx5(FieldValue, { f, links })
    ] }, i)) }, k) : r.col === "col" ? /* @__PURE__ */ jsx5(Cols, { fields: r.fields, links }, k) : /* @__PURE__ */ jsx5("dl", { className: "doc-fields", children: r.fields.map((f, i) => [
      /* @__PURE__ */ jsx5("dt", { children: f.label }, `t${i}`),
      /* @__PURE__ */ jsx5("dd", { children: /* @__PURE__ */ jsx5(FieldValue, { f, links }) }, `d${i}`)
    ]) }, k)
  );
}
var flaggedLines = (item) => (item.fields ?? []).flatMap((f) => Array.isArray(f.value) ? f.value.filter((v) => markOf(v) === "check").map((v) => ({ v, list: f.label })) : []);
var plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
function Cases({ entry, view }) {
  const { item, dom, copy } = entry;
  const c = item.cases;
  return /* @__PURE__ */ jsxs3("details", { className: "doc-cases", "data-fill-from": copy ? dom : void 0, "data-cases-fold": "", open: Boolean(c.open) && !copy, children: [
    /* @__PURE__ */ jsxs3("summary", { children: [
      c.summary != null ? /* @__PURE__ */ jsx5(InlineProse, { text: c.summary, links: view.links }) : c.body?.error ? "cases unavailable" : plural(casesCount(c), "test case"),
      c.unreviewed && /* @__PURE__ */ jsx5("span", { className: "doc-case-state", "data-case-state": "", children: " · unchecked" })
    ] }),
    /* @__PURE__ */ jsx5("div", { className: "doc-cases-body", children: copy ? /* @__PURE__ */ jsx5("p", { children: /* @__PURE__ */ jsx5("a", { href: `#${dom}`, children: item.title }) }) : /* @__PURE__ */ jsxs3(Fragment6, { children: [
      c.text && /* @__PURE__ */ jsx5(Prose, { text: c.text, links: view.links }),
      c.body && /* @__PURE__ */ jsx5(Gherkin, { body: c.body })
    ] }) })
  ] });
}
function Brief({ brief, links }) {
  return /* @__PURE__ */ jsxs3("summary", { className: "doc-brief", children: [
    /* @__PURE__ */ jsx5("span", { className: "doc-brief-text", children: /* @__PURE__ */ jsx5(InlineProse, { text: brief.text, links }) }),
    brief.counts != null && /* @__PURE__ */ jsxs3(Fragment6, { children: [
      " ",
      /* @__PURE__ */ jsx5("span", { className: "doc-brief-counts", children: brief.counts })
    ] }),
    brief.flag != null && /* @__PURE__ */ jsxs3(Fragment6, { children: [
      " ",
      /* @__PURE__ */ jsx5("span", { className: "doc-to-check", children: brief.flag })
    ] })
  ] });
}
function PeekBody({ peek, links }) {
  return /* @__PURE__ */ jsxs3("template", { "data-peek-body": "", children: [
    (peek.tags ?? []).length > 0 && /* @__PURE__ */ jsx5("span", { className: "doc-peek-tags", children: /* @__PURE__ */ jsx5(Tags2, { tags: peek.tags }) }),
    peek.text != null && /* @__PURE__ */ jsx5("p", { className: "doc-peek-text", children: /* @__PURE__ */ jsx5(InlineProse, { text: peek.text, links }) }),
    peek.body != null && /* @__PURE__ */ jsx5(Prose, { text: peek.body, links }),
    /* @__PURE__ */ jsx5(Fields, { fields: peek.fields, links }),
    (peek.lines ?? []).map((l, i) => /* @__PURE__ */ jsx5("p", { className: "doc-peek-line", children: /* @__PURE__ */ jsx5(InlineProse, { text: l, links }) }, i))
  ] });
}
function Item({ entry, view, inCopy = false }) {
  const { item, target, accepts, code } = entry;
  const copy = entry.copy || inCopy;
  const dom = entry.dom;
  const compact = copy && entry.compact;
  const Tag2 = target && (target.startsWith("note:") || target.startsWith("finding:")) ? "aside" : "article";
  const level = item.level ?? void 0;
  const title = item.code ? /* @__PURE__ */ jsx5("code", { children: item.title }) : item.title;
  const children = entry.blocks ?? [];
  const lead = children.filter((b) => b.lead);
  const rest = children.filter((b) => !b.lead);
  const why = item.why ? /* @__PURE__ */ jsx5("div", { className: "doc-why-line", children: /* @__PURE__ */ jsx5(Prose, { text: item.why, links: view.links }) }) : null;
  const blocks = (list) => list.map((b, i) => /* @__PURE__ */ jsx5(Block, { block: b, view, inCopy: copy }, i));
  const codeFold = code && /* @__PURE__ */ jsxs3("details", { className: "doc-code", open: Boolean(item.codeOpen), children: [
    /* @__PURE__ */ jsx5("summary", { children: item.codeLabel ?? "Declaration" }),
    /* @__PURE__ */ jsx5("pre", { className: "wrap", children: /* @__PURE__ */ jsx5("code", { dangerouslySetInnerHTML: html(code) }) })
  ] });
  const flagged = item.brief ? flaggedLines(item) : [];
  const collapsible = view.hasLevels && view.collapse && !entry.grouped;
  return /* @__PURE__ */ jsxs3(
    Tag2,
    {
      className: `doc-item doc-${entry.kindSlug}${copy ? " doc-occurrence" : ""}${entry.grouped || view.hasLevels && !view.collapse ? " doc-lv" : ""}${item.edge ? ` doc-edge-${item.edge}` : ""}`,
      id: copy ? void 0 : dom,
      "data-target": target ?? void 0,
      "data-accepts": target ? accepts.join(" ") : void 0,
      "data-attention": target ? level : void 0,
      "data-about": item.about != null ? `on:${item.about}` : void 0,
      "data-cases": item.cases ? String(casesCount(item.cases)) : void 0,
      children: [
        /* @__PURE__ */ jsxs3("div", { className: "doc-head", "data-target-head": "flex", children: [
          /* @__PURE__ */ jsx5("h4", { children: copy ? /* @__PURE__ */ jsx5("a", { className: "ref", href: `#${dom}`, children: title }) : title }),
          /* @__PURE__ */ jsx5(Tags2, { tags: item.tags }),
          item.levelMark && /* @__PURE__ */ jsx5("span", { className: "doc-level-mark", "data-level-mark": "", children: item.levelMark }),
          item.where && /* @__PURE__ */ jsx5("span", { className: "doc-where", children: item.where }),
          collapsible && /* @__PURE__ */ jsx5("button", { type: "button", className: "doc-show", children: "show" })
        ] }),
        item.peek && !copy && /* @__PURE__ */ jsx5(PeekBody, { peek: item.peek, links: view.links }),
        item.brief ? /* @__PURE__ */ jsxs3(Fragment6, { children: [
          why,
          blocks(lead),
          /* @__PURE__ */ jsxs3("details", { className: "doc-body", "data-body": item.level === "high" ? "high" : "normal", "data-fill-from": compact ? dom : void 0, open: item.level === "high", children: [
            /* @__PURE__ */ jsx5(Brief, { brief: item.brief, links: view.links }),
            /* @__PURE__ */ jsx5("div", { className: "doc-body-inner", children: compact ? /* @__PURE__ */ jsx5("p", { children: /* @__PURE__ */ jsx5("a", { href: `#${dom}`, children: item.title }) }) : /* @__PURE__ */ jsxs3(Fragment6, { children: [
              item.body && /* @__PURE__ */ jsx5(Prose, { text: item.body, links: view.links }),
              /* @__PURE__ */ jsx5(Fields, { fields: item.fields, links: view.links }),
              blocks(rest),
              codeFold
            ] }) })
          ] }),
          flagged.length > 0 && /* @__PURE__ */ jsx5("ul", { className: "doc-flags", children: flagged.map((f, i) => /* @__PURE__ */ jsx5(CheckLine, { v: f.v, list: f.list, links: view.links }, i)) }),
          item.cases && /* @__PURE__ */ jsx5(Cases, { entry: { ...entry, copy }, view })
        ] }) : /* @__PURE__ */ jsxs3(Fragment6, { children: [
          blocks(lead),
          !compact && item.body && /* @__PURE__ */ jsx5(Prose, { text: item.body, links: view.links }),
          why,
          !compact && /* @__PURE__ */ jsx5(Fields, { fields: item.fields, links: view.links }),
          !compact && blocks(rest),
          item.cases && /* @__PURE__ */ jsx5(Cases, { entry: { ...entry, copy }, view }),
          !compact && codeFold
        ] })
      ]
    }
  );
}
var hasFlags = (item) => flaggedLines(item).length > 0;
var nounOf = (noun) => {
  if (Array.isArray(noun)) return (n) => n === 1 ? noun[0] : noun[1];
  const many = noun ?? "items";
  return (n) => n === 1 ? many.replace(/s$/, "") : many;
};
function LevelGroups({ entries, block, list }) {
  const level = (e) => e.item.level ?? "normal";
  const skipped = (e) => level(e) === "low" && !hasFlags(e.item) && !e.shown && !e.item.shown;
  const high = [...entries.filter((e) => level(e) === "high"), ...entries.filter((e) => level(e) !== "high" && hasFlags(e.item))];
  const low = entries.filter(skipped);
  const normal = entries.filter((e) => level(e) !== "high" && !hasFlags(e.item) && !skipped(e));
  const word = nounOf(block.noun);
  return /* @__PURE__ */ jsxs3("div", { className: "doc-level-groups", children: [
    !high.length && !normal.length && block.empty ? /* @__PURE__ */ jsx5("p", { className: "doc-empty", children: block.empty }) : null,
    high.length > 0 && list(high),
    normal.length > 0 && /* @__PURE__ */ jsxs3("details", { className: "doc-level-fold doc-level-quiet", "data-fold": "normal", open: true, children: [
      /* @__PURE__ */ jsxs3("summary", { children: [
        normal.length,
        high.length ? " more" : "",
        " ",
        word(normal.length)
      ] }),
      list(normal)
    ] }),
    low.length > 0 && /* @__PURE__ */ jsxs3("details", { className: "doc-level-fold", "data-fold": "low", children: [
      /* @__PURE__ */ jsxs3("summary", { children: [
        /* @__PURE__ */ jsx5(Icon, { name: "skip" }),
        `${low.length} ${word(low.length)} rated Skip`
      ] }),
      list(low)
    ] })
  ] });
}
function Items2({ block, view, inCopy }) {
  const { entries, fold } = block;
  const grouped = block.group === "level";
  const list = (es) => /* @__PURE__ */ jsx5("div", { className: block.ruled ? "doc-items doc-ruled" : "doc-items", children: es.map((e, i) => /* @__PURE__ */ jsx5(Item, { entry: grouped ? { ...e, grouped: true } : e, view, inCopy }, e.copy || inCopy ? `copy${i}` : e.dom)) });
  if (grouped) return /* @__PURE__ */ jsx5(LevelGroups, { entries, block, list });
  const open = fold ? entries.slice(0, fold.after) : entries;
  const folded = fold ? entries.slice(fold.after) : [];
  return /* @__PURE__ */ jsxs3(Fragment6, { children: [
    list(open),
    folded.length > 0 && /* @__PURE__ */ jsxs3("details", { className: "doc-fold", children: [
      /* @__PURE__ */ jsx5("summary", { children: fold.label ?? `${folded.length} more` }),
      list(folded)
    ] })
  ] });
}
function Diagram({ drawn, caption, links }) {
  return /* @__PURE__ */ jsxs3("figure", { className: "doc-diagram", children: [
    drawn.key != null ? (
      // open in the markup (no script, wide screens); the browser bundle folds it below 700px
      drawn.legend && /* @__PURE__ */ jsxs3("details", { className: "legend-key", open: drawn.keyOpen !== false, children: [
        /* @__PURE__ */ jsx5("summary", { children: drawn.key }),
        /* @__PURE__ */ jsx5("ul", { className: "legend", "aria-label": "Legend", dangerouslySetInnerHTML: html(drawn.legend) })
      ] })
    ) : drawn.legend && /* @__PURE__ */ jsx5("ul", { className: "legend", "aria-label": "Legend", dangerouslySetInnerHTML: html(drawn.legend) }),
    /* @__PURE__ */ jsx5("div", { className: "diagram", dangerouslySetInnerHTML: html(drawn.svg) }),
    caption && /* @__PURE__ */ jsx5("figcaption", { children: /* @__PURE__ */ jsx5(Prose, { text: caption, links }) })
  ] });
}
function FactValue({ value, links }) {
  if (Array.isArray(value))
    return /* @__PURE__ */ jsx5("ul", { children: value.map((v, i) => /* @__PURE__ */ jsx5("li", { children: /* @__PURE__ */ jsx5(FactValue, { value: v, links }) }, i)) });
  if (value !== null && typeof value === "object")
    return /* @__PURE__ */ jsx5("ul", { children: Object.entries(value).map(([k, v]) => /* @__PURE__ */ jsxs3("li", { children: [
      /* @__PURE__ */ jsxs3("strong", { children: [
        k,
        ":"
      ] }),
      " ",
      /* @__PURE__ */ jsx5(FactValue, { value: v, links })
    ] }, k)) });
  return /* @__PURE__ */ jsx5(Prose, { text: value, links });
}
function FactsBlock({ block, links }) {
  const fields = (block.fields ?? []).filter((f) => f.value !== void 0);
  if (!fields.length) return null;
  if (block.cols) return /* @__PURE__ */ jsx5(Cols, { fields, links });
  return /* @__PURE__ */ jsx5("dl", { className: "doc-facts", children: fields.map((f, i) => [
    /* @__PURE__ */ jsx5("dt", { children: f.label }, `t${i}`),
    /* @__PURE__ */ jsx5("dd", { children: /* @__PURE__ */ jsx5(FactValue, { value: f.value, links }) }, `d${i}`)
  ]) });
}
function ListRow({ row, links }) {
  return /* @__PURE__ */ jsxs3("li", { "data-state-row": row.target ?? void 0, children: [
    row.target != null && /* @__PURE__ */ jsx5("span", { className: "doc-state", "data-state-of": row.target }),
    row.tag != null && /* @__PURE__ */ jsxs3(Fragment6, { children: [
      /* @__PURE__ */ jsx5(Tag, { tag: { text: row.tag, tone: row.tone, icon: row.icon } }),
      " "
    ] }),
    /* @__PURE__ */ jsx5(InlineProse, { text: row.text, links }),
    row.why && /* @__PURE__ */ jsxs3(Fragment6, { children: [
      " ",
      /* @__PURE__ */ jsx5("span", { className: "doc-why", children: /* @__PURE__ */ jsx5(InlineProse, { text: row.why, links }) })
    ] }),
    (row.lines ?? []).length > 0 && /* @__PURE__ */ jsx5("ul", { className: "doc-sublines", children: row.lines.map((l, i) => /* @__PURE__ */ jsx5(ListRow, { row: l, links }, i)) })
  ] });
}
function ListBlock({ block, links }) {
  const rows = /* @__PURE__ */ jsx5("ul", { children: (block.rows ?? []).map((r, i) => /* @__PURE__ */ jsx5(ListRow, { row: r, links }, i)) });
  const states = (block.rows ?? []).some((r) => r.target != null);
  const count = block.count != null && /* @__PURE__ */ jsx5("span", { className: "doc-list-count", "data-open-count": states ? "" : void 0, children: String(block.count) });
  if (block.callout)
    return /* @__PURE__ */ jsxs3("section", { className: "doc-callout", "aria-label": block.title ?? void 0, children: [
      block.title != null && /* @__PURE__ */ jsxs3("p", { className: "doc-callout-title", children: [
        block.title,
        count && /* @__PURE__ */ jsxs3(Fragment6, { children: [
          " ",
          count
        ] })
      ] }),
      rows
    ] });
  return /* @__PURE__ */ jsxs3("div", { className: "doc-list", children: [
    block.title != null && /* @__PURE__ */ jsxs3("h3", { children: [
      block.title,
      count && /* @__PURE__ */ jsxs3(Fragment6, { children: [
        " ",
        count
      ] })
    ] }),
    rows
  ] });
}
function StepsBlock({ block, links }) {
  return /* @__PURE__ */ jsx5("ol", { className: "doc-steps", children: (block.steps ?? []).map((st, i) => /* @__PURE__ */ jsxs3("li", { children: [
    /* @__PURE__ */ jsx5("h4", { children: st.title }),
    st.text && /* @__PURE__ */ jsx5(Prose, { text: st.text, links }),
    st.line && /* @__PURE__ */ jsx5("p", { className: "doc-step-line", children: /* @__PURE__ */ jsx5(InlineProse, { text: st.line, links }) })
  ] }, i)) });
}
var Caption = ({ block, links }) => block.caption ? /* @__PURE__ */ jsx5("p", { className: "doc-caption", children: /* @__PURE__ */ jsx5(InlineProse, { text: block.caption, links }) }) : null;
function Block({ block, view, inCopy = false }) {
  let inner = /* @__PURE__ */ jsxs3(Fragment6, { children: [
    /* @__PURE__ */ jsx5(BlockBody, { block, view, inCopy }),
    /* @__PURE__ */ jsx5(Caption, { block, links: view.links })
  ] });
  if (block.heading != null)
    inner = /* @__PURE__ */ jsxs3(Fragment6, { children: [
      /* @__PURE__ */ jsx5("h4", { className: "doc-block-heading", children: block.heading }),
      inner
    ] });
  if (block.label != null)
    inner = /* @__PURE__ */ jsxs3("div", { className: "doc-labelled", children: [
      /* @__PURE__ */ jsx5("h5", { className: "doc-block-label", children: block.label }),
      inner
    ] });
  if (block.folded != null)
    inner = /* @__PURE__ */ jsxs3("details", { className: "doc-marker", children: [
      /* @__PURE__ */ jsx5("summary", { children: block.folded }),
      /* @__PURE__ */ jsx5("div", { className: "doc-marker-body", children: inner })
    ] });
  if (!block.own) return inner;
  const { dom, at } = block.own;
  return /* @__PURE__ */ jsx5(
    "div",
    {
      className: `doc-block doc-block-${block.block}`,
      id: inCopy ? void 0 : dom,
      "data-target": at != null ? `at:${at}` : void 0,
      "data-accepts": at != null ? (block.accepts ?? ["comment"]).join(" ") : void 0,
      "data-target-head": at != null ? "row" : void 0,
      children: inner
    }
  );
}
function BlockBody({ block, view, inCopy }) {
  if (block.block === "prose") return /* @__PURE__ */ jsx5(Prose, { text: block.text, links: view.links });
  if (block.block === "code")
    return /* @__PURE__ */ jsx5("pre", { className: "doc-pre wrap", children: /* @__PURE__ */ jsx5("code", { dangerouslySetInnerHTML: html(block.html) }) });
  if (block.block === "diagram") return /* @__PURE__ */ jsx5(Diagram, { drawn: block.drawn, caption: block.diagram.caption, links: view.links });
  if (block.block === "items") return /* @__PURE__ */ jsx5(Items2, { block, view, inCopy });
  if (block.block === "fields") return /* @__PURE__ */ jsx5(FactsBlock, { block, links: view.links });
  if (block.block === "list") return /* @__PURE__ */ jsx5(ListBlock, { block, links: view.links });
  if (block.block === "steps") return /* @__PURE__ */ jsx5(StepsBlock, { block, links: view.links });
  return null;
}
function Section2({ s, view }) {
  const body = /* @__PURE__ */ jsxs3(Fragment6, { children: [
    s.section.text && /* @__PURE__ */ jsx5(Prose, { text: s.section.text, links: view.links }),
    s.blocks.map((b, i) => /* @__PURE__ */ jsx5(Block, { block: b, view }, i))
  ] });
  const H = s.headed ? "h3" : "h2";
  return /* @__PURE__ */ jsxs3("section", { className: "doc-section", id: s.dom, "data-target": s.at != null ? `at:${s.at}` : void 0, "data-accepts": s.at != null ? (s.section.accepts ?? ["comment"]).join(" ") : void 0, children: [
    /* @__PURE__ */ jsxs3(H, { "data-target-head": s.at != null ? "" : void 0, children: [
      s.num != null && /* @__PURE__ */ jsxs3(Fragment6, { children: [
        /* @__PURE__ */ jsxs3("span", { className: "num", children: [
          s.num,
          "."
        ] }),
        " "
      ] }),
      s.section.title,
      s.headed && s.section.count != null && /* @__PURE__ */ jsxs3(Fragment6, { children: [
        " ",
        /* @__PURE__ */ jsx5("small", { className: "doc-count", children: String(s.section.count) })
      ] })
    ] }),
    s.section.fold ? /* @__PURE__ */ jsxs3("details", { className: "doc-section-fold", children: [
      /* @__PURE__ */ jsx5("summary", { children: s.section.fold }),
      body
    ] }) : body
  ] });
}
function Page({ doc, view }) {
  return /* @__PURE__ */ jsxs3("div", { className: "page", children: [
    /* @__PURE__ */ jsxs3("header", { className: "top", id: "top", children: [
      doc.kicker && /* @__PURE__ */ jsxs3("p", { className: "kicker", children: [
        doc.kindIcon && /* @__PURE__ */ jsx5(Icon, { name: doc.kindIcon, size: 15 }),
        doc.kicker
      ] }),
      /* @__PURE__ */ jsxs3("div", { className: "doc-title-row", children: [
        /* @__PURE__ */ jsx5("h1", { children: doc.titleCode ? /* @__PURE__ */ jsx5("code", { children: doc.title }) : doc.title }),
        doc.status && /* @__PURE__ */ jsxs3("span", { className: `doc-status${doc.status.draft ? " doc-status-draft" : ""}`, children: [
          /* @__PURE__ */ jsx5(Icon, { name: doc.status.draft ? "draft" : "approved" }),
          doc.status.text
        ] }),
        /* @__PURE__ */ jsx5("span", { className: "doc-left", "data-left-count": "" }),
        /* @__PURE__ */ jsx5("span", { className: "doc-tools", "data-head-tools": "" })
      ] }),
      (doc.lines ?? []).map((l, i) => /* @__PURE__ */ jsxs3("p", { className: "doc-line", children: [
        l.label != null && /* @__PURE__ */ jsx5("strong", { children: l.label }),
        l.label != null && l.text ? " " : null,
        l.text != null && /* @__PURE__ */ jsx5(InlineProse, { text: l.text, links: view.links })
      ] }, i)),
      doc.summary && /* @__PURE__ */ jsxs3(
        "div",
        {
          className: "summary",
          "data-target": doc.summaryTarget != null ? `at:${doc.summaryTarget}` : void 0,
          "data-accepts": doc.summaryTarget != null ? "comment" : void 0,
          "data-target-head": doc.summaryTarget != null ? "" : void 0,
          children: [
            /* @__PURE__ */ jsx5("div", { className: "summary-text", children: /* @__PURE__ */ jsx5(Prose, { text: doc.summary, links: view.links }) }),
            doc.summaryTarget != null && /* @__PURE__ */ jsx5("span", { className: "summary-tags", "data-chg-slot": "" })
          ]
        }
      ),
      doc.summaryLive && // said only while some of these notes are still to decide (the browser bundle fills in the count and hides it otherwise)
      /* @__PURE__ */ jsx5("p", { className: "summary-live", "data-live-left": "", "data-targets": JSON.stringify(doc.summaryLive.targets.map((k) => `note:${k}`)), "data-one": doc.summaryLive.one, "data-many": doc.summaryLive.many, hidden: true }),
      view.topBlocks.map((b, i) => /* @__PURE__ */ jsx5(Block, { block: b, view }, i)),
      /* @__PURE__ */ jsxs3("p", { className: "counts", "data-progress-after": "", children: [
        doc.counts ?? null,
        doc.countsLink && /* @__PURE__ */ jsxs3(Fragment6, { children: [
          doc.counts ? " · " : null,
          /* @__PURE__ */ jsx5("a", { href: `#${doc.countsLink.dom}`, children: doc.countsLink.text })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsxs3("div", { className: "layout", children: [
      view.nav && /* @__PURE__ */ jsx5("nav", { className: "toc-nav", "aria-label": "Contents", children: /* @__PURE__ */ jsx5("div", { className: "toc-island", "data-island": "sidebar", children: /* @__PURE__ */ jsx5(Sidebar, { nav: view.nav }) }) }),
      /* @__PURE__ */ jsx5("main", { children: view.sections.map((s) => /* @__PURE__ */ jsxs3(Fragment5, { children: [
        s.groupHead && /* @__PURE__ */ jsx5("h2", { className: "doc-group-head", id: s.groupHead.dom, children: s.groupHead.title }),
        /* @__PURE__ */ jsx5(Section2, { s, view })
      ] }, s.dom)) })
    ] })
  ] });
}
export {
  Page,
  Tag,
  flaggedLines
};

// Built by scripts/build.mjs (npm run build). Do not edit.

// src/doc/Prose.jsx
import { jsx } from "react/jsx-runtime";
var PARTS = /(`[^`]*`|\{[^{}\s]+\})/;
function Inline({ text, links }) {
  return String(text ?? "").replace(/\s*\n\s*/g, " ").split(PARTS).map((part, i) => {
    if (/^`[^`]*`$/.test(part)) return /* @__PURE__ */ jsx("code", { children: part.slice(1, -1) }, i);
    const ref = /^\{([^{}\s]+)\}$/.exec(part);
    if (ref) {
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
  return /* @__PURE__ */ jsxs(Fragment2, { children: [
    nav.view === "ctl" ? /* @__PURE__ */ jsx2(ViewControl, { live, view, choose }) : /* @__PURE__ */ jsx2("p", { className: "view-none", children: "No attention ratings yet, so there is no detail filter and every item shows in full." }),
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

// src/doc/Page.jsx
import { Fragment as Fragment3, jsx as jsx3, jsxs as jsxs2 } from "react/jsx-runtime";
var html = (h) => ({ __html: h });
function Tags({ tags }) {
  return (tags ?? []).map((tag, i) => /* @__PURE__ */ jsx3("span", { className: `doc-tag${tag.tone ? ` doc-tag-${tag.tone}` : ""}`, children: tag.text }, i));
}
function Fields({ fields, links }) {
  if (!(fields ?? []).length) return null;
  return /* @__PURE__ */ jsx3("dl", { className: "doc-fields", children: fields.map((f, i) => [
    /* @__PURE__ */ jsx3("dt", { children: f.label }, `t${i}`),
    /* @__PURE__ */ jsx3("dd", { children: Array.isArray(f.value) ? /* @__PURE__ */ jsx3("ul", { children: f.value.map((v, j) => /* @__PURE__ */ jsx3("li", { children: /* @__PURE__ */ jsx3(InlineProse, { text: v, links }) }, j)) }) : /* @__PURE__ */ jsx3(InlineProse, { text: f.value, links }) }, `d${i}`)
  ]) });
}
var plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
function Cases({ entry, view }) {
  const { item, dom, copy } = entry;
  const c = item.cases;
  return /* @__PURE__ */ jsxs2("details", { className: "doc-cases", "data-cases-fold": "", open: Boolean(c.open) && !copy, children: [
    /* @__PURE__ */ jsxs2("summary", { children: [
      c.summary != null ? /* @__PURE__ */ jsx3(InlineProse, { text: c.summary, links: view.links }) : plural(c.count ?? 0, "case"),
      c.unreviewed && /* @__PURE__ */ jsx3("span", { className: "doc-case-state", "data-case-state": "", children: " · unreviewed" })
    ] }),
    /* @__PURE__ */ jsx3("div", { className: "doc-cases-body", children: copy ? /* @__PURE__ */ jsx3("p", { children: /* @__PURE__ */ jsx3("a", { href: `#${dom}`, children: item.title }) }) : c.text && /* @__PURE__ */ jsx3(Prose, { text: c.text, links: view.links }) })
  ] });
}
function Item({ entry, view }) {
  const { item, dom, target, accepts, code, copy, compact } = entry;
  const Tag = target && (target.startsWith("note:") || target.startsWith("finding:")) ? "aside" : "article";
  const level = item.level && item.level !== "normal" ? item.level : void 0;
  const title = item.code ? /* @__PURE__ */ jsx3("code", { children: item.title }) : item.title;
  return /* @__PURE__ */ jsxs2(
    Tag,
    {
      className: `doc-item doc-${entry.kindSlug}${copy ? " doc-occurrence" : ""}`,
      id: copy ? void 0 : dom,
      "data-target": target ?? void 0,
      "data-accepts": target ? accepts.join(" ") : void 0,
      "data-attention": target ? level : void 0,
      "data-about": item.about != null ? `on:${item.about}` : void 0,
      "data-cases": item.cases ? String(item.cases.count ?? 0) : void 0,
      children: [
        /* @__PURE__ */ jsxs2("div", { className: "doc-head", "data-target-head": "flex", children: [
          /* @__PURE__ */ jsx3("h4", { children: copy ? /* @__PURE__ */ jsx3("a", { className: "ref", href: `#${dom}`, children: title }) : title }),
          /* @__PURE__ */ jsx3(Tags, { tags: item.tags }),
          item.levelMark && /* @__PURE__ */ jsx3("span", { className: "doc-level-mark", "data-level-mark": "", children: item.levelMark }),
          item.where && /* @__PURE__ */ jsx3("span", { className: "doc-where", children: item.where }),
          view.hasLevels && /* @__PURE__ */ jsx3("button", { type: "button", className: "doc-show", children: "show" })
        ] }),
        !compact && item.body && /* @__PURE__ */ jsx3(Prose, { text: item.body, links: view.links }),
        !compact && /* @__PURE__ */ jsx3(Fields, { fields: item.fields, links: view.links }),
        item.cases && /* @__PURE__ */ jsx3(Cases, { entry, view }),
        !compact && code && /* @__PURE__ */ jsxs2("details", { className: "doc-code", open: Boolean(item.codeOpen), children: [
          /* @__PURE__ */ jsx3("summary", { children: item.codeLabel ?? "Declaration" }),
          /* @__PURE__ */ jsx3("pre", { className: "wrap", children: /* @__PURE__ */ jsx3("code", { dangerouslySetInnerHTML: html(code) }) })
        ] })
      ]
    }
  );
}
function Items({ entries, fold, view }) {
  const open = fold ? entries.slice(0, fold.after) : entries;
  const folded = fold ? entries.slice(fold.after) : [];
  const list = (es) => /* @__PURE__ */ jsx3("div", { className: "doc-items", children: es.map((e, i) => /* @__PURE__ */ jsx3(Item, { entry: e, view }, e.copy ? `copy${i}` : e.dom)) });
  return /* @__PURE__ */ jsxs2(Fragment3, { children: [
    list(open),
    folded.length > 0 && /* @__PURE__ */ jsxs2("details", { className: "doc-fold", children: [
      /* @__PURE__ */ jsx3("summary", { children: fold.label ?? `${folded.length} more` }),
      list(folded)
    ] })
  ] });
}
function Diagram({ drawn, caption, links }) {
  return /* @__PURE__ */ jsxs2("figure", { className: "doc-diagram", children: [
    drawn.legend && /* @__PURE__ */ jsx3("ul", { className: "legend", "aria-label": "Legend", dangerouslySetInnerHTML: html(drawn.legend) }),
    /* @__PURE__ */ jsx3("div", { className: "diagram", dangerouslySetInnerHTML: html(drawn.svg) }),
    caption && /* @__PURE__ */ jsx3("figcaption", { children: /* @__PURE__ */ jsx3(Prose, { text: caption, links }) })
  ] });
}
function FactValue({ value, links }) {
  if (Array.isArray(value))
    return /* @__PURE__ */ jsx3("ul", { children: value.map((v, i) => /* @__PURE__ */ jsx3("li", { children: /* @__PURE__ */ jsx3(FactValue, { value: v, links }) }, i)) });
  if (value !== null && typeof value === "object")
    return /* @__PURE__ */ jsx3("ul", { children: Object.entries(value).map(([k, v]) => /* @__PURE__ */ jsxs2("li", { children: [
      /* @__PURE__ */ jsxs2("strong", { children: [
        k,
        ":"
      ] }),
      " ",
      /* @__PURE__ */ jsx3(FactValue, { value: v, links })
    ] }, k)) });
  return /* @__PURE__ */ jsx3(Prose, { text: value, links });
}
function FactsBlock({ block, links }) {
  const fields = (block.fields ?? []).filter((f) => f.value !== void 0);
  if (!fields.length) return null;
  return /* @__PURE__ */ jsx3("dl", { className: "doc-facts", children: fields.map((f, i) => [
    /* @__PURE__ */ jsx3("dt", { children: f.label }, `t${i}`),
    /* @__PURE__ */ jsx3("dd", { children: /* @__PURE__ */ jsx3(FactValue, { value: f.value, links }) }, `d${i}`)
  ]) });
}
function ListRow({ row, links }) {
  return /* @__PURE__ */ jsxs2("li", { children: [
    row.tag != null && /* @__PURE__ */ jsxs2(Fragment3, { children: [
      /* @__PURE__ */ jsx3("span", { className: `doc-tag${row.tone ? ` doc-tag-${row.tone}` : ""}`, children: row.tag }),
      " "
    ] }),
    /* @__PURE__ */ jsx3(InlineProse, { text: row.text, links }),
    row.why && /* @__PURE__ */ jsxs2(Fragment3, { children: [
      " ",
      /* @__PURE__ */ jsx3("span", { className: "doc-why", children: /* @__PURE__ */ jsx3(InlineProse, { text: row.why, links }) })
    ] }),
    (row.lines ?? []).length > 0 && /* @__PURE__ */ jsx3("ul", { className: "doc-sublines", children: row.lines.map((l, i) => /* @__PURE__ */ jsx3(ListRow, { row: l, links }, i)) })
  ] });
}
function ListBlock({ block, links }) {
  const rows = /* @__PURE__ */ jsx3("ul", { children: (block.rows ?? []).map((r, i) => /* @__PURE__ */ jsx3(ListRow, { row: r, links }, i)) });
  const count = block.count != null && /* @__PURE__ */ jsx3("span", { className: "doc-list-count", children: String(block.count) });
  if (block.callout)
    return /* @__PURE__ */ jsxs2("section", { className: "doc-callout", "aria-label": block.title ?? void 0, children: [
      block.title != null && /* @__PURE__ */ jsxs2("p", { className: "doc-callout-title", children: [
        block.title,
        count && /* @__PURE__ */ jsxs2(Fragment3, { children: [
          " ",
          count
        ] })
      ] }),
      rows
    ] });
  return /* @__PURE__ */ jsxs2("div", { className: "doc-list", children: [
    block.title != null && /* @__PURE__ */ jsxs2("h3", { children: [
      block.title,
      count && /* @__PURE__ */ jsxs2(Fragment3, { children: [
        " ",
        count
      ] })
    ] }),
    rows
  ] });
}
function StepsBlock({ block, links }) {
  return /* @__PURE__ */ jsx3("ol", { className: "doc-steps", children: (block.steps ?? []).map((st, i) => /* @__PURE__ */ jsxs2("li", { children: [
    /* @__PURE__ */ jsx3("h4", { children: st.title }),
    st.text && /* @__PURE__ */ jsx3(Prose, { text: st.text, links }),
    st.line && /* @__PURE__ */ jsx3("p", { className: "doc-step-line", children: /* @__PURE__ */ jsx3(InlineProse, { text: st.line, links }) })
  ] }, i)) });
}
var Caption = ({ block, links }) => block.caption ? /* @__PURE__ */ jsx3("p", { className: "doc-caption", children: /* @__PURE__ */ jsx3(InlineProse, { text: block.caption, links }) }) : null;
function Block({ block, view }) {
  if (!block.own)
    return /* @__PURE__ */ jsxs2(Fragment3, { children: [
      /* @__PURE__ */ jsx3(BlockBody, { block, view }),
      /* @__PURE__ */ jsx3(Caption, { block, links: view.links })
    ] });
  const { dom, at } = block.own;
  return /* @__PURE__ */ jsxs2(
    "div",
    {
      className: `doc-block doc-block-${block.block}`,
      id: dom,
      "data-target": at != null ? `at:${at}` : void 0,
      "data-accepts": at != null ? (block.accepts ?? ["comment"]).join(" ") : void 0,
      "data-target-head": at != null ? "row" : void 0,
      children: [
        /* @__PURE__ */ jsx3(BlockBody, { block, view }),
        /* @__PURE__ */ jsx3(Caption, { block, links: view.links })
      ]
    }
  );
}
function BlockBody({ block, view }) {
  if (block.block === "prose") return /* @__PURE__ */ jsx3(Prose, { text: block.text, links: view.links });
  if (block.block === "code")
    return /* @__PURE__ */ jsx3("pre", { className: "doc-pre wrap", children: /* @__PURE__ */ jsx3("code", { dangerouslySetInnerHTML: html(block.html) }) });
  if (block.block === "diagram") return /* @__PURE__ */ jsx3(Diagram, { drawn: block.drawn, caption: block.diagram.caption, links: view.links });
  if (block.block === "items") return /* @__PURE__ */ jsx3(Items, { entries: block.entries, fold: block.fold, view });
  if (block.block === "fields") return /* @__PURE__ */ jsx3(FactsBlock, { block, links: view.links });
  if (block.block === "list") return /* @__PURE__ */ jsx3(ListBlock, { block, links: view.links });
  if (block.block === "steps") return /* @__PURE__ */ jsx3(StepsBlock, { block, links: view.links });
  return null;
}
function Section2({ s, view }) {
  const body = /* @__PURE__ */ jsxs2(Fragment3, { children: [
    s.section.text && /* @__PURE__ */ jsx3(Prose, { text: s.section.text, links: view.links }),
    s.blocks.map((b, i) => /* @__PURE__ */ jsx3(Block, { block: b, view }, i))
  ] });
  return /* @__PURE__ */ jsxs2("section", { className: "doc-section", id: s.dom, "data-target": s.at != null ? `at:${s.at}` : void 0, "data-accepts": s.at != null ? (s.section.accepts ?? ["comment"]).join(" ") : void 0, children: [
    /* @__PURE__ */ jsxs2("h2", { "data-target-head": s.at != null ? "" : void 0, children: [
      s.num != null && /* @__PURE__ */ jsxs2(Fragment3, { children: [
        /* @__PURE__ */ jsxs2("span", { className: "num", children: [
          s.num,
          "."
        ] }),
        " "
      ] }),
      s.section.title
    ] }),
    s.section.fold ? /* @__PURE__ */ jsxs2("details", { className: "doc-section-fold", children: [
      /* @__PURE__ */ jsx3("summary", { children: s.section.fold }),
      body
    ] }) : body
  ] });
}
function Page({ doc, view }) {
  return /* @__PURE__ */ jsxs2("div", { className: "page", children: [
    /* @__PURE__ */ jsxs2("header", { className: "top", id: "top", children: [
      doc.kicker && /* @__PURE__ */ jsx3("p", { className: "kicker", children: doc.kicker }),
      /* @__PURE__ */ jsxs2("h1", { children: [
        doc.titleCode ? /* @__PURE__ */ jsx3("code", { children: doc.title }) : doc.title,
        doc.status && /* @__PURE__ */ jsxs2(Fragment3, { children: [
          " ",
          /* @__PURE__ */ jsx3("span", { className: `doc-status${doc.status.draft ? " doc-status-draft" : ""}`, children: doc.status.text })
        ] })
      ] }),
      (doc.lines ?? []).map((l, i) => /* @__PURE__ */ jsxs2("p", { className: "doc-line", children: [
        l.label != null && /* @__PURE__ */ jsx3("strong", { children: l.label }),
        l.label != null && l.text ? " " : null,
        l.text != null && /* @__PURE__ */ jsx3(InlineProse, { text: l.text, links: view.links })
      ] }, i)),
      doc.summary && /* @__PURE__ */ jsx3(
        "div",
        {
          className: "summary",
          "data-target": doc.summaryTarget != null ? `at:${doc.summaryTarget}` : void 0,
          "data-accepts": doc.summaryTarget != null ? "comment" : void 0,
          "data-target-head": doc.summaryTarget != null ? "" : void 0,
          children: /* @__PURE__ */ jsx3(Prose, { text: doc.summary, links: view.links })
        }
      ),
      view.topBlocks.map((b, i) => /* @__PURE__ */ jsx3(Block, { block: b, view }, i)),
      /* @__PURE__ */ jsxs2("p", { className: "counts", "data-progress-after": "", children: [
        doc.counts ?? null,
        doc.countsLink && /* @__PURE__ */ jsxs2(Fragment3, { children: [
          doc.counts ? " · " : null,
          /* @__PURE__ */ jsx3("a", { href: `#${doc.countsLink.dom}`, children: doc.countsLink.text })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsxs2("div", { className: "layout", children: [
      view.nav && /* @__PURE__ */ jsx3("nav", { className: "toc-nav", "aria-label": "Contents", children: /* @__PURE__ */ jsx3("div", { className: "toc-island", "data-island": "sidebar", children: /* @__PURE__ */ jsx3(Sidebar, { nav: view.nav }) }) }),
      /* @__PURE__ */ jsx3("main", { children: view.sections.map((s) => /* @__PURE__ */ jsx3(Section2, { s, view }, s.dom)) })
    ] })
  ] });
}
export {
  Page
};

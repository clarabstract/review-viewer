// Built by scripts/build.mjs (npm run build). Do not edit.

// src/doc/Sidebar.jsx
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Fragment as Fragment2, jsx, jsxs } from "react/jsx-runtime";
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
  return /* @__PURE__ */ jsx("div", { className: "view-ctl", role: "radiogroup", "aria-label": "Detail", hidden: !live, ref, onKeyDown, children: VIEWS.map(([v, label]) => /* @__PURE__ */ jsx("button", { type: "button", role: "radio", "aria-checked": String(v === view), tabIndex: live ? v === view ? 0 : -1 : void 0, "data-view": v, onClick: () => choose(v), children: label }, v)) });
}
var Title = ({ item }) => item.code ? /* @__PURE__ */ jsx("code", { children: item.title }) : item.title;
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
    indexHref && /* @__PURE__ */ jsx("p", { className: "toc-index", children: /* @__PURE__ */ jsx("a", { href: indexHref, children: "← All reviews" }) }),
    nav.view === "ctl" ? /* @__PURE__ */ jsxs(Fragment2, { children: [
      /* @__PURE__ */ jsx(ViewControl, { live, view, choose }),
      /* @__PURE__ */ jsx("p", { className: "view-hint", hidden: !live, children: HIDES[view] })
    ] }) : /* @__PURE__ */ jsx("p", { className: "view-none", children: "No attention ratings yet, so there is no detail filter and every item shows in full." }),
    /* @__PURE__ */ jsx("div", { className: "chg-slot" }),
    /* @__PURE__ */ jsxs("details", { className: "toc", open: true, ref: listRef, children: [
      /* @__PURE__ */ jsx("summary", { children: "Contents" }),
      runsOf(nav.sections).map((run, i) => /* @__PURE__ */ jsxs(Fragment, { children: [
        run.group != null && /* @__PURE__ */ jsx("p", { className: "toc-group", children: run.group }),
        /* @__PURE__ */ jsx("ul", { children: run.sections.map((s) => /* @__PURE__ */ jsx(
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

// src/ui/Banner.jsx
import { useQuery as useQuery2 } from "@apollo/client/react";
import { useEffect as useEffect4, useState as useState4 } from "react";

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
    items { on type dom }
    walkthrough
    findings { finding name dom level }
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
import { createContext, useContext } from "react";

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

// src/live/live-context.mjs
var LiveContext = createContext({
  connection: initial,
  notice: noticeInitial,
  unreadable: false,
  pageVersion: null,
  dismiss() {
  },
  reload() {
  }
});
var useLive = () => useContext(LiveContext);

// src/live/TopBars.jsx
import { useEffect as useEffect2, useLayoutEffect as useLayoutEffect2, useRef as useRef2, useState as useState2 } from "react";
import { jsx as jsx2 } from "react/jsx-runtime";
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
  const [shown, setShown] = useState2(() => /* @__PURE__ */ new Set());
  const adding = bars.filter((b) => b.show && !shown.has(b.key));
  if (adding.length) setShown(/* @__PURE__ */ new Set([...shown, ...adding.map((b) => b.key)]));
  const nodes = useRef2([]);
  const refit = () => fit(bars.map((_, i) => nodes.current[i]), rootClass, vars);
  const latest = useRef2(refit);
  latest.current = refit;
  useLayoutEffect2(refit);
  const sizes = useRef2(null);
  useEffect2(() => {
    if (typeof ResizeObserver !== "function") return void 0;
    sizes.current = new ResizeObserver(() => latest.current());
    for (const n of nodes.current) if (n) sizes.current.observe(n);
    return () => {
      sizes.current.disconnect();
      sizes.current = null;
    };
  }, []);
  return bars.map(
    (b, i) => shown.has(b.key) || b.show ? /* @__PURE__ */ jsx2("div", { ref: (n) => {
      nodes.current[i] = n;
      if (n && sizes.current) sizes.current.observe(n);
    }, className: b.className, role: b.role, hidden: !b.show, children: b.children }, b.key) : null
  );
}

// src/live/UpdateNotice.jsx
import { Fragment as Fragment3, jsx as jsx3, jsxs as jsxs2 } from "react/jsx-runtime";
function UpdateNotice({ text, actions, messageClass, buttonClass }) {
  return /* @__PURE__ */ jsxs2(Fragment3, { children: [
    /* @__PURE__ */ jsx3("span", { className: messageClass, children: text }),
    actions.map((a) => /* @__PURE__ */ jsx3("button", { type: "button", className: `${buttonClass}${a.className ? ` ${a.className}` : ""}`, hidden: a.hidden, "aria-label": a.ariaLabel, onClick: a.onClick, children: a.label }, a.label))
  ] });
}

// src/ui/LiveRoot.jsx
import { useApolloClient, useQuery } from "@apollo/client/react";
import { useEffect as useEffect3, useReducer, useState as useState3 } from "react";
import { jsx as jsx4 } from "react/jsx-runtime";
function useReview() {
  const { data } = useQuery(doc(REVIEW), { fetchPolicy: "cache-only" });
  return data && data.review || null;
}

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

// src/ui/Banner.jsx
import { jsx as jsx5 } from "react/jsx-runtime";
var TopBars2 = (props) => /* @__PURE__ */ jsx5(TopBars, { rootClass: "rv-conn-on", vars: { first: "--banner-h", total: "--conn-h" }, ...props });
var UpdateNotice2 = (props) => /* @__PURE__ */ jsx5(UpdateNotice, { messageClass: "rv-update-msg", buttonClass: "rv-btn", ...props });
function useNow(on, ms = 1e3) {
  const [now, setNow] = useState4(() => Date.now());
  useEffect4(() => {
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
      children: /* @__PURE__ */ jsx5(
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
  return /* @__PURE__ */ jsx5(TopBars2, { bars });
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
  ".doc-head > [data-rv-mount] > .doc-card-state { order: -2; display: inline-flex; margin: 0; }",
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
  "html.pw-on .rv-progress { display: none !important; }",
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
  "[data-ia-outcome] > .ia-outcome { margin-top: 0.5rem; }",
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
  ".rv-progress { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 1rem; margin: 0.6rem 0 0; padding: 0.4rem 0.6rem; border: 1px solid var(--accent); background: var(--accent-tint); }",
  ".rv-progress-text { font-weight: 600; }",
  ".rv-stale, .rv-problem { flex-basis: 100%; margin: 0; }",
  "html.rv-open-only [data-rv-done] { display: none; }",
  ".rv-check { display: inline-flex; align-items: center; gap: 0.5rem; cursor: pointer; }",
  ".rv-check input { width: 1.2rem; height: 1.2rem; margin: 0; }",
  ".rv-missing li { overflow-wrap: anywhere; }",
  // touch: every control at least 44px, text boxes at 16px so focusing one doesn't zoom the page
  "@media (pointer: coarse), (max-width: 700px) {",
  "  .rv-btn, .rv-more > summary, .rv-check, .rv-stale > summary { min-height: 44px; min-width: 44px; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; }",
  "  .rv-more > summary { padding: 0 0.8rem; border: 1px solid var(--rule); border-radius: 3px; }",
  "  .rv-check { padding-right: 0.6rem; }",
  "  .rv-text { font-size: 16px; padding: 0.5rem; max-width: 100%; }",
  "}"
].join("\n");
var STATE_CSS = [
  ".doc-item[data-rv-finished]:not(.rv-open):not(:target) > :not(.doc-head):not([data-ia-outcome]):not([data-rv-host]):not(template) { display: none; }",
  ".doc-item[data-rv-finished]:not(.rv-open):not(:target) > .doc-head { cursor: pointer; }"
].join("\n");
var CSS2 = [MOUNT_CSS, STATE_CSS, BARS_CSS, GIT_REFS_CSS, REVIEWER_SETTINGS_CSS, CHANGES_CSS, ATTENTION_CSS, PROGRESS_CSS, THREAD_CSS, ITEM_ACTIONS_CSS, CONTROLS_CSS].join("\n");

// src/ui/Attention.jsx
import { useMutation as useMutation2 } from "@apollo/client/react";
import { Fragment as Fragment4, useEffect as useEffect6, useLayoutEffect as useLayoutEffect4, useMemo, useRef as useRef4, useState as useState7 } from "react";
import { createPortal as createPortal2, flushSync as flushSync2 } from "react-dom";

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
import { useState as useState5 } from "react";
import { useMutation } from "@apollo/client/react";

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
  const [keys, setKeys] = useState5({});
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

// src/ui/GitRefs.jsx
import { createContext as createContext2, useContext as useContext2, useEffect as useEffect5, useLayoutEffect as useLayoutEffect3, useRef as useRef3, useState as useState6, useSyncExternalStore } from "react";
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
import { jsx as jsx6, jsxs as jsxs3 } from "react/jsx-runtime";
var CommitsContext = createContext2(null);
var NEVER = () => () => {
};
function useCommits(commits) {
  useSyncExternalStore(commits ? commits.subscribe : NEVER, commits ? commits.version : () => 0);
  return commits;
}
function Refs({ text, compared = false, control = false }) {
  const commits = useCommits(useContext2(CommitsContext));
  const refs = commits ? refsIn(text, compared).join(",") : "";
  useEffect5(() => {
    if (refs) commits.lookUp(refs.split(","));
  }, [commits, refs]);
  if (!commits || !refs) return text;
  return segments(text, compared, commits.commitOf).map((p, i) => typeof p === "string" ? p : /* @__PURE__ */ jsx6("span", { className: "git-ref", "data-git-ref": p.ref, tabIndex: control ? void 0 : 0, children: p.ref }, i));
}
var OWNED = "[data-rv-root], [data-rv-mount], [data-island]";
var INSIDE_SKIP = "script, style, textarea, input, select, svg, [contenteditable], .git-ref, .git-ref-pop";
var SKIP = `${INSIDE_SKIP}, ${OWNED}, .rv-conn, .rv-update, .toc-nav`;
var reCompared = (node) => Boolean(node.parentElement.closest(".chg-strip"));
function textNodes(root, skip2) {
  const out = [];
  if (root.nodeType === 3) {
    if (root.parentElement) out.push(root);
  } else if (root.nodeType === 1) {
    const w = document.createTreeWalker(root, 4);
    while (w.nextNode()) out.push(w.currentNode);
  }
  return out.filter((n) => n.data.length > 4 || n.data === "HEAD").filter((n) => n.isConnected && refsIn(n.data, reCompared(n)).length && !n.parentElement.closest(skip2));
}
function wrap(node, commitOf) {
  const compared = reCompared(node);
  const parts = segments(node.data, compared, commitOf);
  if (!parts.some((p) => typeof p !== "string")) return;
  const inControl = node.parentElement.closest("a, button, summary, label");
  const bits = document.createDocumentFragment();
  for (const p of parts) {
    if (typeof p === "string") {
      bits.appendChild(document.createTextNode(p));
    } else {
      const s = document.createElement("span");
      s.className = "git-ref";
      s.setAttribute("data-git-ref", p.ref);
      if (!inControl) s.tabIndex = 0;
      s.textContent = p.ref;
      bits.appendChild(s);
    }
  }
  node.parentNode.replaceChild(bits, node);
}
function markRefs(roots, commits, skip2 = INSIDE_SKIP) {
  const nodes = roots.flatMap((r) => textNodes(r, skip2));
  if (!nodes.length) return;
  commits.lookUp(nodes.flatMap((n) => refsIn(n.data, reCompared(n)))).then(() => {
    for (const n of nodes) if (n.isConnected && !n.parentElement.closest(skip2)) wrap(n, commits.commitOf);
  });
}
function Html({ html, className, tag: Tag = "div" }) {
  const commits = useContext2(CommitsContext);
  const ref = useRef3(null);
  useLayoutEffect3(() => {
    if (commits && ref.current) markRefs([ref.current], commits);
  }, [commits, html]);
  return /* @__PURE__ */ jsx6(Tag, { className, ref, dangerouslySetInnerHTML: { __html: html || "" } });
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
import { jsx as jsx7 } from "react/jsx-runtime";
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
  return C ? /* @__PURE__ */ jsx7(C, { size, className, "aria-hidden": "true", focusable: "false", strokeWidth: 2, ...rest }) : null;
}

// src/ui/Attention.jsx
import { Fragment as Fragment5, jsx as jsx8, jsxs as jsxs4 } from "react/jsx-runtime";
var LABEL = { review: "Look", maybe: "Maybe", skip: "Skip" };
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
  return /* @__PURE__ */ jsxs4("button", { type: "button", className: "rv-att-pill", "aria-haspopup": "dialog", "data-level": level || "", title: `Attention: ${levelText(level)}. Click for why.`, children: [
    /* @__PURE__ */ jsx8(Icon, { name: level === "skip" ? "skip" : "review", size: 13 }),
    /* @__PURE__ */ jsx8("span", { children: levelText(level) || "?" }),
    /* @__PURE__ */ jsx8(Icon, { name: "info", size: 12, className: "rv-icon rv-att-info" })
  ] });
}
function Factor({ f, id, v, editable, finding, act }) {
  const [status, setStatus] = useState7("");
  const [picked, setPicked] = useState7(null);
  const corr = v.corrections || {};
  const rated = v.factors[f.key] || {};
  let now = corr[f.key] || rated.value;
  if (f.key === "decided" && finding && !v.decision) now = "yes";
  const value = editable ? /* @__PURE__ */ jsx8(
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
      children: f.values.map((x) => /* @__PURE__ */ jsx8("option", { value: x, children: x + (x === rated.value && corr[f.key] ? " (rater)" : "") }, x))
    }
  ) : /* @__PURE__ */ jsx8("span", { className: "rv-att-value", children: now || "?" });
  const d = v.decision;
  return /* @__PURE__ */ jsxs4(Fragment5, { children: [
    /* @__PURE__ */ jsx8("dt", { children: f.name }),
    /* @__PURE__ */ jsxs4("dd", { children: [
      value,
      corr[f.key] && now === corr[f.key] ? /* @__PURE__ */ jsx8("span", { className: "rv-att-was", children: ` corrected from ${rated.value}` }) : null,
      /* @__PURE__ */ jsx8("span", { className: "rv-att-status", "aria-live": "polite", children: status }),
      rated.why ? /* @__PURE__ */ jsx8("div", { className: "rv-att-why", children: /* @__PURE__ */ jsx8(Refs, { text: rated.why }) }) : null,
      f.key === "decided" && d ? /* @__PURE__ */ jsxs4(Fragment5, { children: [
        /* @__PURE__ */ jsx8("div", { className: "rv-att-why", children: `You decided it${d.how === "typed" ? ", in your words here" : ""}${d.date ? `, ${d.date}` : ""}:` }),
        /* @__PURE__ */ jsx8("blockquote", { className: "rv-att-quote", children: /* @__PURE__ */ jsx8(Refs, { text: d.quote }) })
      ] }) : f.key === "decided" && rated.origin ? /* @__PURE__ */ jsxs4(Fragment5, { children: [
        /* @__PURE__ */ jsx8("div", { className: "rv-att-why", children: /* @__PURE__ */ jsx8(Refs, { text: `Origin: ${rated.origin}${rated.on ? `, on ${rated.on}` : ""}${rated.date ? `, ${rated.date}` : ""}` }) }),
        rated.quote ? /* @__PURE__ */ jsx8("blockquote", { className: "rv-att-quote", children: /* @__PURE__ */ jsx8(Refs, { text: rated.quote }) }) : null
      ] }) : null
    ] })
  ] });
}
function FindPanel({ id, q, act }) {
  const [status, setStatus] = useState7("");
  const [hint, setHint] = useState7("");
  const [typed, setTyped] = useState7("");
  const p = q && q.proposalView;
  const reply = (html) => /* @__PURE__ */ jsx8(Html, { className: "rv-att-reply", html });
  const statusEl = /* @__PURE__ */ jsx8("span", { className: "rv-att-status", "aria-live": "polite", children: status });
  let found = null;
  if (!q) {
    found = /* @__PURE__ */ jsx8("p", { children: "Asking where you said it…" });
  } else if (q.status !== "answered") {
    found = /* @__PURE__ */ jsx8("p", { children: q.wakeFailed ? "Nobody could look for it: the answerer failed. Type the decision below instead." : q.answering ? "Looking for where you said it…" : "Asked where you said it; waiting for an answer." });
  } else if (p && p.status === "open") {
    return /* @__PURE__ */ jsxs4("section", { className: "rv-att-find", "aria-label": "Where you decided it", children: [
      /* @__PURE__ */ jsx8("p", { className: "rv-att-find-head", children: "You say you already decided this." }),
      q.replyHtml ? reply(q.replyHtml) : null,
      /* @__PURE__ */ jsx8("p", { children: `Found what may be your words${p.fields.date ? `, from ${p.fields.date}` : ""}:` }),
      /* @__PURE__ */ jsx8("blockquote", { className: "rv-att-quote", children: /* @__PURE__ */ jsx8(Refs, { text: p.fields.quote }) }),
      /* @__PURE__ */ jsxs4("p", { children: [
        /* @__PURE__ */ jsx8("button", { type: "button", className: "rv-att-btn rv-att-main", onClick: () => act.useQuote(id, q, "use", setStatus), children: "That’s it" }),
        " ",
        /* @__PURE__ */ jsx8("button", { type: "button", className: "rv-att-btn", onClick: () => act.useQuote(id, q, "dismiss", setStatus), children: "Not this" }),
        statusEl
      ] })
    ] });
  } else {
    found = /* @__PURE__ */ jsxs4(Fragment5, { children: [
      reply(q.replyHtml),
      /* @__PURE__ */ jsxs4("p", { children: [
        /* @__PURE__ */ jsx8("input", { value: hint, onChange: (e) => setHint(e.target.value), type: "text", className: "rv-att-input", "aria-label": "Where you think you said it", placeholder: "Where you think you said it" }),
        " ",
        /* @__PURE__ */ jsx8("button", { type: "button", className: "rv-att-btn", onClick: () => {
          const h = hint.trim();
          if (h) act.find(id, h, setStatus);
        }, children: "Look there" })
      ] })
    ] });
  }
  return /* @__PURE__ */ jsxs4("section", { className: "rv-att-find", "aria-label": "Where you decided it", children: [
    /* @__PURE__ */ jsx8("p", { className: "rv-att-find-head", children: "You say you already decided this." }),
    found,
    /* @__PURE__ */ jsx8("textarea", { value: typed, onChange: (e) => setTyped(e.target.value), className: "rv-att-input", rows: 2, "aria-label": "The decision, in your words", placeholder: "Or type the decision, in your words" }),
    /* @__PURE__ */ jsxs4("p", { children: [
      /* @__PURE__ */ jsx8("button", { type: "button", className: "rv-att-btn", onClick: () => {
        const t = typed.trim();
        if (t) act.say(id, t, setStatus);
      }, children: "Save as decided" }),
      " ",
      /* @__PURE__ */ jsx8("button", { type: "button", className: "rv-att-btn", onClick: () => act.neverMind(id, q), children: "Never mind: it wasn’t decided" }),
      statusEl
    ] })
  ] });
}
function PopBody({ id, mark, att, items, questions, finding, putAside, act }) {
  const v = items[id];
  const why = mark ? `Marked ${mark} by whoever wrote it; the rater hasn’t rated it.` : "";
  const markLine = mark ? /* @__PURE__ */ jsx8("p", { className: "rv-att-sr", children: v ? `${why} It is about ${id.slice(id.lastIndexOf(".") + 1).replace(/^on:/, "")}, rated below. Correcting a factor re-rates that.` : `${why} Nothing it is about has been rated, so there are no factors to show.` }) : null;
  if (!v) return markLine;
  const ss = v.specialistState;
  const editable = att.canCorrect ? att.correctable || [] : [];
  const fq = findQuestion(items, questions, id);
  return /* @__PURE__ */ jsxs4(Fragment5, { children: [
    markLine,
    /* @__PURE__ */ jsxs4("p", { className: "rv-att-head", children: [
      /* @__PURE__ */ jsx8("strong", { children: levelText(v.level) }),
      " ",
      /* @__PURE__ */ jsx8("span", { className: "rv-att-route", children: ss && ss.state === "needs-approval" ? "Needs your approval" : routeText(v.route) }),
      v.rated && v.rated.level !== v.level ? /* @__PURE__ */ jsx8("span", { className: "rv-att-was", children: ` rated ${levelText(v.rated.level)} before your corrections` }) : null
    ] }),
    ss ? /* @__PURE__ */ jsxs4(Fragment5, { children: [
      /* @__PURE__ */ jsx8("p", { className: "rv-att-sr", "data-specialist-state": ss.state, children: specialistText(ss) }),
      ss.decision ? /* @__PURE__ */ jsx8("p", { className: "rv-att-sr", children: /* @__PURE__ */ jsx8(Refs, { text: `Their decision: ${ss.decision}` }) }) : null,
      ss.why ? /* @__PURE__ */ jsx8("p", { className: "rv-att-sr rv-att-why", children: /* @__PURE__ */ jsx8(Refs, { text: ss.why }) }) : null
    ] }) : null,
    /* @__PURE__ */ jsx8("dl", { className: "rv-att-factors", children: FACTORS.map((f) => /* @__PURE__ */ jsx8(Fragment4, { children: /* @__PURE__ */ jsx8(Factor, { f, id, v, editable: editable.indexOf(f.key) >= 0, finding: finding[id], act }) }, f.key)) }),
    !v.decision && (finding[id] || fq && !putAside[fq.id]) ? /* @__PURE__ */ jsx8(FindPanel, { id, q: fq, act }) : null,
    !att.canCorrect ? /* @__PURE__ */ jsx8("p", { className: "rv-att-note", children: "Read-only: correcting a factor needs the attention-rater skill, which this server could not load." }) : null
  ] });
}
function Attention() {
  const review = useReview();
  const att = review && review.attention || null;
  const questions = review && review.questions || [];
  const items = useMemo(() => Object.fromEntries((att && att.items || []).map((r) => [r.target, r])), [att]);
  const [pills, setPills] = useState7([]);
  const [open, setOpen] = useState7(null);
  const [draws, setDraws] = useState7(0);
  const popRef = useRef4(null);
  const [finding, setFinding] = useState7({});
  const [putAside, setPutAside] = useState7({});
  const hosts = useRef4(/* @__PURE__ */ new Map());
  const keys = useRef4(/* @__PURE__ */ new WeakMap());
  const counter = useRef4(0);
  const [popHost] = useState7(() => makeHost("div"));
  const [setFactor] = useMutation2(doc(SET_FACTOR));
  const [findDecision] = useMutation2(doc(FIND_DECISION));
  const sendKeys = useSendKeys();
  const [sayDecision] = useMutation2(doc(SAY_DECISION));
  const [actOnProposal] = useMutation2(doc(ACT_ON_PROPOSAL));
  const redraw = () => setDraws((n) => n + 1);
  const show = (o) => flushSync2(() => {
    setOpen(o);
    redraw();
  });
  function close(sync = true) {
    if (!open) return;
    open.pill.setAttribute("aria-expanded", "false");
    if (sync) show(null);
    else {
      setOpen(null);
      redraw();
    }
  }
  function toggle(id, pill, mark) {
    if (open && open.pill === pill) return close();
    close();
    pill.setAttribute("aria-expanded", "true");
    return show({ id, pill, mark });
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
  }, [review]);
  useLayoutEffect4(() => {
    if (!open) return;
    if (items[open.id] || open.mark) redraw();
    else close(false);
  }, [review]);
  useLayoutEffect4(() => {
    if (!open || !popRef.current) return;
    const pop = popRef.current;
    const r = open.pill.getBoundingClientRect();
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
  }, [open, draws]);
  useEffect6(() => {
    document.body.appendChild(popHost);
    return () => popHost.remove();
  }, [popHost]);
  useLayoutEffect4(() => {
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
      if (open && !(popRef.current && popRef.current.contains(e.target))) close();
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
    };
  }, [open]);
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
          return;
        }
        if (open && open.id === id) redraw();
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
      redraw();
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
      redraw();
    }
  };
  return /* @__PURE__ */ jsxs4(Fragment5, { children: [
    pills.map((p) => createPortal2(/* @__PURE__ */ jsx8(Pill, { level: p.level }), p.host, p.key)),
    open ? createPortal2(
      /* @__PURE__ */ jsx8("div", { className: "rv-att-pop", role: "dialog", "aria-label": "Why this level", ref: popRef, children: /* @__PURE__ */ jsx8(PopBody, { id: open.id, mark: open.mark, att, items, questions, finding, putAside, act }, open.id) }),
      popHost
    ) : null
  ] });
}

// src/ui/ProgressWidget.jsx
import { useEffect as useEffect8, useEffectEvent, useLayoutEffect as useLayoutEffect5, useRef as useRef5, useState as useState9 } from "react";
import { createPortal as createPortal3, flushSync as flushSync3 } from "react-dom";

// src/ui/ReviewShared.jsx
import { createContext as createContext3, useContext as useContext3, useEffect as useEffect7, useMemo as useMemo2, useState as useState8 } from "react";
import { jsx as jsx9 } from "react/jsx-runtime";
var ReviewSharedContext = createContext3(null);
var useReviewShared = () => useContext3(ReviewSharedContext);

// src/ui/item-state.mjs
var isSkip = (n) => Boolean(n) && n.level === "low";
var reviewedNow = (a) => Boolean(a && a.cases === "reviewed" && !a.casesChanged);
function finishedFinding(a) {
  if (!a || !a.outcome || a.verdict) return null;
  return a.status === "fixed" || a.status === "moot" ? a.status : null;
}
function stateOf(id, answers, { needsCases = false, listApproved = false, skip: skip2 = false } = {}) {
  const a = answers[id] || null;
  const kind = id.slice(0, id.indexOf(":"));
  if (kind === "note") return a && (a.verdict || a.answer || a.outcome) ? "decided" : skip2 ? "skip" : "open";
  if (kind === "finding") {
    const done = finishedFinding(a);
    if (done) return done;
    return a && a.verdict || listApproved ? "decided" : "open";
  }
  if (kind === "on") return needsCases && !reviewedNow(a) ? "open" : "decided";
  return "decided";
}

// src/ui/ProgressWidget.jsx
import { Fragment as Fragment6, jsx as jsx10, jsxs as jsxs5 } from "react/jsx-runtime";
var KIND = { choice: "Choice", inferred: "Inferred", provisional: "Provisional", unresolved: "Unresolved", "left-out": "Left out" };
var RANK = { high: 0, normal: 1, low: 2 };
var STATE = { new: "New reply", waiting: "Waiting", answered: "Answered" };
var tid = (e) => e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`;
var plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
var settled = (a) => Boolean(a && (a.verdict || a.answer || a.outcome));
var rank = (n) => Object.prototype.hasOwnProperty.call(RANK, n.level) ? RANK[n.level] : 1;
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
function caseItems(state) {
  return (state.items || []).map((it) => {
    const node = document.getElementById(it.dom);
    if (!node || node.getAttribute("data-attention") !== "high" || !node.hasAttribute("data-cases")) return null;
    const n = parseInt(node.getAttribute("data-cases"), 10) || 0;
    return n > 0 ? { on: it.on, dom: it.dom, key: it.dom.replace(/^requirement-/, ""), n } : null;
  }).filter(Boolean);
}
function labelsOf(state) {
  const labels = {};
  for (const n of state.notes || []) labels[`note:${n.note}`] = `${KIND[n.kind] || n.kind}: ${n.name || n.note}`;
  for (const it of state.items || []) labels[`on:${it.on}`] = shortOn(it.on);
  for (const f of state.findings || []) labels[`finding:${f.finding}`] = `finding: ${f.name || f.finding}`;
  for (const w of state.walkthrough || []) labels[`at:${w.at}`] = w.block ? w.name : w.at === "summary" ? "the summary" : `section: ${w.name}`;
  return labels;
}
function viewOf(state, index, words) {
  const labels = labelsOf(state);
  const answers = {};
  for (const e of state.answers || []) if (e && typeof e === "object") answers[e.target || tid(e)] = e;
  const notes = state.notes || [];
  const open = notes.map((n, i) => ({ n, i })).filter((x) => !isSkip(x.n) && !settled(answers[`note:${x.n.note}`])).sort((a, b) => rank(a.n) - rank(b.n) || a.i - b.i).map((x) => x.n);
  const cases = caseItems(state);
  const unread = cases.filter((c) => {
    const a = answers[`on:${c.on}`] || {};
    c.again = Boolean(a.casesChanged);
    return a.cases !== "reviewed" || c.again;
  });
  const first = open.filter((n) => n.level === "high");
  const openFindings = (state.findings || []).filter((f) => stateOf(`finding:${f.finding}`, answers) === "open").length;
  const lists = openFindings ? (state.walkthrough || []).filter((w) => (w.accepts || []).indexOf("verdict") >= 0 && w.dom) : [];
  const unapproved = lists.filter((w) => !settled(answers[`at:${w.at}`])).map((w) => ({ approve: w }));
  const rows = unapproved.concat(first, unread, open.slice(first.length));
  const total = notes.filter((n) => !isSkip(n)).length + cases.length + lists.length;
  const highOpen = first.length + unread.length;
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
  const pillText = rows.length ? `${rows.length} left to decide` : "All decided";
  return {
    rows,
    findings: openFindings,
    pillText,
    fill: `${total ? Math.round((total - rows.length) / total * 100) : 100}%`,
    title: rows.length ? `${rows.length} still to decide${highOpen ? `, ${highOpen} to review` : ""}` : "Nothing left to decide",
    qs,
    nNew,
    nFresh,
    qTitle: qs.length ? [nWait ? `${nWait} waiting` : "", nNew ? plural(nNew, "new reply", "new replies") : "", `${qs.length - nWait - nNew} answered`].filter(Boolean).join(" · ") : "Questions",
    stale: stale ? { n: stale, answers: st.answers || [], questions: st.questions || [] } : null,
    problems,
    // the pill's flag is for problems only: entries left behind by a plan revision are normal, and the fold lists them
    notices: problems.length,
    canClear: Boolean(nFresh),
    pillLabel: pillText + (nNew ? `, ${plural(nNew, "new reply", "new replies")}` : "") + (nOut ? `, ${plural(nOut, "new outcome")}` : "") + (nWait ? `, ${plural(nWait, "question")} waiting` : "") + (problems.length ? `, ${plural(problems.length, "notice")}` : "")
  };
}
function NoteRow({ n, findings, onPick }) {
  if (n.approve) {
    return /* @__PURE__ */ jsx10("li", { children: /* @__PURE__ */ jsxs5("button", { type: "button", className: "pw-item", "data-id": `approve:${n.approve.at}`, "data-cases": n.approve.dom, onClick: onPick, children: [
      /* @__PURE__ */ jsx10("span", { className: "pw-meta", children: /* @__PURE__ */ jsx10("span", { className: "pw-kind", children: "Findings" }) }),
      /* @__PURE__ */ jsx10("span", { className: "pw-name", children: `Dismiss what isn’t a problem, then approve the list (${plural(findings, "finding")})` })
    ] }) });
  }
  if (n.dom && n.key) {
    return /* @__PURE__ */ jsx10("li", { children: /* @__PURE__ */ jsxs5("button", { type: "button", className: "pw-item", "data-id": `cases:${n.key}`, "data-cases": n.dom, onClick: onPick, children: [
      /* @__PURE__ */ jsx10("span", { className: "pw-meta", children: /* @__PURE__ */ jsx10("span", { className: "pw-high", children: "Look" }) }),
      /* @__PURE__ */ jsx10("span", { className: "pw-name", children: `Read the ${plural(n.n, "test case")} of ${n.key}${n.again ? " again: changed since checked" : ""}` })
    ] }) });
  }
  return /* @__PURE__ */ jsx10("li", { children: /* @__PURE__ */ jsxs5("button", { type: "button", className: "pw-item", "data-id": n.note, "data-key": n.note, onClick: onPick, children: [
    /* @__PURE__ */ jsxs5("span", { className: "pw-meta", children: [
      /* @__PURE__ */ jsx10("span", { className: "pw-kind", children: KIND[n.kind] || n.kind }),
      n.level === "high" ? /* @__PURE__ */ jsx10("span", { className: "pw-high", children: "Look" }) : null,
      n.on ? /* @__PURE__ */ jsx10("span", { className: "pw-on", children: `on ${shortOn(n.on)}` }) : null
    ] }),
    /* @__PURE__ */ jsx10("span", { className: "pw-name", children: /* @__PURE__ */ jsx10(Refs, { text: n.name || n.note, control: true }) })
  ] }) });
}
var rowKey = (n) => n.approve ? `approve:${n.approve.at}` : n.dom && n.key ? `cases:${n.key}` : n.note;
function ProgressWidget({ footRef }) {
  const shared = useReviewShared();
  const { index } = shared;
  const words = index ? index.words : null;
  const conn = useLive().connection;
  const state = index ? index.review : null;
  const [open, setOpen] = useState9(false);
  const [tab, setTab] = useState9("notes");
  const [menu, setMenu] = useState9(false);
  const [away, setAway] = useState9(false);
  const [openOnly, setOpenOnly] = useState9(() => document.documentElement.classList.contains("rv-open-only"));
  const [focused, setFocused] = useState9(null);
  const root = useRef5(null);
  const pill = useRef5(null);
  const closeBtn = useRef5(null);
  const more = useRef5(null);
  const allRead = useRef5(null);
  const tabNotes = useRef5(null);
  const tabQs = useRef5(null);
  const list = useRef5(null);
  const qList = useRef5(null);
  const view = state ? viewOf(state, index, words) : null;
  function showMenu(on, refocus) {
    flushSync3(() => setMenu(on));
    if (on) allRead.current.focus({ preventScroll: true });
    else if (refocus) more.current.focus({ preventScroll: true });
  }
  function selectTab(which, focus) {
    flushSync3(() => setTab(which));
    if (focus) (which === "qs" ? tabQs : tabNotes).current.focus({ preventScroll: true });
  }
  function openPanel() {
    flushSync3(() => {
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
    flushSync3(() => {
      setMenu(false);
      setOpen(false);
    });
    if (refocus) pill.current.focus({ preventScroll: true });
  }
  useEffect8(() => {
    const html = document.documentElement;
    html.classList.add("pw-on");
    const watch = new MutationObserver(() => setOpenOnly(html.classList.contains("rv-open-only")));
    watch.observe(html, { attributes: true, attributeFilter: ["class"] });
    return () => {
      html.classList.remove("pw-on");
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
  const onKey = useEffectEvent((e) => {
    if (e.key === "Escape" && open && !dialogOpen()) {
      e.preventDefault();
      closePanel(true);
    }
  });
  const onDown = useEffectEvent((e) => {
    if (open && root.current && !root.current.contains(e.target) && !dialogOpen()) closePanel(false);
  });
  const onAway = useEffectEvent((isAway) => {
    setAway(isAway);
    if (isAway && open) closePanel(false);
  });
  useEffect8(() => {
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
  function cardFor(key) {
    const all = document.querySelectorAll(`[data-accepts][data-target="${CSS.escape(`note:${key}`)}"]`);
    const filtering = document.documentElement.classList.contains("rv-open-only");
    for (const a of all) {
      if (a.closest("template, [data-preview], [data-copy], [hidden]")) continue;
      if (filtering && a.closest("[data-rv-done]")) continue;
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
  const pickNote = (e) => {
    const b = e.currentTarget;
    const dom = b.getAttribute("data-cases");
    if (dom) {
      const req = document.getElementById(dom);
      closePanel(false);
      if (req) show(req, "start", req.querySelector(":scope > [data-cases-fold]"));
      else pill.current.focus({ preventScroll: true });
      return;
    }
    const card = cardFor(b.getAttribute("data-key"));
    closePanel(false);
    if (card) show(card);
    else pill.current.focus({ preventScroll: true });
  };
  const pickQuestion = (target) => {
    closePanel(false);
    if (shared.openThread(target, null, pill.current)) return;
    const node = placeOf(target);
    if (node) show(node);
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
  return /* @__PURE__ */ jsxs5("div", { className: cls, hidden: !view, ref: root, children: [
    /* @__PURE__ */ jsxs5(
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
          /* @__PURE__ */ jsxs5("div", { className: "pw-head", children: [
            /* @__PURE__ */ jsxs5("div", { className: "pw-tabs", role: "tablist", "aria-label": "Lists", onKeyDown: onTabsKey, children: [
              /* @__PURE__ */ jsx10("button", { type: "button", className: "pw-tab", role: "tab", id: "pw-tab-notes", "aria-controls": "pw-pane-notes", "aria-selected": q ? "false" : "true", tabIndex: q ? -1 : 0, ref: tabNotes, onClick: () => selectTab("notes", true), children: `To decide (${v.rows.length})` }),
              /* @__PURE__ */ jsxs5("button", { type: "button", className: "pw-tab", role: "tab", id: "pw-tab-qs", "aria-controls": "pw-pane-qs", "aria-selected": q ? "true" : "false", tabIndex: q ? 0 : -1, ref: tabQs, onClick: () => selectTab("qs", true), children: [
                `Questions (${v.qs.length})`,
                v.nNew ? /* @__PURE__ */ jsx10("span", { className: "pw-dot", "aria-label": plural(v.nNew, "new reply", "new replies") }) : null
              ] })
            ] }),
            /* @__PURE__ */ jsx10("button", { type: "button", className: "pw-more", "aria-haspopup": "menu", "aria-expanded": menu ? "true" : "false", "aria-label": "More", hidden: !v.canClear, ref: more, onClick: () => showMenu(!menu), children: "⋯" }),
            /* @__PURE__ */ jsx10("button", { type: "button", className: "pw-close", "aria-label": "Close", ref: closeBtn, onClick: () => closePanel(true), children: "×" }),
            /* @__PURE__ */ jsx10("div", { className: "pw-menu", role: "menu", "aria-label": "More", hidden: !menu, onKeyDown: (e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                showMenu(false, true);
              }
            }, children: /* @__PURE__ */ jsx10(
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
          /* @__PURE__ */ jsxs5("div", { className: "pw-pane", role: "tabpanel", id: "pw-pane-notes", "aria-labelledby": "pw-tab-notes", hidden: q, children: [
            /* @__PURE__ */ jsx10("p", { className: "pw-title", id: "pw-title", children: v.title }),
            /* @__PURE__ */ jsx10("ul", { className: "pw-list", "aria-labelledby": "pw-title", hidden: !v.rows.length, ref: list, ...track("notes"), children: v.rows.map((n) => /* @__PURE__ */ jsx10(NoteRow, { n, findings: v.findings, onPick: pickNote }, rowKey(n))) }),
            /* @__PURE__ */ jsx10("p", { className: "pw-empty", hidden: !!v.rows.length, children: "Every note has a verdict or an answer, and the cases of every requirement rated Look are checked." })
          ] }),
          /* @__PURE__ */ jsxs5("div", { className: "pw-pane", role: "tabpanel", id: "pw-pane-qs", "aria-labelledby": "pw-tab-qs", hidden: !q, children: [
            /* @__PURE__ */ jsx10("p", { className: "pw-title", id: "pw-qtitle", children: v.qTitle }),
            /* @__PURE__ */ jsx10("ul", { className: "pw-list", "aria-labelledby": "pw-qtitle", hidden: !v.qs.length, ref: qList, ...track("qs"), children: v.qs.map((x) => /* @__PURE__ */ jsx10("li", { children: /* @__PURE__ */ jsxs5("button", { type: "button", className: `pw-item pw-q pw-q-${x.st}`, "data-id": x.q.id, "data-target": x.target, onClick: () => pickQuestion(x.target), children: [
              /* @__PURE__ */ jsxs5("span", { className: "pw-meta", children: [
                /* @__PURE__ */ jsx10("span", { className: `pw-qstate pw-st-${x.st}`, children: STATE[x.st] }),
                /* @__PURE__ */ jsx10("span", { className: "pw-on", children: `on ${x.on}` }),
                x.st === "waiting" && answeringText(x.q, words) ? /* @__PURE__ */ jsx10("span", { className: "pw-answering", children: answeringText(x.q, words) }) : null
              ] }),
              /* @__PURE__ */ jsx10("span", { className: "pw-name", children: /* @__PURE__ */ jsx10(Refs, { text: x.text, control: true }) })
            ] }) }, x.q.id)) }),
            /* @__PURE__ */ jsx10("p", { className: "pw-empty", hidden: !!v.qs.length, children: "No questions asked yet. Use Ask on any item." })
          ] }),
          /* @__PURE__ */ jsxs5("div", { className: "pw-foot", children: [
            /* @__PURE__ */ jsx10("button", { type: "button", className: "pw-filter", "aria-pressed": openOnly ? "true" : "false", onClick: () => document.documentElement.classList.toggle("rv-open-only"), children: "Hide finished items" }),
            /* @__PURE__ */ jsxs5("div", { className: "pw-extra", children: [
              v.stale ? /* @__PURE__ */ jsxs5("details", { className: "pw-stale", children: [
                /* @__PURE__ */ jsx10("summary", { children: `${v.stale.n} saved ${v.stale.n === 1 ? "entry points" : "entries point"} at things no longer in the ${words.work}` }),
                /* @__PURE__ */ jsxs5("ul", { children: [
                  v.stale.answers.map((s, i) => /* @__PURE__ */ jsx10("li", { children: /* @__PURE__ */ jsx10(Refs, { text: `Answer: ${s.reason}` }) }, `a${i}`)),
                  v.stale.questions.map((s, i) => /* @__PURE__ */ jsx10("li", { children: /* @__PURE__ */ jsx10(Refs, { text: `Question ${s.id}: ${s.reason}` }) }, `q${i}`))
                ] })
              ] }) : null,
              v.problems.map((p, i) => /* @__PURE__ */ jsx10("p", { className: "pw-problem", children: /* @__PURE__ */ jsx10(Refs, { text: p }) }, i))
            ] }),
            footRef ? /* @__PURE__ */ jsx10("span", { "data-rv-mount": "", ref: footRef }) : null
          ] })
        ]
      }
    ),
    /* @__PURE__ */ jsxs5("button", { type: "button", className: "pw-pill", "aria-expanded": open ? "true" : "false", "aria-controls": "pw-panel", "aria-label": v.pillLabel || void 0, ref: pill, onClick: () => {
      if (open) closePanel(true);
      else openPanel();
    }, children: [
      /* @__PURE__ */ jsxs5("span", { className: "pw-pill-row", children: [
        /* @__PURE__ */ jsx10("span", { className: "pw-pill-text", children: v.pillText }),
        /* @__PURE__ */ jsx10("span", { className: "pw-new", hidden: !v.nFresh, children: v.nFresh ? `${v.nFresh} new` : "" }),
        /* @__PURE__ */ jsx10("span", { className: "pw-flag", hidden: !v.notices, children: v.notices ? "!" : "" }),
        /* @__PURE__ */ jsx10("span", { className: "pw-offline", hidden: !off, children: conn.status === "expired" ? "Link expired" : "Offline" })
      ] }),
      /* @__PURE__ */ jsx10("span", { className: "pw-bar", "aria-hidden": "true", children: /* @__PURE__ */ jsx10("span", { className: "pw-fill", style: { width: v.fill } }) })
    ] })
  ] });
}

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

// src/ui/ThreadView.jsx
import { Fragment as Fragment7, jsx as jsx11, jsxs as jsxs6 } from "react/jsx-runtime";
var cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
var pageWords = () => wordsOf(typeof window !== "undefined" ? window.REVIEW_SERVER : null);
function Label({ who, iso, now, fresh }) {
  const w = when2(iso, now);
  return /* @__PURE__ */ jsxs6("p", { className: "th-k", children: [
    /* @__PURE__ */ jsx11("span", { className: "th-who", children: who }),
    w ? /* @__PURE__ */ jsx11("span", { className: "th-when", children: w }) : null,
    fresh ? /* @__PURE__ */ jsx11("span", { className: "th-new", children: "new" }) : null
  ] });
}
var Meta = ({ text }) => text ? /* @__PURE__ */ jsx11("p", { className: "th-meta", children: text }) : null;
function Outcome({ html, resolved, fresh, now }) {
  return /* @__PURE__ */ jsxs6("section", { className: "th-blk th-them th-outcome", children: [
    /* @__PURE__ */ jsx11(Label, { who: "Outcome", iso: resolved, now, fresh }),
    /* @__PURE__ */ jsx11(Html, { className: "th-body", html })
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
    return /* @__PURE__ */ jsx11("section", { className: "th-prop th-prop-off", "aria-label": "Proposed answer, dismissed", children: /* @__PURE__ */ jsxs6("p", { className: "th-prop-row", children: [
      "Proposed answer dismissed.",
      readOnly ? null : /* @__PURE__ */ jsxs6(Fragment7, { children: [
        " ",
        /* @__PURE__ */ jsx11(PropBtn, { action: "restore", q, p, text: "Show it again", off }),
        status
      ] })
    ] }) });
  }
  if (p.kind === "decision") return /* @__PURE__ */ jsx11(Decision, { item, q, p, status, now, readOnly, off });
  const hasRecorded = p.recorded && Object.keys(p.recorded).length;
  const used = p.used && when2(p.used, now);
  return /* @__PURE__ */ jsxs6("section", { className: `th-prop th-prop-${p.status}`, "aria-label": "Proposed answer", children: [
    /* @__PURE__ */ jsx11(Label, { who: "Proposed answer" }),
    /* @__PURE__ */ jsxs6("p", { className: "th-prop-on", children: [
      `${p.status === "used" || p.status === "changed" ? "For " : "Would record on "}${p.targetName}`,
      p.elsewhere ? /* @__PURE__ */ jsxs6(Fragment7, { children: [
        " ",
        /* @__PURE__ */ jsx11("strong", { children: "(not what you asked about)" })
      ] }) : null,
      ":"
    ] }),
    /* @__PURE__ */ jsx11(Fields, { f: p.fields }),
    p.status === "open" && p.replace ? /* @__PURE__ */ jsxs6(Fragment7, { children: [
      /* @__PURE__ */ jsx11("p", { className: "th-prop-on", children: "Recorded there now, which this would replace:" }),
      /* @__PURE__ */ jsx11(Fields, { f: p.recorded })
    ] }) : null,
    p.status === "stale" ? /* @__PURE__ */ jsxs6(Fragment7, { children: [
      /* @__PURE__ */ jsx11("p", { className: "th-prop-warn", children: `Out of date: ${p.reason}. ${p.gone ? "It can no longer be used." : "Check it with Edit first."}` }),
      hasRecorded ? /* @__PURE__ */ jsxs6(Fragment7, { children: [
        /* @__PURE__ */ jsx11("p", { className: "th-prop-on", children: "Recorded there now:" }),
        /* @__PURE__ */ jsx11(Fields, { f: p.recorded })
      ] }) : null
    ] }) : null,
    p.status === "used" ? /* @__PURE__ */ jsx11("p", { className: "th-prop-done", children: `Recorded${used ? ` ${used}` : ""}. Nothing else was changed.` }) : null,
    p.status === "changed" ? /* @__PURE__ */ jsx11("p", { className: "th-prop-done", children: "Recorded from this proposal, then changed by you." }) : null,
    !readOnly && (p.status === "open" || p.status === "stale") ? /* @__PURE__ */ jsxs6("div", { className: "th-prop-btns", children: [
      p.status === "open" ? /* @__PURE__ */ jsx11(PropBtn, { action: "use", q, p, text: item.propRetry === "use" ? "Retry" : p.replace ? "Replace" : "Use this", primary: true, off }) : null,
      p.gone ? null : /* @__PURE__ */ jsx11(PropBtn, { action: "edit", q, p, text: "Edit first", off }),
      /* @__PURE__ */ jsx11(PropBtn, { action: "dismiss", q, p, text: item.propRetry === "dismiss" ? "Retry dismiss" : "Dismiss", off }),
      status
    ] }) : null
  ] });
}
function Decision({ item, q, p, status, now, readOnly, off }) {
  const used = p.used && when2(p.used, now);
  return /* @__PURE__ */ jsxs6("section", { className: `th-prop th-prop-${p.status}`, "aria-label": "Where you decided it", children: [
    /* @__PURE__ */ jsx11(Label, { who: "Where you decided it" }),
    /* @__PURE__ */ jsx11(Fields, { f: p.fields }),
    p.status === "stale" ? /* @__PURE__ */ jsx11("p", { className: "th-prop-warn", children: `Out of date: ${p.reason}. It can no longer be used.` }) : null,
    p.status === "used" ? /* @__PURE__ */ jsx11("p", { className: "th-prop-done", children: `Recorded as decided by you${used ? ` ${used}` : ""}.` }) : null,
    !readOnly && p.status === "open" ? /* @__PURE__ */ jsxs6("div", { className: "th-prop-btns", children: [
      /* @__PURE__ */ jsx11(PropBtn, { action: "use", q, p, text: item.propRetry === "use" ? "Retry" : "That’s it", primary: true, off }),
      /* @__PURE__ */ jsx11(PropBtn, { action: "dismiss", q, p, text: item.propRetry === "dismiss" ? "Retry dismiss" : "Not this", off }),
      status
    ] }) : null
  ] });
}
function Question({ item, now, readOnly, off, words }) {
  const { q } = item;
  return /* @__PURE__ */ jsxs6("div", { className: "th-qa", "data-qid": q.id, children: [
    /* @__PURE__ */ jsxs6("section", { className: "th-blk th-you th-question", children: [
      /* @__PURE__ */ jsx11(Label, { who: "You asked", iso: q.asked, now }),
      /* @__PURE__ */ jsx11("p", { className: "th-text", children: q.text })
    ] }),
    q.replyHtml ? /* @__PURE__ */ jsxs6(Fragment7, { children: [
      /* @__PURE__ */ jsxs6("section", { className: `th-blk th-them th-reply${item.fresh ? " th-fresh" : ""}`, children: [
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
  return /* @__PURE__ */ jsxs6("div", { className: "th", children: [
    comment || outcomeHtml ? (
      // the comment and what was done about it are one group
      /* @__PURE__ */ jsxs6("div", { className: "th-qa", children: [
        comment ? /* @__PURE__ */ jsxs6("section", { className: "th-blk th-you th-comment", children: [
          /* @__PURE__ */ jsx11(Label, { who: "You commented" }),
          /* @__PURE__ */ jsx11("p", { className: "th-text", children: comment })
        ] }) : null,
        outcomeHtml ? /* @__PURE__ */ jsx11(Outcome, { html: outcomeHtml, resolved, fresh: outcomeFresh, now }) : null
      ] })
    ) : null,
    questions.map((x, i) => /* @__PURE__ */ jsx11(Question, { item: x, now, readOnly, off: propsOff, words }, x.q.id || i))
  ] });
}
export {
  Attention,
  CSS2 as CSS,
  ProgressWidget,
  ReviewBars,
  Sidebar,
  ThreadView,
  TopBars2 as TopBars,
  UpdateNotice2 as UpdateNotice
};

// Built by scripts/build.mjs (npm run build). Do not edit.

// src/client/hub/ReviewList.jsx
import { BadgeCheck, Package, PencilLine, Server, Workflow } from "lucide-react";
import useLocalStorageState from "use-local-storage-state";

// src/client/hub/listing.mjs
var text = (a, b) => a.localeCompare(b);
var byName = (a, b) => text(a.title, b.title) || text(a.name, b.name);
var latest = (key) => (a, b) => text(b[key] ?? "", a[key] ?? "") || byName(a, b);
function toReview(cards) {
  const waits = cards.filter((c) => c.left > 0).sort(latest("waitingSince"));
  const rest = cards.filter((c) => !(c.left > 0)).sort(latest("updated"));
  return [
    { key: "waits", title: "Needs your review", cards: waits },
    { key: "rest", title: "Nothing left to decide", cards: rest }
  ].filter((g) => g.cards.length);
}
function byType(cards) {
  const kinds = /* @__PURE__ */ new Map();
  for (const c of cards) kinds.set(c.kind ?? "", [...kinds.get(c.kind ?? "") ?? [], c]);
  return [...kinds].sort(([a], [b]) => (a === "") - (b === "") || text(a, b)).map(([kind, list]) => ({ key: `kind-${kind}`, title: kind || "Can’t be read", cards: list.sort(byName) }));
}
function bySolution(cards) {
  const wholes = new Map(cards.filter((c) => c.whole).map((c) => [c.name, c]));
  const names = [.../* @__PURE__ */ new Set([...wholes.keys(), ...cards.flatMap((c) => c.partOf)])].sort(text);
  const groups = names.map((name) => ({ key: `in-${name}`, title: name, whole: wholes.get(name) ?? null, cards: cards.filter((c) => !c.whole && c.partOf.includes(name)).sort(byName) }));
  const loose = cards.filter((c) => !c.whole && !c.partOf.length).sort(byName);
  return loose.length ? [...groups, { key: "loose", title: "In no solution", cards: loose }] : groups;
}
var VIEWS = [
  { key: "review", label: "Latest to need review", list: toReview },
  { key: "modified", label: "Latest modified", list: (cards) => [{ key: "all", cards: [...cards].sort(latest("updated")) }] },
  { key: "type", label: "By type", list: byType },
  { key: "solution", label: "By solution", list: bySolution }
];
var viewOf = (key) => VIEWS.find((v) => v.key === key) ?? VIEWS[0];

// src/client/hub/ReviewList.jsx
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
var ICON = { size: 15, "aria-hidden": "true", focusable: "false" };
var KindIcon = ({ kind }) => {
  const C = /library/i.test(kind) ? Package : /service/i.test(kind) ? Server : Workflow;
  return /* @__PURE__ */ jsx(C, { ...ICON });
};
function statusOf(card) {
  const s = card.status;
  if (!s) return null;
  if (!s.draft) return { text: s.text, draft: false, title: "The agent has approved the files" };
  if (card.left === 0) return { text: `${s.text}, with the agent`, draft: true, title: "Nothing here waits for you. The files stay drafts until the agent has acted on the answers and approved them." };
  return { text: s.text, draft: true, title: "Drafts: there is still something to decide" };
}
function Card({ card }) {
  const kind = card.kind ?? "";
  const status = statusOf(card);
  const { left, open } = card;
  return /* @__PURE__ */ jsxs("div", { className: "card", title: card.dir ?? "", children: [
    /* @__PURE__ */ jsxs("a", { className: "card-link", href: `/${encodeURIComponent(card.name)}/`, children: [
      /* @__PURE__ */ jsxs("span", { className: "kind", children: [
        /* @__PURE__ */ jsx(KindIcon, { kind }),
        kind
      ] }),
      /* @__PURE__ */ jsx("span", { className: "title", children: card.title })
    ] }),
    /* @__PURE__ */ jsxs("span", { className: "chips", children: [
      status && /* @__PURE__ */ jsxs("span", { className: status.draft ? "chip draft" : "chip", title: status.title, children: [
        status.draft ? /* @__PURE__ */ jsx(PencilLine, { ...ICON }) : /* @__PURE__ */ jsx(BadgeCheck, { ...ICON }),
        status.text
      ] }),
      left != null && /* @__PURE__ */ jsx("span", { className: left ? "chip left" : "chip", children: left ? `${left} left to decide` : "All decided" }),
      open > 0 && /* @__PURE__ */ jsx("span", { className: "chip", children: `${open} open question${open === 1 ? "" : "s"}` })
    ] }),
    /* @__PURE__ */ jsxs("span", { className: "meta", children: [
      card.updated ? `Updated ${card.updated}` : "",
      /* @__PURE__ */ jsx("span", { className: "dir", children: card.dir ?? "" })
    ] })
  ] });
}
var Cards = ({ cards, className }) => /* @__PURE__ */ jsx("ul", { className, children: cards.map((c) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsx(Card, { card: c }) }, c.name)) });
function Whole({ group }) {
  return /* @__PURE__ */ jsxs("section", { "aria-label": group.title, children: [
    /* @__PURE__ */ jsx("h2", { children: group.title }),
    group.whole && /* @__PURE__ */ jsx(Card, { card: group.whole }),
    group.cards.length > 0 && /* @__PURE__ */ jsx(Cards, { cards: group.cards, className: "parts" })
  ] });
}
function Group({ group }) {
  if ("whole" in group) return /* @__PURE__ */ jsx(Whole, { group });
  if (!group.title) return /* @__PURE__ */ jsx(Cards, { cards: group.cards });
  return /* @__PURE__ */ jsxs("section", { "aria-label": group.title, children: [
    /* @__PURE__ */ jsx("h2", { children: group.title }),
    /* @__PURE__ */ jsx(Cards, { cards: group.cards })
  ] });
}
function Views({ view, choose }) {
  return /* @__PURE__ */ jsxs("fieldset", { className: "views", children: [
    /* @__PURE__ */ jsx("legend", { children: "List by" }),
    VIEWS.map((v) => /* @__PURE__ */ jsxs("label", { className: "view", children: [
      /* @__PURE__ */ jsx("input", { type: "radio", name: "view", value: v.key, checked: v === view, onChange: () => choose(v.key) }),
      v.label
    ] }, v.key))
  ] });
}
function ReviewList({ cards, live = null }) {
  const [kept, keep] = useLocalStorageState("review-index-view", { defaultValue: VIEWS[0].key });
  const view = viewOf(kept);
  return /* @__PURE__ */ jsxs("main", { children: [
    /* @__PURE__ */ jsx("h1", { children: "Specs and reviews" }),
    live && /* @__PURE__ */ jsx("p", { className: "live", role: "status", children: live }),
    cards.length ? /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsx(Views, { view, choose: keep }),
      view.list(cards).map((g) => /* @__PURE__ */ jsx(Group, { group: g }, g.key))
    ] }) : /* @__PURE__ */ jsx("p", { children: "No spec was found, and no folder is being reviewed." })
  ] });
}
export {
  ReviewList,
  statusOf
};

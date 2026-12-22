// Built by scripts/build.mjs (npm run build). Do not edit.

// src/client/hub/ReviewList.jsx
import { BadgeCheck, Package, PencilLine, Server, Workflow } from "lucide-react";
import { jsx, jsxs } from "react/jsx-runtime";
var ICON = { size: 15, "aria-hidden": "true", focusable: "false" };
var KindIcon = ({ kind }) => {
  const C = /library/i.test(kind) ? Package : /service/i.test(kind) ? Server : Workflow;
  return /* @__PURE__ */ jsx(C, { ...ICON });
};
function statusOf(card) {
  const s = card.status;
  if (!s) return null;
  if (!s.draft) return { text: s.text, draft: false, title: "The agent has approved the files" };
  if (card.left === 0) return { text: `${s.text}, with the agent`, draft: true, title: "Everything is decided. The files stay drafts until the agent has acted on the answers and approved them." };
  return { text: s.text, draft: true, title: "Drafts: there is still something to decide" };
}
function Card({ card }) {
  const kind = card.kind ?? "";
  const status = statusOf(card);
  const { left, open } = card;
  return /* @__PURE__ */ jsxs("li", { className: "card", title: card.dir ?? "", children: [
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
function ReviewList({ cards, live = null }) {
  return /* @__PURE__ */ jsxs("main", { children: [
    /* @__PURE__ */ jsx("h1", { children: "Reviews" }),
    live && /* @__PURE__ */ jsx("p", { className: "live", role: "status", children: live }),
    cards.length ? /* @__PURE__ */ jsx("ul", { children: cards.map((c) => /* @__PURE__ */ jsx(Card, { card: c }, c.name)) }) : /* @__PURE__ */ jsx("p", { children: "No folder is being reviewed." })
  ] });
}
export {
  ReviewList,
  statusOf
};

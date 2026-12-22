// Built by scripts/build.mjs (npm run build). Do not edit.

// src/doc/ErrorPage.jsx
import { jsx, jsxs } from "react/jsx-runtime";
function ErrorPage({ message }) {
  return /* @__PURE__ */ jsxs("main", { children: [
    /* @__PURE__ */ jsx("h1", { children: "The page can’t be rendered" }),
    /* @__PURE__ */ jsx("p", { children: "Fix the file and save it; this page reloads by itself." }),
    /* @__PURE__ */ jsx("pre", { children: message })
  ] });
}
export {
  ErrorPage
};

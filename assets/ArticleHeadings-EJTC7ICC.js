import {
  require_jsx_runtime,
  require_react
} from "./chunk-N6UGQIPG.js";
import {
  __toESM
} from "./chunk-JSBRDJBE.js";

// node_modules/@designcodeio/threeui/lib-dist/shaders/article-headings/ArticleHeadings.js
var import_jsx_runtime = __toESM(require_jsx_runtime(), 1);
var import_react = __toESM(require_react(), 1);

// node_modules/@designcodeio/threeui/lib-dist/shaders/article-headings/articleHeadingDecode.js
var h = "#%&@$/\\<>*+=~ABCDEFGHKMNPRSTUVWXYZ0123456789";
var A = (i, n, o) => Math.max(n, Math.min(o, i));
var O = (i) => 1 - Math.pow(1 - i, 2);
function F(i, n) {
  const o = /* @__PURE__ */ new Set(), E = /* @__PURE__ */ new Map(), N = window.matchMedia("(prefers-reduced-motion: reduce)").matches, D = (d, s2) => {
    if (N) return;
    const m = [], M = (a2) => {
      for (const t of a2.childNodes)
        if (t.nodeType === Node.TEXT_NODE && t.textContent?.trim()) {
          const r = t, e2 = r.textContent ?? "";
          E.set(r, e2), m.push({ node: r, original: e2 });
        } else t.nodeType === Node.ELEMENT_NODE && M(t);
    };
    M(d);
    const T = m.reduce((a2, t) => a2 + t.original.length, 0), x = performance.now() + s2, g = (a2) => {
      const t = A((a2 - x) / Math.max(1, n.duration), 0, 1);
      if (a2 < x) {
        const e2 = requestAnimationFrame(g);
        o.add(e2);
        return;
      }
      let r = Math.floor(O(t) * T);
      for (const e2 of m) {
        const f = e2.original.length, c = A(r, 0, f);
        if (r -= c, c >= f) {
          e2.node.textContent = e2.original;
          continue;
        }
        let u2 = e2.original.slice(0, c);
        const C = Math.min(f - c, Math.round(n.scrambleLength));
        for (let l2 = 0; l2 < C; l2 += 1) {
          const p = e2.original[c + l2];
          u2 += p === " " || Math.random() < n.preserveChance ? p : h[Math.random() * h.length | 0];
        }
        u2 += e2.original.slice(c + C).replace(/\S/g, (l2) => Math.random() < n.tailChance ? h[Math.random() * h.length | 0] : l2), e2.node.textContent = u2;
      }
      if (t < 1) {
        const e2 = requestAnimationFrame(g);
        o.add(e2);
      }
    }, w = requestAnimationFrame(g);
    o.add(w);
  };
  return i.querySelectorAll("[data-article-heading]").forEach((d, s2) => {
    D(d, s2 * n.stagger);
  }), () => {
    o.forEach(cancelAnimationFrame), E.forEach((d, s2) => {
      s2.textContent = d;
    });
  };
}

// node_modules/@designcodeio/threeui/lib-dist/shaders/article-headings/ArticleHeadings.js
var s = {
  mode: "dark",
  duration: 560,
  stagger: 140,
  scrambleLength: 10,
  preserveChance: 0.3,
  tailChance: 0.18
};
function u({ mode: o = s.mode, className: t = "", ...d }) {
  const r = (0, import_react.useRef)(null), i = o === "light" ? "light" : "dark", n = { ...s, ...d };
  return (0, import_react.useEffect)(() => {
    const c = r.current;
    if (c)
      return F(c, n);
  }, [n.duration, n.preserveChance, n.scrambleLength, n.stagger, n.tailChance]), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "div",
    {
      ref: r,
      className: `article-headings-component article-headings-component--${i}${t ? ` ${t}` : ""}`,
      "data-mode": i,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "article-headings-component__header", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "FIELD NOTES" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "02 ENTRIES" })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", { className: "article-headings-component__entry", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "article-headings-component__index", children: "01" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { "data-article-heading": true, children: "Context Is Infrastructure, Not a Prompt" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "article-headings-component__meta", children: "SYSTEMS NOTE \xB7 8 MIN" })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", { className: "article-headings-component__entry", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "article-headings-component__index", children: "02" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { "data-article-heading": true, children: "The Last Mile Is Verification" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "article-headings-component__meta", children: "FIELD GUIDE \xB7 11 MIN" })
        ] })
      ]
    }
  );
}
export {
  s as ARTICLE_HEADINGS_DEFAULTS,
  u as ArticleHeadings
};

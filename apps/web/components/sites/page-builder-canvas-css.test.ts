import assert from "node:assert/strict";
import test from "node:test";
import { CANVAS_CHROME_CSS, canvasLanguage, scopeSiteCss } from "./page-builder-canvas-css";

const css = `
:root{color-scheme:light;--app-card:#fff}
.site-body{margin:0;font-family:system-ui}
.site-content h1,.site-content h2{margin:0}
.site-content .button{display:inline-flex}
@media (max-width:820px){.site-content .site-columns{grid-template-columns:repeat(min(var(--cols,1),2),minmax(0,1fr))}}
@media (max-width:640px){.site-shell{padding:12px}.site-content h1{font-size:2.35rem}}
@media (prefers-reduced-motion:reduce){.site-content .button{transition:none}}
`;

test("every rule is prefixed with the canvas scope; the root and body map to it", () => {
  const out = scopeSiteCss(css, ".sc-canvas");
  assert.match(out, /^\.sc-canvas\{color-scheme:light;--app-card:#fff\}/);
  assert.match(out, /\.sc-canvas\{margin:0;font-family:system-ui\}/);
  assert.match(out, /\.sc-canvas \.site-content h1,\.sc-canvas \.site-content h2\{margin:0\}/);
  assert.match(out, /\.sc-canvas \.site-content \.button\{display:inline-flex\}/);
});

test("max-width media rules apply to the matching device frames only", () => {
  const out = scopeSiteCss(css, ".sc-canvas");
  assert.match(
    out,
    /\.sc-canvas\[data-bp="tablet"\] \.site-content \.site-columns,\.sc-canvas\[data-bp="phone"\] \.site-content \.site-columns\{/,
  );
  assert.match(out, /\.sc-canvas\[data-bp="phone"\] \.site-shell\{padding:12px\}/);
  assert.doesNotMatch(out, /\[data-bp="tablet"\] \.site-shell/);
});

test("other at-rules are dropped and nothing escapes the scope", () => {
  const out = scopeSiteCss(css, ".sc-canvas");
  assert.doesNotMatch(out, /reduced-motion|transition:none/);
  for (const line of out.split("\n")) assert.ok(line.startsWith(".sc-canvas"), line);
});

test("global style rules scope the same way", () => {
  const out = scopeSiteCss(
    ":root{--site-font:serif}\n.site-body{font-family:var(--site-font)}\n.site-shell{max-width:var(--site-content-width)}\n",
  );
  assert.match(out, /\.sc-canvas \.site-shell\{max-width:var\(--site-content-width\)\}/);
});

import { publicSiteCss } from "../../lib/sites/snapshot-style";

test("the real published stylesheet scopes cleanly and keeps the new block styles", () => {
  const out = scopeSiteCss(publicSiteCss());
  for (const line of out.split("\n")) assert.ok(line.startsWith(".sc-canvas"), line.slice(0, 60));
  assert.match(out, /\.sc-canvas \.site-content \.faq/);
  assert.match(out, /\.sc-canvas \.site-content \.testimonial/);
  assert.match(out, /\.sc-canvas\[data-bp="phone"\] \.site-content \.site-columns\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.doesNotMatch(out, /(^|[,}])\s*:root|(^|[,}])\.site-body/);
});

test("viewport units become container units so device frames size from the frame", () => {
  const out = scopeSiteCss(publicSiteCss());
  assert.match(out, /\.sc-canvas \.site-shell\{[^}]*clamp\(24px,6cqw,72px\)/);
  assert.doesNotMatch(out, /\d\.?\d*vw\b/);
  assert.match(CANVAS_CHROME_CSS, /\.sc-canvas\{container-type:inline-size\}/);
  assert.equal(scopeSiteCss(".a{width:12.5vw;margin:2vwx}", ".s").includes("12.5cqw"), true);
});

test("the canvas language follows global.lang with an explicit direction", () => {
  assert.deepEqual(canvasLanguage({}), { lang: "en", dir: "ltr" });
  assert.deepEqual(canvasLanguage(undefined), { lang: "en", dir: "ltr" });
  assert.deepEqual(canvasLanguage({ "global.lang": "ar" }), { lang: "ar", dir: "rtl" });
  assert.deepEqual(canvasLanguage({ "global.lang": "he-IL" }), { lang: "he-IL", dir: "rtl" });
  assert.deepEqual(canvasLanguage({ "global.lang": "fr" }), { lang: "fr", dir: "ltr" });
  assert.deepEqual(canvasLanguage({ "global.lang": "not a tag!" }), { lang: "en", dir: "ltr" });
});

test("the brand theme scopes with the same selectors the page uses", async () => {
  const { themeCss } = await import("../../lib/sites/brand-theme");
  const out = scopeSiteCss(
    themeCss({
      colors: [{ name: "Primary", hex: "#123456" }],
      fontFamily: "Georgia",
      logoUrl: null,
      styles: [],
    } as never),
  );
  assert.match(out, /^\.sc-canvas\{--brand-color-1:#123456;--brand-font:Georgia\}/);
  assert.match(out, /\.sc-canvas \.site-content \.button\{background:var\(--brand-color-1,#18181b\)/);
  assert.match(out, /\.sc-canvas\{font-family:var\(--brand-font/);
});

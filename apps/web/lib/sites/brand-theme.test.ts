import assert from "node:assert/strict";
import test from "node:test";
import { safeLogoUrl, themeCss } from "./brand-theme";

const tokens = {
  colors: [
    { name: "Primary", hex: "#123456" },
    { name: "Bad", hex: "red;}body{display:none" },
  ],
  fontFamily: "Georgia",
  logoUrl: null,
  styles: [{ label: "Heading 1", fontFamily: "Georgia", fontSize: 40, fontWeight: 700 }],
};

test("theme rules carry the published prefixes so they outrank the default styles", () => {
  const css = themeCss(tokens as never);
  assert.match(css, /:root\{--brand-color-1:#123456;--brand-font:Georgia\}/);
  assert.match(css, /\.site-body\{font-family:var\(--brand-font/);
  assert.match(css, /\.site-content \.button\{background:var\(--brand-color-1/);
  assert.match(css, /\.site-content h1\{font-family:Georgia;font-size:40px;font-weight:700\}/);
  assert.doesNotMatch(css, /display:none/);
});

test("no tokens, no theme; logos must be https without quotes", () => {
  assert.equal(themeCss(null), "");
  assert.equal(safeLogoUrl("https://cdn.example.com/a.png"), "https://cdn.example.com/a.png");
  assert.equal(safeLogoUrl("http://cdn.example.com/a.png"), null);
  assert.equal(safeLogoUrl('https://x.test/a.png"onerror="1'), null);
  assert.equal(safeLogoUrl(null), null);
});

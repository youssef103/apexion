import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({ resolve(specifier, context, nextResolve) {
  try { return nextResolve(specifier, context); }
  catch (error) {
    if (specifier.startsWith(".") && !/\.(?:ts|js|json)$/i.test(specifier)) return nextResolve(`${specifier}.ts`, context);
    throw error;
  }
} });

const { normalizeBrandTokens } = await import("./brand-board-tokens.ts");

test("keeps the current shape", () => {
  const out = normalizeBrandTokens({
    colors: [{ name: "Ink", hex: "#18181b" }],
    fontFamily: "Georgia",
    styles: [{ label: "Heading", fontFamily: "Georgia", fontSize: 32, fontWeight: 600 }],
    logoUrl: "https://x.test/logo.png",
  });
  assert.deepEqual(out.colors, [{ name: "Ink", hex: "#18181B" }]);
  assert.equal(out.fontFamily, "Georgia");
  assert.equal(out.styles.length, 1);
  assert.equal(out.logoUrl, "https://x.test/logo.png");
});

test("reads the legacy {fonts, colors} object-map shape", () => {
  const out = normalizeBrandTokens({
    fonts: { heading: "Inter", body: "Lora" },
    colors: { primary: "#112233", accent: "#445566" },
  });
  assert.deepEqual(out.colors, [
    { name: "primary", hex: "#112233" },
    { name: "accent", hex: "#445566" },
  ]);
  assert.equal(out.fontFamily, "Inter");
  assert.deepEqual(out.styles.map((s) => s.label), ["Heading", "Body"]);
});

test("malformed rows degrade to empty tokens instead of throwing", () => {
  for (const bad of [null, undefined, 42, "x", [], { colors: 7, fonts: "no" }]) {
    const out = normalizeBrandTokens(bad);
    assert.deepEqual(out.colors, []);
    assert.equal(out.fontFamily, "Arial");
    assert.equal(out.logoUrl, null);
  }
});

test("drops invalid colours, http logos and caps at 10 colours / 12 styles", () => {
  const out = normalizeBrandTokens({
    colors: Array.from({ length: 14 }, (_, i) => ({ name: `c${i}`, hex: i === 0 ? "red" : "#ABCDEF" })),
    styles: Array.from({ length: 20 }, (_, i) => ({ label: `s${i}`, fontFamily: "A", fontSize: 12, fontWeight: 400 })),
    logoUrl: "http://insecure.test/a.png",
    logos: { logo1: "https://ok.test/a.png", onDark: "javascript:alert(1)" },
  });
  assert.equal(out.colors.length, 10);
  assert.equal(out.styles.length, 12);
  assert.equal(out.logoUrl, null);
  assert.deepEqual(out.logos, { logo1: "https://ok.test/a.png" });
});

import assert from "node:assert/strict";
import test from "node:test";
import { WIDGET_COLORS } from "@systemcraft/shared";
import { buttonColors, formatContrastRatio } from "./appearance.ts";

test("every preset accent keeps white button text at WCAG AA", () => {
  for (const color of WIDGET_COLORS) {
    const colors = buttonColors(color);
    assert.equal(colors.foreground, "#ffffff", color);
    assert.ok(colors.meetsAA, color);
  }
});

test("a light custom accent switches to dark button text", () => {
  const colors = buttonColors("#fde047");
  assert.equal(colors.foreground, "#0a0a0a");
  assert.ok(colors.meetsAA);
});

test("rounds the contrast ratio down", () => {
  assert.equal(formatContrastRatio(4.49), "4.4");
  assert.equal(formatContrastRatio(21), "21.0");
});

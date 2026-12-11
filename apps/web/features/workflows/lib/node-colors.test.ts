import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultNodeColor,
  NODE_COLOR_PRESETS,
  parseHexColor,
} from "./node-colors.ts";

test("a step with no color starts the picker on its type's default", () => {
  assert.equal(defaultNodeColor("trigger"), "#0284c7");
  assert.equal(defaultNodeColor("action"), "#7c3aed");
  for (const preset of NODE_COLOR_PRESETS) {
    assert.equal(parseHexColor(preset.value), preset.value);
  }
});

test("parseHexColor keeps the last good color while a value is half typed", () => {
  assert.equal(parseHexColor("#"), null);
  assert.equal(parseHexColor("#22"), null);
  assert.equal(parseHexColor("#22c55"), null);
  assert.equal(parseHexColor("22c55e"), null);
  assert.equal(parseHexColor("#22c55e"), "#22c55e");
  assert.equal(parseHexColor(" #22C55E "), "#22c55e");
  assert.equal(parseHexColor("#2c5"), "#22cc55");
});

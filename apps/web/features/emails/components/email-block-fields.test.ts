import assert from "node:assert/strict";
import test from "node:test";
import { normalizeBoundedNumber } from "./email-block-fields-logic";

test("bounded numeric input clamps only the committed value", () => {
  assert.equal(normalizeBoundedNumber("120", 10, 100, 10), 100);
  assert.equal(normalizeBoundedNumber("", 10, 100, 10), 10);
  assert.equal(normalizeBoundedNumber("34.6", 10, 100, 10), 35);
});

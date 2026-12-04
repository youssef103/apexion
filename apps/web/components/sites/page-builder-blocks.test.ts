import assert from "node:assert/strict";
import test from "node:test";
import { PAGE_BUILDER_BLOCK_TYPES } from "./page-builder-blocks";

test("page builder exposes every schema block, including forms, in Quick add", () => {
  assert.deepEqual(PAGE_BUILDER_BLOCK_TYPES, [
    "heading",
    "text",
    "button",
    "image",
    "form",
    "video",
    "divider",
    "spacer",
    "countdown",
  ]);
});

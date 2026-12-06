import assert from "node:assert/strict";
import test from "node:test";
import { canChangeCreateDialogOpen } from "./create-dialog-logic";

test("a pending create cannot be dismissed before navigation completes", () => {
  assert.equal(canChangeCreateDialogOpen(true, false), false);
  assert.equal(canChangeCreateDialogOpen(true, true), true);
  assert.equal(canChangeCreateDialogOpen(false, false), true);
});

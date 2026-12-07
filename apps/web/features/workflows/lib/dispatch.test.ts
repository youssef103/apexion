import assert from "node:assert/strict";
import test from "node:test";
import type { dispatchWorkflowTriggers } from "./dispatch.ts";

type DispatchTriggerKind = Parameters<
  typeof dispatchWorkflowTriggers
>[0]["triggerKind"];

const knownTrigger: DispatchTriggerKind = "contactCreated";
// @ts-expect-error Unregistered trigger names must not reach the dispatcher.
const unknownTrigger: DispatchTriggerKind = "notAWorkflowTrigger";

test("dispatch input accepts registered trigger kinds", () => {
  assert.equal(knownTrigger, "contactCreated");
  assert.equal(unknownTrigger, "notAWorkflowTrigger");
});

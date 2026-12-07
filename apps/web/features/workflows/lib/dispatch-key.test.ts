import assert from "node:assert/strict";
import test from "node:test";
import { workflowTriggerIdempotencyKey } from "./dispatch-key";

test("capture events remain distinct when mapped values truncate the data key", () => {
  const longAnswers = Object.fromEntries(
    Array.from({ length: 10 }, (_, index) => [
      `field-${index}`,
      "x".repeat(80),
    ]),
  );
  const common = {
    workflowId: "workflow-1",
    triggerKind: "formSubmitted",
    contactKey: "ada@example.com",
  };
  const first = workflowTriggerIdempotencyKey({
    ...common,
    data: {
      ...longAnswers,
      objectId: "form-one",
      mappedContactValues: { "contact.first_name": "Ada" },
    },
  });
  const second = workflowTriggerIdempotencyKey({
    ...common,
    data: {
      ...longAnswers,
      objectId: "form-two",
      mappedContactValues: { "contact.first_name": "Ada" },
    },
  });
  assert.notEqual(first, second);
});

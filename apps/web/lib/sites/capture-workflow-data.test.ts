import assert from "node:assert/strict";
import test from "node:test";
import { captureWorkflowPayload } from "./capture-workflow-data";

test("capture workflow payload includes validated mapped values separately from answers", () => {
  assert.deepEqual(
    captureWorkflowPayload(
      "object-1",
      { "field-1": "Ada" },
      { "contact.first_name": "Ada" },
      "ada@example.com",
    ),
    {
      objectId: "object-1",
      "field-1": "Ada",
      email: "ada@example.com",
      mappedContactValues: { "contact.first_name": "Ada" },
    },
  );
});

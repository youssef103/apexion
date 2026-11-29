import assert from "node:assert/strict";
import test from "node:test";
import { emptyWorkflowDocument, workflowDocumentSchema } from "./workflows.ts";

test("documents saved before groups existed still parse, with no groups", () => {
  const legacy = emptyWorkflowDocument();
  const parsed = workflowDocumentSchema.parse(
    Object.fromEntries(
      Object.entries(legacy).filter(([key]) => key !== "groups"),
    ),
  );
  assert.deepEqual(parsed.groups, []);
});

test("a group keeps its label, color, position and size", () => {
  const document = emptyWorkflowDocument();
  const parsed = workflowDocumentSchema.parse({
    ...document,
    groups: [
      {
        id: "g1",
        label: "Installation loop",
        color: "#f59e0b",
        position: { x: 40, y: 80 },
        size: { width: 400, height: 260 },
      },
    ],
  });
  assert.equal(parsed.groups[0]?.label, "Installation loop");
  assert.equal(parsed.groups[0]?.size.width, 400);
});

test("a group that is too small or too large is rejected", () => {
  const document = emptyWorkflowDocument();
  const base = {
    id: "g1",
    label: "x",
    color: "#f59e0b",
    position: { x: 0, y: 0 },
  };
  for (const size of [
    { width: 10, height: 200 },
    { width: 9000, height: 200 },
  ]) {
    assert.equal(
      workflowDocumentSchema.safeParse({
        ...document,
        groups: [{ ...base, size }],
      }).success,
      false,
    );
  }
});

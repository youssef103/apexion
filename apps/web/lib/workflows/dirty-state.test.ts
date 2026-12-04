import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultConfigForKind,
  workflowDocumentSchema,
  WORKFLOW_STEP_TIMEOUT,
  type WorkflowDocument,
  type WorkflowNode,
} from "@systemcraft/shared";
import {
  createWorkflowBaseline,
  isWorkflowDirty,
} from "./dirty-state.ts";

const TRIGGER_ID = "11111111-1111-4111-8111-111111111111";
const WAIT_ID = "22222222-2222-4222-8222-222222222222";
const EDGE_ID = "33333333-3333-4333-8333-333333333333";
const NAME = "Appointment Confirmation";

/** A stored workflow exactly as the server returns it: defaults are filled. */
function savedWorkflow(): WorkflowDocument {
  return workflowDocumentSchema.parse({
    kind: "workflow",
    version: 1,
    settings: { autoSave: false },
    nodes: [
      {
        id: TRIGGER_ID,
        type: "trigger",
        kind: "appointmentBooked",
        name: "Customer booked appointment",
        position: { x: 0, y: 0 },
        config: { name: "Customer booked appointment" },
      },
      {
        id: WAIT_ID,
        type: "action",
        kind: "wait",
        name: "Wait 1 day",
        position: { x: 0, y: 160 },
        config: { timePeriod: 1, unit: "days" },
      },
    ],
    edges: [{ id: EDGE_ID, source: TRIGGER_ID, target: WAIT_ID }],
  });
}

/**
 * What the builder holds after mounting: every optional field and default the
 * editor renders is materialised, even where the saved JSON omitted it.
 */
function expanded(document: WorkflowDocument): WorkflowDocument {
  return {
    ...document,
    stickyNotes: document.stickyNotes ?? [],
    groups: document.groups ?? [],
    arrowStyle: document.arrowStyle ?? "auto",
    nodes: document.nodes.map(
      (node): WorkflowNode => ({
        ...node,
        position: node.position ?? { x: 0, y: 0 },
        config: { ...defaultConfigForKind(node.kind), ...node.config },
        shape: node.shape ?? "rounded",
        timeoutMs:
          node.type === "action"
            ? (node.timeoutMs ?? WORKFLOW_STEP_TIMEOUT.defaultMs)
            : node.timeoutMs,
      }),
    ),
  };
}

test("a saved workflow hydrates as not dirty", () => {
  const saved = savedWorkflow();
  const baseline = createWorkflowBaseline(saved, NAME);

  assert.equal(isWorkflowDirty(baseline, saved, NAME), false);
});

test("defaults materialized by the builder are not edits", () => {
  const saved = savedWorkflow();
  const baseline = createWorkflowBaseline(saved, NAME);

  assert.equal(isWorkflowDirty(baseline, expanded(saved), NAME), false);
});

test("changing a step config marks the workflow dirty", () => {
  const saved = savedWorkflow();
  const baseline = createWorkflowBaseline(saved, NAME);
  const edited: WorkflowDocument = {
    ...saved,
    nodes: saved.nodes.map((node) =>
      node.id === WAIT_ID
        ? { ...node, config: { ...node.config, timePeriod: 2 } }
        : node,
    ),
  };

  assert.equal(isWorkflowDirty(baseline, edited, NAME), true);
});

test("moving a node marks the workflow dirty", () => {
  const saved = savedWorkflow();
  const baseline = createWorkflowBaseline(saved, NAME);
  const edited: WorkflowDocument = {
    ...saved,
    nodes: saved.nodes.map((node) =>
      node.id === WAIT_ID
        ? { ...node, position: { x: 40, y: 240 } }
        : node,
    ),
  };

  assert.equal(isWorkflowDirty(baseline, edited, NAME), true);
});

test("renaming the workflow marks it dirty", () => {
  const saved = savedWorkflow();
  const baseline = createWorkflowBaseline(saved, NAME);

  assert.equal(isWorkflowDirty(baseline, saved, `${NAME} edited`), true);
});

test("collection order does not count as an edit", () => {
  const saved = savedWorkflow();
  const baseline = createWorkflowBaseline(saved, NAME);
  const reordered: WorkflowDocument = {
    ...saved,
    nodes: [...saved.nodes].reverse(),
    edges: [...saved.edges].reverse(),
  };

  assert.equal(isWorkflowDirty(baseline, reordered, NAME), false);
});

test("returning to the saved document clears dirty", () => {
  const saved = savedWorkflow();
  const baseline = createWorkflowBaseline(saved, NAME);
  const edited: WorkflowDocument = {
    ...saved,
    nodes: saved.nodes.map((node) =>
      node.id === WAIT_ID
        ? { ...node, config: { ...node.config, unit: "hours" } }
        : node,
    ),
  };

  assert.equal(isWorkflowDirty(baseline, edited, NAME), true);
  assert.equal(isWorkflowDirty(baseline, saved, NAME), false);
});

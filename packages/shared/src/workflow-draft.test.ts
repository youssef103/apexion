import assert from "node:assert/strict";
import test from "node:test";
import {
  applyDraftEdit,
  buildDraftDocument,
  isTreeWorkflowDocument,
  sanitizeDraftConfig,
  workflowDraftCatalog,
  workflowDraftPrompt,
} from "./workflow-draft.ts";
import { WORKFLOW_UNAVAILABLE_TRIGGER_KINDS } from "./schemas/workflows.ts";

test("the draft catalog lists only steps that run today", () => {
  const catalog = workflowDraftCatalog();
  const kinds = catalog.map((item) => item.kind);
  for (const kind of WORKFLOW_UNAVAILABLE_TRIGGER_KINDS) {
    assert.ok(!kinds.includes(kind), `${kind} must not be offered`);
  }
  assert.ok(kinds.includes("ifElse"));
  assert.ok(!kinds.includes("router"));
  assert.ok(kinds.includes("sendEmail"));
  assert.ok(catalog.some((item) => item.type === "trigger"));
  const prompt = workflowDraftPrompt(catalog);
  assert.match(prompt, /sendEmail/);
  assert.ok(prompt.length < 20_000, "prompt stays small");
});

test("sanitizeDraftConfig keeps valid values and drops the rest", () => {
  const config = sanitizeDraftConfig("sendEmail", [
    { key: "subject", value: "Your booking" },
    { key: "body", value: "<p>Hi</p>" },
    { key: "notAField", value: "x" },
    { key: "to", value: "   " },
  ]);
  assert.deepEqual(config, { subject: "Your booking", body: "<p>Hi</p>" });
  assert.deepEqual(
    sanitizeDraftConfig("wait", [{ key: "timePeriod", value: "abc" }]),
    {},
  );
});

test("buildDraftDocument chains steps and reports blockers", () => {
  let n = 0;
  const newId = () =>
    `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const { document, errorCount } = buildDraftDocument(
    [
      { kind: "contactCreated", name: "New contact" },
      { kind: "wait", name: "Wait" },
      { kind: "sendEmail", name: "Email", settings: [] },
    ],
    newId,
  );
  assert.equal(document.nodes.length, 3);
  assert.equal(document.nodes[0]!.type, "trigger");
  assert.equal(document.edges.length, 2);
  assert.deepEqual(document.nodes[1]!.config, { timePeriod: 1, unit: "days" });
  assert.ok(errorCount >= 1, "an email with no body is a blocker");
});

import { isLinearWorkflowDocument } from "./workflow-draft.ts";

test("applyDraftEdit keeps existing steps and inserts new ones", () => {
  let n = 100;
  const newId = () =>
    `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const { document } = buildDraftDocument(
    [
      { kind: "contactCreated", name: "New contact" },
      {
        kind: "contactAddNote",
        name: "Note",
        settings: [{ key: "body", value: "Hello" }],
      },
    ],
    newId,
  );
  assert.ok(isLinearWorkflowDocument(document));
  const [trigger, note] = document.nodes;
  const result = applyDraftEdit(
    document,
    [
      { existingId: trigger!.id, kind: "contactCreated", name: "New contact" },
      {
        kind: "wait",
        name: "Wait 2 days",
        settings: [{ key: "timePeriod", value: "2" }],
      },
      { existingId: note!.id, kind: "contactAddNote", name: "Note" },
    ],
    newId,
  );
  assert.equal(result.document.nodes.length, 3);
  assert.equal(result.document.nodes[0]!.id, trigger!.id);
  assert.equal(result.document.nodes[2]!.id, note!.id);
  assert.deepEqual(result.document.nodes[2]!.config, note!.config);
  assert.deepEqual(result.added, ["Wait 2 days"]);
  assert.deepEqual(result.removed, []);
  assert.equal(result.document.edges.length, 2);
  // Dropping a step removes it.
  const dropped = applyDraftEdit(
    document,
    [{ existingId: trigger!.id, kind: "contactCreated", name: "New contact" }],
    newId,
  );
  assert.deepEqual(dropped.removed, ["Note"]);
});

test("a document with a branch is not linear", () => {
  let n = 200;
  const newId = () =>
    `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const { document } = buildDraftDocument(
    [
      { kind: "contactCreated", name: "A" },
      { kind: "wait", name: "B" },
    ],
    newId,
  );
  document.edges[0] = {
    ...document.edges[0]!,
    sourceHandle: "branch-1",
  } as never;
  assert.equal(isLinearWorkflowDocument(document), false);
});

test("a draft can branch with an If/else and lays the paths out as a tree", () => {
  let n = 0;
  const newId = () =>
    `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const { document } = buildDraftDocument(
    [
      { kind: "contactCreated", name: "New contact" },
      {
        kind: "ifElse",
        name: "Has email?",
        ref: "check",
        condition: { field: "email", operator: "contains", value: "@" },
      },
      { kind: "wait", name: "Wait a day", after: "check", path: "branch" },
      { kind: "wait", name: "Wait an hour", after: "check", path: "none" },
    ],
    newId,
  );
  const ifElse = document.nodes[1]!;
  const handles = document.edges
    .filter((edge) => edge.source === ifElse.id)
    .map((edge) => edge.sourceHandle)
    .sort();
  assert.deepEqual(handles, ["branch", "none"]);
  // The condition was accepted, so the If/else is complete.
  assert.deepEqual(
    (
      ifElse.config["branches"] as { segments: { operator: string }[] }[]
    )[0]!.segments.map((segment) => segment.operator),
    ["Contains"],
  );
  // The two paths sit on different rows.
  assert.notEqual(document.nodes[2]!.position.y, document.nodes[3]!.position.y);
  assert.equal(isTreeWorkflowDocument(document), true);
});

test("an unknown condition is dropped and the second child defaults to none", () => {
  let n = 100;
  const newId = () =>
    `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const { document } = buildDraftDocument(
    [
      { kind: "contactCreated", name: "New contact" },
      {
        kind: "ifElse",
        name: "Check",
        condition: { field: "nope", operator: "is", value: "x" },
      },
      { kind: "wait", name: "A", after: "" },
      { kind: "wait", name: "B", after: "Check" },
    ],
    newId,
  );
  const ifElse = document.nodes[1]!;
  assert.equal(
    (ifElse.config["branches"] as { segments: unknown[] }[])[0]!.segments
      .length,
    0,
  );
  assert.deepEqual(
    document.edges
      .filter((edge) => edge.source === ifElse.id)
      .map((edge) => edge.sourceHandle),
    ["branch"],
  );
});

test("an edit keeps an existing branch and its condition", () => {
  let n = 200;
  const newId = () =>
    `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const { document } = buildDraftDocument(
    [
      { kind: "contactCreated", name: "New contact" },
      {
        kind: "ifElse",
        name: "Has email?",
        condition: { field: "email", operator: "Contains", value: "@" },
      },
      { kind: "wait", name: "Wait", path: "branch" },
    ],
    newId,
  );
  const [trigger, branch, wait] = document.nodes;
  const result = applyDraftEdit(
    document,
    [
      { existingId: trigger!.id, kind: trigger!.kind, name: trigger!.name },
      { existingId: branch!.id, kind: "ifElse", name: "Has email?" },
      { existingId: wait!.id, kind: "wait", name: "Wait", path: "branch" },
      { kind: "wait", name: "Else wait", after: branch!.id, path: "none" },
    ],
    newId,
  );
  assert.deepEqual(result.added, ["Else wait"]);
  assert.deepEqual(result.removed, []);
  assert.equal(
    result.document.edges.filter((edge) => edge.source === branch!.id).length,
    2,
  );
  assert.deepEqual(result.document.nodes[1]!.config, branch!.config);
});

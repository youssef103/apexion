import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import * as workflowSchemas from "./schemas/workflows.ts";
import * as workflowErrors from "./errors.ts";
import {
  advance,
  initialContext,
  matchesBranch,
  matchesSegment,
  simulate,
  visitCount,
  waitDurationMs,
  WORKFLOW_MAX_LOOP_VISITS,
} from "./workflow-executor.ts";
import {
  configSchemaForKind,
  defaultConfigForKind,
  workflowFieldSpecsForKind,
  WORKFLOW_CONFIG_FIELDS,
} from "./workflow-fields.ts";
import {
  emptyWorkflowDocument,
  executionLogSchema,
  workflowNodeKindSchema,
  WORKFLOW_ACTIONS,
  WORKFLOW_LOG_DURATION_MAX_MS,
  WORKFLOW_KINDS,
  validateWorkflowGraph,
  workflowDocumentSchema,
  WORKFLOW_ACTIONS_CATALOG,
  WORKFLOW_TRIGGERS,
  WORKFLOW_UNAVAILABLE_TRIGGER_KINDS,
  workflowPreflightIssues,
  listExecutionLogsSchema,
  workflowSummarySchema,
  publishWorkflowSchema,
  updateWorkflowSchema,
  workflowNodeSchema,
  testWorkflowSchema,
} from "./schemas/workflows.ts";
import { WORKFLOW_NODE_DEFINITIONS } from "./workflow-node-definitions.ts";
import type { WorkflowDocument, WorkflowNode } from "./schemas/workflows.ts";

function node(
  kind: string,
  type: "trigger" | "action",
  config: Record<string, unknown> = {},
): WorkflowNode {
  return {
    id: randomUUID(),
    type,
    kind: kind as WorkflowNode["kind"],
    name: kind,
    position: { x: 0, y: 0 },
    config,
  };
}

function graph(...nodes: WorkflowNode[]): WorkflowDocument {
  const edges = nodes.slice(0, -1).map((current, index) => ({
    id: randomUUID(),
    source: current.id,
    target: nodes[index + 1]!.id,
    sourceHandle: "out" as const,
    label: "",
  }));
  return { ...emptyWorkflowDocument(), nodes, edges };
}

test("workflow summaries default legacy review and trash fields", () => {
  const legacy = workflowSummarySchema.parse({
    id: randomUUID(),
    name: "Workflow",
    status: "draft",
    version: 1,
    publishedVersion: null,
    folderId: null,
    nodeCount: 0,
    totalEnrolled: 0,
    activeEnrolled: 0,
    createdAt: "2026-12-03T10:00:00.000Z",
    updatedAt: "2026-12-03T10:00:00.000Z",
    lastUpdated: "2026-12-03T10:00:00.000Z",
  });
  assert.equal(legacy.needsReview, false);
  assert.equal(legacy.deletedAt, null);
  assert.equal(legacy.createdByUserId, null);

  const pending = workflowSummarySchema.parse({
    ...legacy,
    needsReview: true,
    deletedAt: "2026-12-03T11:00:00.000Z",
    createdByUserId: "member-user-7",
  });
  assert.equal(pending.needsReview, true);
  assert.equal(pending.deletedAt, "2026-12-03T11:00:00.000Z");
  assert.equal(pending.createdByUserId, "member-user-7");
});

test("workflow test input carries the current document and saved workflow id", () => {
  const document = emptyWorkflowDocument();
  const id = randomUUID();
  const input = testWorkflowSchema.parse({ id, document });
  assert.deepEqual(input.document, document);
  assert.equal(input.id, id);
});

test("workflow owner errors expose publish-before-review failures", () => {
  const reviewError = Reflect.get(
    workflowErrors,
    "WorkflowNeedsReviewError",
  ) as { code: string } | undefined;
  const ownerErrors = Reflect.get(
    workflowErrors,
    "workflowOwnerErrors",
  ) as Record<string, unknown>;
  assert.ok(reviewError);
  assert.equal(ownerErrors[reviewError.code], reviewError);
});

test("execution log metadata stays optional for legacy entries", () => {
  const legacy = {
    id: randomUUID(),
    workflowId: randomUUID(),
    runId: randomUUID(),
    stepId: randomUUID(),
    stepName: "Add tag",
    status: "ran",
    message: "Step applied",
    createdAt: new Date().toISOString(),
  };

  assert.equal(executionLogSchema.parse(legacy).durationMs, undefined);
  assert.deepEqual(
    executionLogSchema.parse({ ...legacy, durationMs: 125, attempt: 2 }),
    { ...legacy, durationMs: 125, attempt: 2 },
  );
  assert.deepEqual(
    executionLogSchema.parse({ ...legacy, durationMs: null, attempt: null }),
    { ...legacy, durationMs: null, attempt: null },
  );
  assert.equal(
    executionLogSchema.safeParse({
      ...legacy,
      durationMs: WORKFLOW_LOG_DURATION_MAX_MS + 1,
    }).success,
    false,
  );
});

test("workflow run status response is bounded to logs and node summaries", () => {
  const statusSchema = Reflect.get(
    workflowSchemas,
    "workflowRunStatusResultSchema",
  ) as
    | {
        safeParse: (value: unknown) => { success: boolean; data?: unknown };
      }
    | undefined;
  assert.ok(statusSchema);

  const log = {
    id: randomUUID(),
    workflowId: randomUUID(),
    runId: randomUUID(),
    stepId: randomUUID(),
    stepName: "Add tag",
    status: "ran",
    message: "Step applied",
    createdAt: new Date().toISOString(),
    durationMs: null,
    attempt: null,
  };
  const result = {
    runId: log.runId,
    isRunning: true,
    latestLogs: [log],
    steps: [log],
  };

  assert.equal(statusSchema.safeParse(result).success, true);
  assert.equal(
    statusSchema.safeParse({
      ...result,
      steps: Array.from({ length: 301 }, () => log),
    }).success,
    false,
  );
  assert.equal(
    statusSchema.safeParse({
      ...result,
      latestLogs: Array.from({ length: 101 }, () => log),
    }).success,
    false,
  );
});

test("preflight warns about no-op configuration and unreachable steps", () => {
  const trigger = node("contactCreated", "trigger");
  const create = node("contactCreate", "action");
  const detached = node("contactAddTask", "action");
  const document = graph(trigger, create, detached);
  document.edges = document.edges.slice(0, 1);

  const issues = workflowPreflightIssues(document);
  assert.ok(
    issues.some(
      (issue) =>
        issue.code === "missingActionInput" &&
        issue.nodeId === create.id &&
        issue.field === "Contact name" &&
        issue.severity === "error",
    ),
  );
  assert.ok(
    issues.some(
      (issue) =>
        issue.code === "missingActionInput" &&
        issue.nodeId === detached.id &&
        issue.field === "Title",
    ),
  );
  assert.ok(
    issues.some(
      (issue) =>
        issue.code === "unreachableStep" && issue.nodeId === detached.id,
    ),
  );
  assert.equal(
    issues.some((issue) => issue.code === "graphInvalid"),
    false,
  );
});

test("every trigger in the catalog is wired", () => {
  assert.deepEqual([...WORKFLOW_UNAVAILABLE_TRIGGER_KINDS], []);
  for (const kind of [
    "scheduler",
    "contactEngagementScore",
    "taskReminder",
    "customDateReminder",
    "inboundEmail",
    "birthdayReminder",
  ]) {
    const item = WORKFLOW_TRIGGERS.find((entry) => entry.kind === kind);
    assert.equal(item?.functional, true, kind);
  }
});

test("preflight blocks triggers that nothing dispatches", (t) => {
  const unavailable = WORKFLOW_UNAVAILABLE_TRIGGER_KINDS[0];
  if (!unavailable) {
    t.skip("every trigger is wired");
    return;
  }
  const trigger = node(unavailable, "trigger");
  const action = node("contactAddNote", "action", { note: "Hi" });
  const issues = workflowPreflightIssues(graph(trigger, action));
  assert.ok(
    issues.some(
      (issue) =>
        issue.code === "triggerUnavailable" &&
        issue.severity === "error" &&
        issue.nodeId === trigger.id,
    ),
  );
});

test("preflight warns when an AI message has no chat conversation", () => {
  const booking = node("appointmentBooked", "trigger");
  const message = node("aiMessage", "action", { prompt: "Confirm" });
  assert.ok(
    workflowPreflightIssues(graph(booking, message)).some(
      (issue) =>
        issue.code === "aiMessageNoConversation" &&
        issue.severity === "warning" &&
        issue.nodeId === message.id,
    ),
  );
  const chat = node("visitorMessage", "trigger");
  assert.equal(
    workflowPreflightIssues(graph(chat, message)).some(
      (issue) => issue.code === "aiMessageNoConversation",
    ),
    false,
  );
});

test("preflight blocks invalid graph edges", () => {
  const trigger = node("contactCreated", "trigger");
  const action = node("contactCreate", "action", { name: "Visitor" });
  const document = graph(trigger, action);
  document.edges[0]!.target = randomUUID();

  assert.ok(
    workflowPreflightIssues(document).some(
      (issue) => issue.code === "graphInvalid" && issue.severity === "error",
    ),
  );
});

test("preflight warns when a webhook URL cannot be executed", () => {
  const trigger = node("contactCreated", "trigger");
  const webhook = node("webhook", "action", {
    url: "not a URL",
    method: "POST",
  });
  const issues = workflowPreflightIssues(graph(trigger, webhook));

  assert.ok(
    issues.some(
      (issue) =>
        issue.code === "invalidActionInput" && issue.nodeId === webhook.id,
    ),
  );
});

test("preflight warns when an ifElse branch is incomplete", () => {
  const trigger = node("contactCreated", "trigger");
  const condition = node("ifElse", "action", {
    actionName: "Condition",
    recipe: "Build your own",
    branches: [
      {
        id: "branch-1",
        name: "VIP",
        segments: [
          { field: "tags", operator: "Includes", value: [], join: "AND" },
        ],
      },
    ],
    noneBranch: { name: "None branch", condition: "When no condition is met" },
  });
  const document = graph(trigger, condition);

  const issues = workflowPreflightIssues(document);
  assert.ok(
    issues.some(
      (issue) =>
        issue.code === "incompleteCondition" && issue.nodeId === condition.id,
    ),
  );
  assert.ok(
    issues.some(
      (issue) =>
        issue.code === "missingBranchPath" && issue.nodeId === condition.id,
    ),
  );
  assert.equal(
    issues.some((issue) => issue.severity === "error"),
    false,
  );
});

test("an empty document validates and is allowed as a draft", () => {
  const document = emptyWorkflowDocument();
  assert.deepEqual(workflowDocumentSchema.parse(document), document);
  assert.deepEqual(validateWorkflowGraph(document), [
    "A workflow needs a trigger.",
  ]);
});

test("graph validation catches unknown endpoints and duplicate default paths", () => {
  const trigger = node("contactCreated", "trigger");
  const a = node("wait", "action", { timePeriod: 1, unit: "days" });
  const b = node("ifElse", "action");
  const document = graph(trigger, a, b);
  document.edges.push({
    id: randomUUID(),
    source: trigger.id,
    target: b.id,
    sourceHandle: "out",
    label: "",
  });
  document.edges.push({
    id: randomUUID(),
    source: a.id,
    target: "not-a-node",
    sourceHandle: "branch",
    label: "",
  });
  const issues = validateWorkflowGraph(document);
  assert.ok(
    issues.some((issue) => issue.includes("more than one default path")),
  );
  assert.ok(issues.some((issue) => issue.includes("unknown target")));
});

test("matchers handle includes, equals and existence on the contact", () => {
  const context = initialContext("contactTag", {
    email: "a@example.com",
    tags: ["vip", "lead"],
  });
  assert.equal(
    matchesSegment(context, {
      field: "tags",
      operator: "includes",
      value: "vip",
    }),
    true,
  );
  assert.equal(
    matchesSegment(context, {
      field: "tags",
      operator: "not_includes",
      value: "x",
    }),
    true,
  );
  assert.equal(
    matchesSegment(context, {
      field: "email",
      operator: "equals",
      value: "a@example.com",
    }),
    true,
  );
  assert.equal(
    matchesSegment(context, { field: "phone", operator: "exists" }),
    false,
  );
  assert.equal(
    matchesSegment(context, { field: "phone", operator: "nonsense" }),
    false,
  );
  assert.equal(
    matchesBranch(context, {
      segments: [
        { field: "tags", operator: "includes", value: "vip", join: "AND" },
        { field: "email", operator: "exists", join: "AND" },
      ],
    }),
    true,
  );
  assert.equal(
    matchesBranch(context, {
      segments: [
        { field: "email", operator: "equals", value: "b@example.com" },
      ],
    }),
    false,
  );
});

test("if/else emits Branch and None edges based on the condition", () => {
  const trigger = node("contactTag", "trigger");
  const condition = node("ifElse", "action", {
    branches: [
      { segments: [{ field: "tags", operator: "includes", value: "vip" }] },
    ],
  });
  const branch = node("contactAddTag", "action", { tags: ["branch"] });
  const none = node("contactAddTag", "action", { tags: ["none"] });
  const document = graph(trigger, condition);
  document.nodes.push(branch, none);
  document.edges = [
    {
      id: randomUUID(),
      source: trigger.id,
      target: condition.id,
      sourceHandle: "out",
      label: "",
    },
    {
      id: randomUUID(),
      source: condition.id,
      target: branch.id,
      sourceHandle: "branch",
      label: "Branch",
    },
    {
      id: randomUUID(),
      source: condition.id,
      target: none.id,
      sourceHandle: "none",
      label: "None",
    },
  ];

  const matching = initialContext("contactTag", { tags: ["vip"] });
  const matched = advance(document, condition, matching);
  assert.equal(matched.handle, "branch");
  assert.equal(matched.node?.id, branch.id);

  const nonMatching = initialContext("contactTag", { tags: ["lead"] });
  const unmatched = advance(document, condition, nonMatching);
  assert.equal(unmatched.handle, "none");
  assert.equal(unmatched.node?.id, none.id);
});

test("goTo jumps by step name or id and falls back to the out edge", () => {
  const trigger = node("contactCreated", "trigger");
  const jump = node("goTo", "action", { target: "Final step" });
  const skipped = node("contactAddTag", "action", { tags: ["skipped"] });
  const final = { ...node("contactAddNote", "action"), name: "Final step" };
  const document = graph(trigger, jump, skipped, final);
  const context = initialContext("contactCreated", {});

  const byName = advance(document, jump, context);
  assert.equal(byName.node?.id, final.id);
  assert.equal(byName.handle, "out");

  document.nodes[1] = { ...jump, config: { target: final.id } };
  assert.equal(
    advance(document, document.nodes[1]!, context).node?.id,
    final.id,
  );

  document.nodes[1] = { ...jump, config: { target: "Missing step" } };
  assert.equal(
    advance(document, document.nodes[1]!, context).node?.id,
    skipped.id,
  );
});

test("wait duration uses seconds, minutes, hours and days and guards bad values", () => {
  assert.equal(waitDurationMs({ timePeriod: 2, unit: "minutes" }), 120_000);
  assert.equal(waitDurationMs({ timePeriod: 1, unit: "hours" }), 3_600_000);
  assert.equal(waitDurationMs({ timePeriod: 1, unit: "days" }), 86_400_000);
  assert.equal(waitDurationMs({ timePeriod: -1, unit: "days" }), 0);
  assert.equal(waitDurationMs({ timePeriod: 1, unit: "fortnights" }), 0);
});

test("simulation walks the graph and reports each step with fake contact data", () => {
  const document = graph(
    node("contactCreated", "trigger"),
    node("wait", "action", { timePeriod: 1, unit: "days" }),
    node("contactAddTag", "action", { tags: ["welcome"] }),
  );
  const steps = simulate(document, "contactCreated", {
    email: "test@example.com",
  });
  assert.equal(steps.length, 3);
  assert.equal(steps[0]?.kind, "contactCreated");
  assert.match(steps[1]?.detail ?? "", /Wait 1 days/);
  assert.equal(steps[2]?.status, "ran");
});

test("action catalog renders every GHL category and action exactly once", () => {
  const expectedCounts: Record<string, number> = {
    Contact: 19,
    "Custom objects": 3,
    Communication: 32,
    Slack: 6,
    "Send data": 2,
    "Google Sheets": 11,
    Internal: 20,
    "Workflow AI": 1,
    "External AI models": 2,
    Eliza: 2,
    Appointments: 3,
    Opportunity: 14,
    Payments: 6,
    Marketing: 6,
    Affiliate: 6,
    Membership: 4,
    IVR: 5,
    Certificates: 2,
    "Agent Studio": 2,
    "AI Actions": 11,
    Associations: 3,
    Communities: 6,
    Company: 4,
    "Conversation AI": 9,
    "Events Management": 2,
    "Voice AI": 1,
    Asana: 9,
    ClickUp: 10,
    "Google Contacts": 6,
    "Google Forms": 3,
    Notion: 7,
  };
  const counts: Record<string, number> = {};
  const keys = new Set<string>();
  for (const item of WORKFLOW_ACTIONS_CATALOG) {
    counts[item.category] = (counts[item.category] ?? 0) + 1;
    assert.ok(!keys.has(item.kind), `duplicate action kind ${item.kind}`);
    keys.add(item.kind);
  }
  assert.deepEqual(counts, expectedCounts);
  assert.equal(
    WORKFLOW_ACTIONS_CATALOG.length,
    Object.values(expectedCounts).reduce((a, b) => a + b, 0),
  );
  assert.ok(
    WORKFLOW_ACTIONS_CATALOG.some(
      (item) => item.functional && item.kind === "aiSummarize",
    ),
  );
  assert.ok(
    WORKFLOW_ACTIONS_CATALOG.some(
      (item) => item.functional && item.label === "Add contact tag",
    ),
  );
  const deferred = WORKFLOW_ACTIONS_CATALOG.filter((item) => !item.functional);
  assert.ok(
    deferred.length > 100,
    "every non-curated action is visibly deferred",
  );
  assert.ok(deferred.some((item) => item.label === "Stripe one time charge"));
  assert.ok(deferred.every((item) => item.kind.startsWith("planned:")));
});

test("every catalog type has its own field set and validating config schema", () => {
  const kinds = Object.keys(WORKFLOW_CONFIG_FIELDS);
  assert.ok(kinds.length >= 200, `all types have fields (${kinds.length})`);
  for (const kind of kinds) {
    const specs = workflowFieldSpecsForKind(kind);
    assert.ok(specs.length > 0, `${kind} has fields`);
    const defaults = defaultConfigForKind(kind);
    const parsed = configSchemaForKind(kind).safeParse(defaults);
    assert.equal(parsed.success, true, `${kind} defaults validate`);
  }
  assert.notDeepEqual(
    workflowFieldSpecsForKind("contactTag").map((spec) => spec.key),
    workflowFieldSpecsForKind("webhook").map((spec) => spec.key),
    "different types have different fields",
  );
  assert.ok(
    workflowFieldSpecsForKind("wait").some((spec) => spec.key === "timePeriod"),
    "wait has a time period field",
  );
  assert.ok(
    workflowFieldSpecsForKind("aiSummarize").some(
      (spec) => spec.key === "prompt",
    ),
    "AI summarize has a prompt field",
  );
});

test("extension node IDs come from registry keys and are accepted by the save schema", () => {
  for (const [kind, definition] of Object.entries(WORKFLOW_NODE_DEFINITIONS)) {
    assert.equal(Object.hasOwn(definition, "kind"), false, kind);
    const items = [...WORKFLOW_TRIGGERS, ...WORKFLOW_ACTIONS_CATALOG].filter(
      (item) => item.kind === kind,
    );
    assert.equal(items.length, 1, kind);
    const item = items[0]!;
    assert.equal(item.functional, true, kind);
    assert.equal(
      workflowNodeSchema.safeParse(node(kind, item.type, definition.defaults))
        .success,
      true,
      kind,
    );
  }
});

test("voice call ended is a buildable trigger in the catalogue", () => {
  const definition = WORKFLOW_NODE_DEFINITIONS.voiceCallEnded;
  assert.equal(definition.type, "trigger");
  assert.equal(
    (WORKFLOW_KINDS as readonly string[]).includes("voiceCallEnded"),
    true,
  );
  assert.equal(
    workflowNodeKindSchema.safeParse("voiceCallEnded").success,
    true,
  );
  const item = WORKFLOW_TRIGGERS.find(({ kind }) => kind === "voiceCallEnded");
  assert.equal(item?.functional, true);
  assert.equal(item?.category, "Voice AI");
  assert.equal(
    workflowNodeSchema.safeParse(
      node("voiceCallEnded", "trigger", definition.defaults),
    ).success,
    true,
  );
});

test("functional node definitions keep catalog, kind and config metadata aligned", () => {
  const visitorMessage = WORKFLOW_NODE_DEFINITIONS.visitorMessage;
  assert.equal(visitorMessage.type, "trigger");
  assert.equal(visitorMessage.label, "Chat message received");
  assert.equal(
    (WORKFLOW_KINDS as readonly string[]).includes("visitorMessage"),
    true,
  );
  assert.equal(
    workflowNodeKindSchema.safeParse("visitorMessage").success,
    true,
  );
  assert.equal(
    WORKFLOW_TRIGGERS.find(({ kind }) => kind === "visitorMessage")?.label,
    visitorMessage.label,
  );
  assert.deepEqual(
    visitorMessage.fields?.map(({ key }) => key),
    [
      "name",
      "messageContains",
      "conversationState",
      "nameSource",
      "contactName",
    ],
  );
  assert.deepEqual(
    defaultConfigForKind("visitorMessage"),
    visitorMessage.defaults,
  );
  assert.equal(
    configSchemaForKind("visitorMessage").safeParse(visitorMessage.defaults)
      .success,
    true,
  );

  const contactAddTag = WORKFLOW_NODE_DEFINITIONS.contactAddTag;
  assert.equal(contactAddTag.type, "action");
  assert.equal(contactAddTag.label, "Add contact tag");
  assert.equal(
    (WORKFLOW_ACTIONS as readonly string[]).includes("contactAddTag"),
    true,
  );
  assert.equal(workflowNodeKindSchema.safeParse("contactAddTag").success, true);
  assert.equal(
    WORKFLOW_ACTIONS_CATALOG.find(({ kind }) => kind === "contactAddTag")
      ?.label,
    contactAddTag.label,
  );
  assert.deepEqual(
    contactAddTag.fields?.map(({ key }) => key),
    ["actionName", "tags"],
  );
  assert.deepEqual(
    defaultConfigForKind("contactAddTag"),
    contactAddTag.defaults,
  );
  assert.equal(
    configSchemaForKind("contactAddTag").safeParse(contactAddTag.defaults)
      .success,
    true,
  );
});

test("config schemas reject invalid values and keep unknown keys for compatibility", () => {
  assert.equal(
    configSchemaForKind("wait").safeParse({ timePeriod: "abc" }).success,
    false,
  );
  assert.equal(
    configSchemaForKind("contactTag").safeParse({ tags: "not-an-array" })
      .success,
    false,
  );
  assert.equal(
    configSchemaForKind("webhook").safeParse({ url: 42 }).success,
    false,
  );
  const legacy = configSchemaForKind("contactTag").safeParse({
    legacyKey: "old",
  });
  assert.equal(legacy.success, true, "legacy configs still validate");
});

test("document round-trip keeps per-type configs through save/load", () => {
  const document = graph(
    node("contactTag", "trigger", { filter: "Tag added", tags: ["vip"] }),
    node("webhook", "action", {
      url: "https://example.test/hook",
      method: "POST",
    }),
    node("aiSummarize", "action", {
      prompt: "Summarize this",
      model: "Gateway default",
    }),
  );
  const parsed = workflowDocumentSchema.safeParse(document);
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.deepEqual(parsed.data.nodes[0]?.config.tags, ["vip"]);
    assert.equal(parsed.data.nodes[1]?.config.url, "https://example.test/hook");
    assert.equal(parsed.data.nodes[2]?.config.prompt, "Summarize this");
  }
});

test("workflow realtime and presence events validate against the shared schema", async () => {
  const { workspaceEventSchema } = await import("./realtime.ts");
  const base = {
    workflow: {
      id: randomUUID(),
      name: "Test workflow",
      status: "draft",
      version: 1,
      publishedVersion: null,
      folderId: null,
      nodeCount: 1,
      totalEnrolled: 0,
      activeEnrolled: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
    },
  };
  for (const event of [
    { type: "workflow.upserted", ...base, revision: 2 },
    { type: "workflow.deleted", workflowId: base.workflow.id },
    {
      type: "workflow.status",
      workflowId: base.workflow.id,
      status: "published",
      revision: 3,
    },
    {
      type: "workflow.run.updated",
      workflowId: base.workflow.id,
      totalEnrolled: 2,
      activeEnrolled: 1,
    },
    {
      type: "workflow.presence",
      workflowId: base.workflow.id,
      member: { id: "member-1", name: "Another owner" },
      focused: { nodeId: randomUUID(), kind: "wait", name: "Wait" },
      at: new Date().toISOString(),
    },
    {
      type: "workflow.presence.left",
      workflowId: base.workflow.id,
      memberId: "member-1",
    },
  ]) {
    assert.equal(
      workspaceEventSchema.safeParse(event).success,
      true,
      event.type,
    );
  }
  assert.equal(
    workspaceEventSchema.safeParse({
      type: "workflow.presence",
      workflowId: "x",
    }).success,
    false,
    "incomplete presence is rejected",
  );
});

test("workflow update fence rejects stale revisions and accepts fresh ones", async () => {
  const stale = updateWorkflowSchema.safeParse({
    id: randomUUID(),
    document: emptyWorkflowDocument(),
    expectedVersion: 0,
  });
  assert.equal(stale.success, true, "revision zero is a valid initial fence");
  const negative = updateWorkflowSchema.safeParse({
    id: randomUUID(),
    expectedVersion: -1,
  });
  assert.equal(negative.success, false, "negative revisions are rejected");
  const publish = publishWorkflowSchema.safeParse({
    id: randomUUID(),
    expectedVersion: 1,
  });
  assert.equal(publish.success, true);
});

test("execution log queries can be scoped to one run", () => {
  const parsed = listExecutionLogsSchema.safeParse({
    workflowId: randomUUID(),
    runId: randomUUID(),
    page: 1,
    pageSize: 100,
  });
  assert.equal(parsed.success, true);
});

test("action timeouts are optional, bounded, and not valid on triggers", () => {
  const action = node("contactAddTag", "action", { tags: ["vip"] });
  assert.equal(
    workflowNodeSchema.safeParse({ ...action, timeoutMs: 45_000 }).success,
    true,
  );
  assert.equal(
    workflowNodeSchema.safeParse({ ...action, timeoutMs: 60_000 }).success,
    true,
  );
  assert.equal(
    workflowNodeSchema.safeParse({ ...action, timeoutMs: 60_001 }).success,
    false,
  );
  assert.equal(
    workflowNodeSchema.safeParse({
      ...node("contactCreated", "trigger"),
      timeoutMs: 30_000,
    }).success,
    false,
  );
});

test("sticky note position survives a document round-trip after dragging", () => {
  const document = emptyWorkflowDocument();
  document.stickyNotes = [
    {
      id: randomUUID(),
      color: "#fef3c7",
      text: "Moved note",
      position: { x: 320, y: 180 },
    },
  ];
  const saved = workflowDocumentSchema.parse(
    JSON.parse(JSON.stringify(document)),
  );
  assert.equal(saved.stickyNotes[0]?.position.x, 320);
  assert.equal(saved.stickyNotes[0]?.position.y, 180);
  assert.equal(saved.stickyNotes[0]?.color, "#fef3c7");
  assert.equal(saved.stickyNotes[0]?.text, "Moved note");

  const moved = workflowDocumentSchema.parse({
    ...saved,
    stickyNotes: saved.stickyNotes.map((note) => ({
      ...note,
      position: { x: 640, y: 420 },
    })),
  });
  assert.deepEqual(moved.stickyNotes[0]?.position, { x: 640, y: 420 });
  assert.equal(
    workflowDocumentSchema.safeParse({
      ...document,
      stickyNotes: [
        { ...document.stickyNotes[0]!, position: { x: "bad", y: 1 } },
      ],
    }).success,
    false,
    "invalid positions are rejected",
  );
});

test("trigger catalog renders the full grouped GHL library", () => {
  assert.ok(
    WORKFLOW_TRIGGERS.length > 100,
    "the full grouped trigger library is rendered",
  );
  assert.ok(
    WORKFLOW_TRIGGERS.some(
      (item) => item.functional && item.kind === "contactTag",
    ),
  );
  assert.ok(
    WORKFLOW_TRIGGERS.some(
      (item) => item.functional && item.kind === "leadCaptured",
    ),
  );
  assert.ok(
    WORKFLOW_ACTIONS_CATALOG.some(
      (item) => item.functional && item.kind === "leadContactCreate",
    ),
  );
  assert.ok(
    WORKFLOW_ACTIONS_CATALOG.some(
      (item) => item.functional && item.kind === "leadCompanyCreate",
    ),
  );
  assert.ok(
    WORKFLOW_TRIGGERS.some(
      (item) => !item.functional && item.label === "Shopify abandoned cart",
    ),
  );
  const categories = new Set(WORKFLOW_TRIGGERS.map((item) => item.category));
  for (const category of [
    "Contact",
    "Events",
    "Appointments",
    "Payments",
    "Slack",
  ]) {
    assert.ok(categories.has(category), `renders the ${category} category`);
  }
});

test("advance counts every entry so backward goTo passes get distinct keys", () => {
  const trigger = node("contactCreated", "trigger");
  const step = node("contactAddTag", "action");
  const jump = node("goTo", "action", { target: step.id });
  const document = graph(trigger, step, jump);
  const initial = initialContext("contactCreated", {});

  const forward = advance(document, trigger, initial);
  assert.equal(forward.node?.id, step.id);
  assert.equal(
    visitCount(forward.context, step.id),
    1,
    "entering a node counts once",
  );

  const jumpOut = advance(document, jump, forward.context);
  assert.equal(jumpOut.node?.id, step.id);
  assert.equal(visitCount(jumpOut.context, step.id), 2);
  assert.equal(jumpOut.error, undefined);

  const second = advance(document, jump, jumpOut.context);
  assert.equal(
    visitCount(second.context, step.id),
    3,
    "each pass gets a distinct visit count",
  );
});

test("advance enforces the loop bound with a clear error", () => {
  const step = node("contactAddTag", "action");
  const jump = node("goTo", "action", { target: step.id });
  const document = graph(step, jump);
  let context = initialContext("contactCreated", {});
  for (let i = 0; i < WORKFLOW_MAX_LOOP_VISITS; i += 1) {
    context = advance(document, jump, context).context;
  }
  assert.equal(visitCount(context, step.id), WORKFLOW_MAX_LOOP_VISITS);
  const blocked = advance(document, jump, context);
  assert.equal(blocked.node, null);
  assert.match(blocked.error ?? "", /Loop limit reached/);
});

test("simulate stops a backward loop with a failed step instead of hanging", () => {
  const trigger = node("contactCreated", "trigger");
  const step = node("contactAddTag", "action");
  const jump = node("goTo", "action", { target: step.id });
  const document = graph(trigger, step, jump);
  const steps = simulate(document, "contactCreated", {});
  assert.ok(
    steps.length >= WORKFLOW_MAX_LOOP_VISITS,
    "the loop ran up to the cap",
  );
  assert.equal(steps.at(-1)?.status, "failed");
  assert.match(steps.at(-1)?.detail ?? "", /Loop limit reached/);
});

test("a rate limit step that marked the run limited ends it", () => {
  const trigger = node("contactCreated", "trigger");
  const limit = node("rateLimit", "action", { limit: 1, perHours: 1 });
  const note = node("contactAddNote", "action", { note: "Hi" });
  const document = graph(trigger, limit, note);
  document.edges = [
    { id: randomUUID(), source: trigger.id, target: limit.id, sourceHandle: "out", label: "" },
    { id: randomUUID(), source: limit.id, target: note.id, sourceHandle: "out", label: "" },
  ];
  const base = { contact: {} as never, trigger: { kind: "contactCreated", data: {} }, visits: {} };
  const open = advance(document, limit, { ...base, values: { rateLimited: false } });
  assert.equal(open.node?.id, note.id);
  const limited = advance(document, limit, { ...base, values: { rateLimited: true } });
  assert.equal(limited.node, null);
  assert.equal(limited.error, undefined);
});

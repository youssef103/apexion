import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { createHash, createHmac, randomUUID } from "node:crypto";
import type { WorkflowNode } from "@systemcraft/shared";
import { WORKFLOW_ACTION_DEFINITIONS } from "@systemcraft/shared/workflow-node-definitions";

type Call = { args: unknown[] };
const calls = new Map<string, Call[]>();
const overrides = new Map<string, (...args: unknown[]) => unknown>();

function fake(name: string) {
  return (...args: unknown[]) => {
    const list = calls.get(name) ?? [];
    list.push({ args });
    calls.set(name, list);
    const impl = overrides.get(name);
    return impl ? impl(...args) : Promise.resolve(null);
  };
}

const DB_NAMES = [
  "appendConversationMessage",
  "createCompany",
  "createContact",
  "createNote",
  "createOpportunity",
  "createTag",
  "createTask",
  "deleteContact",
  "findContactsForChannelAddress",
  "findDuplicateBookingAppointment",
  "getConversationSummary",
  "getAppointmentType",
  "getCalendarConnectionMeta",
  "getOrCreateAppointmentConfig",
  "getPrimaryPipelineId",
  "getWorkspaceOwner",
  "listAppointmentTypes",
  "listAppointmentsBetween",
  "listBlockingAppointments",
  "reserveAppointment",
  "listCompanies",
  "listContacts",
  "listCustomFields",
  "listCustomValues",
  "listNotesByContact",
  "listOpportunities",
  "listPipelines",
  "listTags",
  "consumeRateLimit",
  "createNotifications",
  "listTasks",
  "linkConversationToContact",
  "mergeContacts",
  "readActiveContactFull",
  "readContactFull",
  "requestHumanForVisitor",
  "setContactCustomValues",
  "setContactTags",
  "transitionConversation",
  "updateAppointment",
  "updateContact",
  "updateOpportunity",
] as const;

const dbExports: Record<string, unknown> = Object.fromEntries(
  DB_NAMES.map((name) => [name, fake(name)]),
);
dbExports["OPEN_STATES"] = ["ai", "waiting", "human"];

import { evaluateCustomCode as realEvaluateCustomCode } from "@systemcraft/shared/custom-code";
import { resolveMergeTokens as realResolveMergeTokens } from "@systemcraft/shared/merge-fields";

mock.module("@systemcraft/db", { namedExports: dbExports });
mock.module("@systemcraft/shared", {
  namedExports: {
    configSchemaForKind: () => ({ parse: (value: unknown) => value }),
    evaluateCustomCode: realEvaluateCustomCode,
    resolveMergeTokens: realResolveMergeTokens,
    AGENT_MODELS: { answer: { id: "test-model" } },
    SELF_SERVICE_TOKEN_AUDIENCE: "booking-self-service",
    WORKFLOW_APPOINTMENT_TRANSITION_PATH: "/workflows/appointment-transition",
    workflowAppointmentTransitionResultSchema: {
      parse: (value: unknown) => value,
    },
    notificationKeys: (type: string) => ({
      titleKey: `notifications.${type}.title`,
      bodyKey: `notifications.${type}.body`,
    }),
    WORKFLOW_SEND_EMAIL_PATH: "/api/internal/mailboxes/workflow-send",
    WORKFLOW_SEND_MESSAGE_PATH: "/api/internal/channels/workflow-send",
    workflowSendEmailResultSchema: { parse: (value: unknown) => value },
    leadCapturedPayloadSchema: {
      safeParse: (value: unknown) => {
        const input =
          value && typeof value === "object"
            ? (value as Record<string, unknown>)
            : {};
        const name = input["name"];
        const email = input["email"];
        if (
          typeof name !== "string" ||
          !name.trim() ||
          typeof email !== "string" ||
          !email.includes("@")
        ) {
          return { success: false };
        }
        return {
          success: true,
          data: {
            name: name.trim(),
            email: email.trim(),
            phone: input["phone"] ?? null,
            company: input["company"] ?? null,
            conversationId: input["conversationId"] ?? null,
          },
        };
      },
    },
  },
});
mock.module("ai", {
  namedExports: {
    generateText: async () => ({ text: "", output: {} }),
    Output: { object: () => ({}) },
  },
});
mock.module("zod", {
  namedExports: {
    object: () => ({}),
    string: () => ({}),
    number: () => ({}),
  },
});
const { Temporal } = await import("temporal-polyfill");
mock.module("temporal-polyfill", { namedExports: { Temporal } });
mock.module(new URL("./ai.ts", import.meta.url).href, {
  namedExports: { neon: () => () => "test-model" },
});
mock.module(new URL("./log.ts", import.meta.url).href, {
  namedExports: { errorMessage: (error: unknown) => String(error) },
});
const outboundRequests: Array<{
  url: string;
  options: Record<string, unknown>;
}> = [];
let outboundResponse = {
  status: 201,
  contentType: "application/json",
  bytes: new TextEncoder().encode('{"data":{"value":"from response"}}'),
};
mock.module(new URL("./fetch-url.ts", import.meta.url).href, {
  namedExports: {
    FetchUrlError: class FetchUrlError extends Error {
      code = "network";
    },
    fetchUrl: async (url: string, options: Record<string, unknown>) => {
      outboundRequests.push({ url, options });
      return outboundResponse;
    },
  },
});
const bookingState = {
  start: "2026-12-01T10:00:00Z",
  calendarConnected: true,
  slotTaken: false,
};
mock.module(new URL("./booking-actions.ts", import.meta.url).href, {
  namedExports: {
    bookingManageUrl: (token: string) =>
      `https://example.com/booking?token=${token}`,
    createBookingSelfServiceToken: (input: { appointmentId: string }) =>
      `token-${input.appointmentId}`,
    hashBookingSelfServiceToken: (token: string) => `hash-${token}`,
    workflowSchedule: () => ({ timezone: "UTC", intervals: [] }),
    nextAvailableStart: () => Temporal.Instant.from(bookingState.start),
    explicitStart: () => Temporal.Instant.from(bookingState.start),
  },
});
const { applyWorkflowAction, WORKFLOW_EXTENSION_ACTION_HANDLERS } =
  await import("./workflow-actions.ts");

const CONTACT_ID = randomUUID();
const contact = {
  id: CONTACT_ID,
  name: "Test Contact",
  companyId: randomUUID(),
  emails: [{ value: "test@example.com" }],
  phones: [],
  tags: [],
  source: null,
  customValues: [],
};

function context() {
  return {
    contact: { name: "Test Contact" },
    trigger: { kind: "contactCreated", data: {} },
    values: { contactId: CONTACT_ID },
    visits: {},
  };
}

function node(
  kind: string,
  config: Record<string, unknown> = {},
): WorkflowNode {
  return {
    id: randomUUID(),
    type: "action",
    kind: kind as WorkflowNode["kind"],
    name: kind,
    position: { x: 0, y: 0 },
    config,
  };
}

function reset(): void {
  calls.clear();
  overrides.clear();
  outboundResponse = {
    status: 201,
    contentType: "application/json",
    bytes: new TextEncoder().encode('{"data":{"value":"from response"}}'),
  };
  overrides.set("readContactFull", async () => contact);
  overrides.set("readActiveContactFull", async () => contact);
  overrides.set("findContactsForChannelAddress", async () => []);
  overrides.set("listCompanies", async () => [
    { id: contact.companyId, name: "Acme" },
  ]);
  overrides.set("listOpportunities", async () => []);
  overrides.set("listPipelines", async () => []);
  overrides.set("listTags", async () => []);
  overrides.set("listNotesByContact", async () => []);
  overrides.set("listTasks", async () => []);
}

const KEYS = {
  workspace: randomUUID(),
  run: randomUUID(),
};

test("every extension action definition has a handler", () => {
  assert.deepEqual(
    new Set(Object.keys(WORKFLOW_EXTENSION_ACTION_HANDLERS)),
    new Set(Object.keys(WORKFLOW_ACTION_DEFINITIONS)),
  );
});

test("contactAddTag is registered as an extension action and keeps tag behavior", async () => {
  reset();
  const tagId = randomUUID();
  let assigned: string[] = [];
  overrides.set("listTags", async () => [{ id: tagId, name: "VIP" }]);
  overrides.set("setContactTags", async (_workspaceId, _contactId, ids) => {
    assigned = ids as string[];
  });

  const result = await applyWorkflowAction(
    KEYS.workspace,
    node("contactAddTag", { tags: ["vip"] }),
    context(),
    KEYS.run,
    `${KEYS.run}:contact-add-tag:execute`,
  );
  assert.match(result.detail, /Added tags: vip/);
  assert.deepEqual(assigned, [tagId]);
  assert.deepEqual(result.context.contact.tags, ["vip"]);
});

test("contactAddNote writes a note with the idempotency marker and replays skip", async () => {
  reset();
  const created: unknown[] = [];
  overrides.set("createNote", async (_workspaceId: unknown, input: unknown) => {
    created.push(input);
    return { id: randomUUID() };
  });
  const key = `${KEYS.run}:note:execute`;
  const first = await applyWorkflowAction(
    KEYS.workspace,
    node("contactAddNote", { title: "Follow up", body: "Call back" }),
    context(),
    KEYS.run,
    key,
  );
  assert.match(first.detail, /Added note Follow up/);
  assert.equal(created.length, 1);
  assert.match(String((created[0] as { body: string }).body), /\[workflow:/);

  const markerValue = `[workflow:${createHash("sha256").update(key).digest("hex").slice(0, 32)}]`;
  overrides.set("listNotesByContact", async () => [
    { id: randomUUID(), body: markerValue, title: "Follow up" },
  ]);
  const replay = await applyWorkflowAction(
    KEYS.workspace,
    node("contactAddNote", { title: "Follow up" }),
    context(),
    KEYS.run,
    key,
  );
  assert.match(replay.detail, /already added/);
  assert.equal(created.length, 1);
});

test("contactAddTask writes a task with a due date and the marker", async () => {
  reset();
  const created: unknown[] = [];
  overrides.set("createTask", async (_workspaceId: unknown, input: unknown) => {
    created.push(input);
    return { id: randomUUID() };
  });
  const result = await applyWorkflowAction(
    KEYS.workspace,
    node("contactAddTask", { title: "Call lead", dueIn: 2, unit: "days" }),
    context(),
    KEYS.run,
    `${KEYS.run}:task:execute`,
  );
  assert.match(result.detail, /Added task Call lead/);
  const input = created[0] as { dueAt?: unknown; description: string };
  assert.ok(input.dueAt, "task has a due date");
  assert.match(input.description, /\[workflow:/);
});

test("opportunityStatus updates the linked opportunity with a normalized status", async () => {
  reset();
  const opportunity = {
    id: randomUUID(),
    title: "Deal",
    primaryContactId: CONTACT_ID,
    source: null,
  };
  overrides.set("listOpportunities", async () => [opportunity]);
  const updated: unknown[] = [];
  overrides.set(
    "updateOpportunity",
    async (_workspaceId: unknown, id: unknown, patch: unknown) => {
      updated.push({ id, patch });
      return opportunity;
    },
  );
  const result = await applyWorkflowAction(
    KEYS.workspace,
    node("opportunityStatus", { status: "Won" }),
    context(),
    KEYS.run,
    `${KEYS.run}:status:execute`,
  );
  assert.match(result.detail, /to won/);
  assert.equal(updated.length, 1);
  assert.deepEqual((updated[0] as { patch: unknown }).patch, { status: "won" });
});

test("webhook actions send the configured method, headers, query params, and body", async () => {
  reset();
  outboundRequests.length = 0;
  await applyWorkflowAction(
    KEYS.workspace,
    node("webhook", {
      url: "https://example.com/endpoint",
      method: "PATCH",
      headers: [{ key: "Authorization", value: "Bearer token" }],
      queryParams: [{ key: "source", value: "workflow" }],
      body: '{"contactId":"{{contact.id}}"}',
    }),
    context(),
    KEYS.run,
    `${KEYS.run}:webhook:execute`,
  );
  assert.equal(outboundRequests.length, 1);
  assert.equal(
    outboundRequests[0]?.url,
    "https://example.com/endpoint?source=workflow",
  );
  assert.equal(outboundRequests[0]?.options["method"], "PATCH");
  assert.deepEqual(outboundRequests[0]?.options["headers"], {
    Authorization: "Bearer token",
    "Content-Type": "application/json",
    "Idempotency-Key": `${KEYS.run}:webhook:execute`,
  });
  assert.equal(
    outboundRequests[0]?.options["body"],
    '{"contactId":"{{contact.id}}"}',
  );
});

test("webhook response JSON is available to later workflow steps", async () => {
  reset();
  const response = await applyWorkflowAction(
    KEYS.workspace,
    node("webhook", {
      url: "https://example.com/graphql",
      method: "POST",
      headers: [{ key: "Content-Type", value: "application/json" }],
      body: '{"query":"{ value }"}',
    }),
    context(),
    KEYS.run,
    `${KEYS.run}:graphql:execute`,
  );
  assert.deepEqual(response.context.values["webhookResponse"], {
    status: 201,
    contentType: "application/json",
    body: { data: { value: "from response" } },
  });
  assert.equal(
    outboundRequests.at(-1)?.options["body"],
    '{"query":"{ value }"}',
  );

  const laterStep = await applyWorkflowAction(
    KEYS.workspace,
    node("customCode", { code: "values.webhookResponse.body.data.value" }),
    response.context,
    KEYS.run,
    `${KEYS.run}:read-response:execute`,
  );
  assert.equal(laterStep.context.values["customResult"], "from response");
});

test("appointmentUpdateStatus delegates confirmation to the booking lifecycle", async () => {
  reset();
  const appointment = {
    id: randomUUID(),
    visitorEmail: "test@example.com",
    visitorName: "Test Contact",
    status: "pending",
  };
  overrides.set("listAppointmentsBetween", async () => [appointment]);
  const updated: unknown[] = [];
  overrides.set(
    "updateAppointment",
    async (_workspaceId: unknown, id: unknown, patch: unknown) => {
      updated.push({ id, patch });
      return appointment;
    },
  );
  const savedOrigin = process.env["NEXT_PUBLIC_APP_URL"];
  const savedSecret = process.env["FUNCTIONS_SECRET"];
  process.env["NEXT_PUBLIC_APP_URL"] = "https://app.example.com";
  process.env["FUNCTIONS_SECRET"] = "test-functions-secret";
  const request = mock.method(
    globalThis,
    "fetch",
    async (url: Parameters<typeof fetch>[0], options?: RequestInit) => {
      assert.equal(
        new URL(String(url)).pathname,
        "/api/v1/workflows/appointment-transition",
      );
      assert.equal(options?.method, "POST");
      const { capability } = JSON.parse(String(options?.body)) as {
        capability: string;
      };
      assert.deepEqual(capability.split(".").slice(0, 3), [
        KEYS.workspace,
        appointment.id,
        "confirmed",
      ]);
      return Response.json({ status: "confirmed", remoteEventRemoved: null });
    },
  );
  try {
    const result = await applyWorkflowAction(
      KEYS.workspace,
      node("appointmentUpdateStatus", { status: "Confirmed" }),
      context(),
      KEYS.run,
      `${KEYS.run}:appointment:execute`,
    );
    assert.match(result.detail, /to confirmed/);
    assert.equal(request.mock.callCount(), 1);
    assert.equal(updated.length, 0, "never update status directly");
  } finally {
    request.mock.restore();
    if (savedOrigin === undefined) delete process.env["NEXT_PUBLIC_APP_URL"];
    else process.env["NEXT_PUBLIC_APP_URL"] = savedOrigin;
    if (savedSecret === undefined) delete process.env["FUNCTIONS_SECRET"];
    else process.env["FUNCTIONS_SECRET"] = savedSecret;
  }
});

function leadContext(company: string | null = null) {
  return {
    contact: {},
    trigger: {
      kind: "leadCaptured",
      data: {
        name: "Ada Lovelace",
        email: "ada@example.com",
        phone: "+1 555 123 4567",
        company,
        visitorId: randomUUID(),
        conversationId: randomUUID(),
      },
    },
    // The preceding leadContactCreate step puts the created contact id here.
    values: { contactId: CONTACT_ID },
    visits: {},
  };
}

test("leadContactCreate uses the typed payload, links the source and is idempotent", async () => {
  reset();
  const created: unknown[] = [];
  const notes: unknown[] = [];
  const links: unknown[] = [];
  const newContact = { id: randomUUID(), name: "Ada Lovelace" };
  const lead = leadContext();
  const typedConversationId = lead.trigger.data.conversationId as string;
  overrides.set("listContacts", async () => []);
  overrides.set(
    "createContact",
    async (_workspaceId: unknown, input: unknown) => {
      created.push(input);
      return newContact;
    },
  );
  overrides.set("linkConversationToContact", async (...args: unknown[]) => {
    links.push(args);
    return true;
  });
  overrides.set("createNote", async (_workspaceId: unknown, input: unknown) => {
    notes.push(input);
    return { id: randomUUID() };
  });
  const key = `${KEYS.run}:lead-contact:execute`;
  const first = await applyWorkflowAction(
    KEYS.workspace,
    node("leadContactCreate", { contactType: "lead" }),
    lead,
    KEYS.run,
    key,
  );
  assert.match(first.detail, /Created contact Ada Lovelace/);
  assert.equal(created.length, 1);
  const input = created[0] as {
    name: string;
    type: string;
    emails: { value: string }[];
    phones: { value: string }[];
    source: string;
  };
  assert.equal(input.name, "Ada Lovelace");
  assert.equal(input.type, "lead");
  assert.deepEqual(input.emails, [{ value: "ada@example.com" }]);
  assert.deepEqual(input.phones, [{ value: "+1 555 123 4567" }]);
  assert.match(input.source, /^\[workflow:/);
  assert.equal(notes.length, 1);
  assert.match(String((notes[0] as { body: string }).body), /Conversation:/);
  assert.deepEqual(links[0], [
    KEYS.workspace,
    typedConversationId,
    newContact.id,
  ]);

  overrides.set("listContacts", async () => [
    {
      ...contact,
      id: newContact.id,
      name: "Ada Lovelace",
      source: input.source,
    },
  ]);
  const replay = await applyWorkflowAction(
    KEYS.workspace,
    node("leadContactCreate", { contactType: "lead" }),
    lead,
    KEYS.run,
    key,
  );
  assert.match(replay.detail, /idempotent replay/);
  assert.equal(created.length, 1, "replay creates no second contact");
  assert.equal(notes.length, 1, "replay creates no second note");
  assert.equal(links.length, 2, "replay still requests the link idempotently");
  assert.deepEqual(links[1], [
    KEYS.workspace,
    typedConversationId,
    newContact.id,
  ]);
});

test("leadCompanyCreate skips a blank company and otherwise finds or creates and links once", async () => {
  reset();
  const created: unknown[] = [];
  const linked: unknown[] = [];
  overrides.set(
    "createCompany",
    async (_workspaceId: unknown, input: unknown) => {
      created.push(input);
      return { id: "company-new", name: (input as { name: string }).name };
    },
  );
  overrides.set(
    "updateContact",
    async (_workspaceId: unknown, id: unknown, patch: unknown) => {
      linked.push({ id, patch });
      return contact;
    },
  );
  overrides.set("listCompanies", async () => []);
  overrides.set("readContactFull", async () => ({
    ...contact,
    companyId: null,
  }));

  const blank = await applyWorkflowAction(
    KEYS.workspace,
    node("leadCompanyCreate"),
    leadContext(null),
    KEYS.run,
    `${KEYS.run}:company-blank:execute`,
  );
  assert.match(blank.detail, /no company in the lead/);
  assert.equal(created.length, 0);

  const key = `${KEYS.run}:company:execute`;
  const first = await applyWorkflowAction(
    KEYS.workspace,
    node("leadCompanyCreate"),
    leadContext("  Analytical Engines  "),
    KEYS.run,
    key,
  );
  assert.match(first.detail, /Linked Test Contact to Analytical Engines/);
  assert.equal(created.length, 1);
  assert.equal((created[0] as { name: string }).name, "Analytical Engines");
  assert.equal(linked.length, 1);
  assert.deepEqual((linked[0] as { patch: unknown }).patch, {
    companyId: "company-new",
  });

  overrides.set("listCompanies", async () => [
    { id: "company-new", name: "Analytical Engines" },
  ]);
  overrides.set("readContactFull", async () => ({
    ...contact,
    companyId: "company-new",
  }));
  const replay = await applyWorkflowAction(
    KEYS.workspace,
    node("leadCompanyCreate"),
    leadContext("Analytical Engines"),
    KEYS.run,
    key,
  );
  assert.match(replay.detail, /already linked/);
  assert.equal(created.length, 1, "replay creates no second company");
  assert.equal(linked.length, 1, "replay does not relink");
});

test("lead actions reject malformed trigger data without writing", async () => {
  reset();
  overrides.set("listContacts", async () => []);
  overrides.set("listCompanies", async () => []);
  const ctx = {
    contact: {},
    trigger: { kind: "leadCaptured", data: { name: "", email: "bad" } },
    values: {},
    visits: {},
  };
  const contactResult = await applyWorkflowAction(
    KEYS.workspace,
    node("leadContactCreate"),
    ctx,
    KEYS.run,
    `${KEYS.run}:bad-contact:execute`,
  );
  assert.match(contactResult.detail, /invalid lead details/);
  const companyResult = await applyWorkflowAction(
    KEYS.workspace,
    node("leadCompanyCreate"),
    ctx,
    KEYS.run,
    `${KEYS.run}:bad-company:execute`,
  );
  assert.match(companyResult.detail, /invalid lead details/);
  assert.equal((calls.get("createContact") ?? []).length, 0);
  assert.equal((calls.get("createCompany") ?? []).length, 0);
});

test("updateCustomValue writes standard contact fields through updateContact", async () => {
  reset();
  const updated: unknown[] = [];
  overrides.set(
    "updateContact",
    async (_workspaceId: unknown, id: unknown, patch: unknown) => {
      updated.push({ id, patch });
      return contact;
    },
  );
  const result = await applyWorkflowAction(
    KEYS.workspace,
    node("updateCustomValue", {
      field: "standard:email",
      value: "new@example.com",
    }),
    context(),
    KEYS.run,
    `${KEYS.run}:standard-email:execute`,
  );
  assert.match(result.detail, /Set email on Test Contact/);
  assert.deepEqual((updated[0] as { patch: unknown }).patch, {
    emails: [{ value: "new@example.com" }],
  });

  const invalid = await applyWorkflowAction(
    KEYS.workspace,
    node("updateCustomValue", {
      field: "standard:email",
      value: "not-an-email",
    }),
    context(),
    KEYS.run,
    `${KEYS.run}:bad-email:execute`,
  );
  assert.match(invalid.detail, /invalid email address/);
  assert.equal(updated.length, 1, "an invalid email is not written");
});

test("updateCustomValue validates custom field types before storing values", async () => {
  reset();
  const written: unknown[] = [];
  const numberField = {
    id: randomUUID(),
    slug: "score",
    name: "Score",
    type: "number",
    options: null,
    archivedAt: null,
    valuesCount: 0,
  };
  const selectField = {
    id: randomUUID(),
    slug: "stage",
    name: "Stage",
    type: "select",
    options: ["New", "Qualified"],
    archivedAt: null,
    valuesCount: 0,
  };
  overrides.set("listCustomFields", async () => [numberField, selectField]);
  overrides.set(
    "setContactCustomValues",
    async (_workspaceId: unknown, id: unknown, values: unknown) => {
      written.push({ id, values });
      return null;
    },
  );

  const number = await applyWorkflowAction(
    KEYS.workspace,
    node("updateCustomValue", {
      field: numberField.id,
      fieldType: "number",
      value: " 42 ",
    }),
    context(),
    KEYS.run,
    `${KEYS.run}:number:execute`,
  );
  assert.match(number.detail, /Set Score to 42/);
  assert.deepEqual((written[0] as { values: unknown }).values, [
    { fieldId: numberField.id, value: "42" },
  ]);

  const badNumber = await applyWorkflowAction(
    KEYS.workspace,
    node("updateCustomValue", { field: numberField.id, value: "many" }),
    context(),
    KEYS.run,
    `${KEYS.run}:bad-number:execute`,
  );
  assert.match(badNumber.detail, /isn't a number/);

  const select = await applyWorkflowAction(
    KEYS.workspace,
    node("updateCustomValue", { field: selectField.id, value: "qualified" }),
    context(),
    KEYS.run,
    `${KEYS.run}:select:execute`,
  );
  assert.match(
    select.detail,
    /Set Stage to Qualified/,
    "the option's stored casing is preserved",
  );

  const badSelect = await applyWorkflowAction(
    KEYS.workspace,
    node("updateCustomValue", { field: selectField.slug, value: "Unknown" }),
    context(),
    KEYS.run,
    `${KEYS.run}:bad-select:execute`,
  );
  assert.match(badSelect.detail, /isn't one of the field's options/);
  assert.equal(written.length, 2, "invalid values never reach the database");
});

function bookingFixtures() {
  const type = {
    id: randomUUID(),
    workspaceId: KEYS.workspace,
    title: "Intro call",
    durationMinutes: 30,
    meetingType: "remote" as const,
    location: null,
    archivedAt: null,
    createdAt: "2026-01-01T00:00:00Z",
  };
  const appointment = (id: string, notes: string) => ({
    id,
    workspaceId: KEYS.workspace,
    conversationId: null,
    typeId: type.id,
    typeTitle: type.title,
    typeDurationMinutes: 30,
    visitorName: "Test Contact",
    visitorEmail: "test@example.com",
    notes,
    meetingType: "remote" as const,
    location: null,
    startAt: bookingState.start,
    endAt: "2026-12-01T10:30:00Z",
    status: "pending" as const,
    googleEventId: null,
    googleMeetLink: null,
    pendingOperation: "book" as const,
    pendingOperationData: null,
    createdAt: "2026-11-01T00:00:00Z",
  });

  bookingState.start = "2026-12-01T10:00:00Z";
  bookingState.calendarConnected = true;
  overrides.set("listAppointmentTypes", async () => [type]);
  overrides.set("getOrCreateAppointmentConfig", async () => ({
    schedule: { timezone: "UTC", intervals: [] },
    horizonDays: 30,
    minNoticeMinutes: 60,
  }));
  overrides.set("listBlockingAppointments", async () => []);
  overrides.set("listAppointmentsBetween", async () => []);
  overrides.set("findDuplicateBookingAppointment", async () => null);
  overrides.set("getCalendarConnectionMeta", async () =>
    bookingState.calendarConnected ? { calendarId: "primary" } : null,
  );
  const created: unknown[] = [];
  overrides.set("reserveAppointment", async (input: unknown) => {
    created.push(input);
    return appointment(
      (input as { id: string }).id,
      (input as { notes: string }).notes,
    );
  });
  return { type, created, appointment, listTypes: async () => [type] };
}

test("bookingLink reserves a real slot, returns a manage URL and is idempotent on replay", async () => {
  reset();
  const { created, listTypes } = bookingFixtures();
  const key = `${KEYS.run}:booking-link:execute`;
  const first = await applyWorkflowAction(
    KEYS.workspace,
    node("bookingLink", {
      type: "any",
      when: "Next available",
      outputVariable: "manageUrl",
    }),
    context(),
    KEYS.run,
    key,
  );
  assert.match(first.detail, /Created booking link for Intro call/);
  assert.equal(created.length, 1);
  const link = first.context.values["manageUrl"];
  assert.match(String(link), /^https:\/\/example\.com\/booking\?token=/);
  const input = created[0] as {
    startAt: string;
    typeId: string;
    selfServiceTokenHash: string;
    notes: string;
  };
  assert.equal(String(input.startAt), bookingState.start);
  assert.equal(input.typeId, (await listTypes())[0]!.id);
  assert.match(input.selfServiceTokenHash, /^hash-/);

  overrides.set("listAppointmentsBetween", async () => [
    {
      id: String(first.context.values["appointmentId"]),
      workspaceId: KEYS.workspace,
      conversationId: null,
      typeId: input.typeId,
      typeTitle: "Intro call",
      typeDurationMinutes: 30,
      visitorName: "Workflow booking link",
      visitorEmail: "",
      notes: input.notes,
      meetingType: "remote" as const,
      location: null,
      startAt: String(input.startAt),
      endAt: "2026-12-01T10:30:00Z",
      status: "pending" as const,
      googleEventId: null,
      googleMeetLink: null,
      pendingOperation: "book" as const,
      pendingOperationData: null,
      createdAt: "2026-11-01T00:00:00Z",
    },
  ]);
  const replay = await applyWorkflowAction(
    KEYS.workspace,
    node("bookingLink", { type: "any", outputVariable: "manageUrl" }),
    first.context,
    KEYS.run,
    key,
  );
  assert.match(replay.detail, /idempotent replay/);
  assert.equal(created.length, 1, "a replay never reserves a second slot");
  assert.equal(replay.context.values["manageUrl"], link);
});

test("bookAppointment uses the lead payload, requires a calendar when confirming and never double-books", async () => {
  reset();
  const { created, appointment } = bookingFixtures();
  const leadContext = {
    contact: {},
    trigger: {
      kind: "leadCaptured",
      data: {
        name: "Ada Lovelace",
        email: "ada@example.com",
        phone: null,
        company: null,
      },
    },
    values: {},
    visits: {},
  };
  const config = { nameSource: "Lead details", when: "Next available" };

  bookingState.calendarConnected = false;
  const noCalendar = await applyWorkflowAction(
    KEYS.workspace,
    node("bookAppointment", { ...config, confirm: true }),
    leadContext,
    KEYS.run,
    `${KEYS.run}:no-calendar:execute`,
  );
  assert.match(noCalendar.detail, /connect Google Calendar/);
  assert.equal(created.length, 0);

  bookingState.calendarConnected = true;
  const key = `${KEYS.run}:book-appointment:execute`;
  const first = await applyWorkflowAction(
    KEYS.workspace,
    node("bookAppointment", { ...config, confirm: false }),
    leadContext,
    KEYS.run,
    key,
  );
  assert.match(first.detail, /Booked Intro call for Ada Lovelace \(pending\)/);
  assert.equal(created.length, 1);
  const input = created[0] as {
    visitorName: string;
    visitorEmail: string;
    notes: string;
  };
  assert.equal(input.visitorName, "Ada Lovelace");
  assert.equal(input.visitorEmail, "ada@example.com");
  assert.match(input.notes, /^\[workflow:/);
  assert.ok(first.context.values["bookingLink"]);

  const tag = input.notes;
  overrides.set("listAppointmentsBetween", async () => [
    appointment(randomUUID(), tag),
  ]);
  const replay = await applyWorkflowAction(
    KEYS.workspace,
    node("bookAppointment", { ...config, confirm: false }),
    first.context,
    KEYS.run,
    key,
  );
  assert.match(replay.detail, /idempotent replay/);
  assert.equal(created.length, 1, "a replay never double-books");
});

test("sendEmail fills contact tokens and sends a signed, expiring request", async () => {
  reset();
  const env = process.env as unknown as Record<string, string | undefined>;
  const saved = [env["FUNCTIONS_SECRET"], env["NEXT_PUBLIC_APP_URL"]];
  env["FUNCTIONS_SECRET"] = "workflow-email-secret";
  env["NEXT_PUBLIC_APP_URL"] = "https://app.example.com";
  const requests: { url: string; init: RequestInit }[] = [];
  const fetchMock = mock.method(
    globalThis,
    "fetch",
    async (url: URL, init: RequestInit) => {
      requests.push({ url: String(url), init });
      return Response.json({
        status: "sent",
        detail: "Sent email to test@example.com",
      });
    },
  );
  try {
    const result = await applyWorkflowAction(
      KEYS.workspace,
      node("sendEmail", {
        mailbox: "",
        to: "{{contact.email}}",
        subject: "Hi {{contact.name}}",
        body: "Welcome, {{contact.name}}.",
      }),
      {
        ...context(),
        contact: {
          ...context().contact,
          email: "test@example.com",
          name: "Test",
        },
      },
      KEYS.run,
      `${KEYS.run}:send-email:execute`,
    );
    assert.equal(result.detail, "Sent email to test@example.com");
    assert.equal(requests.length, 1);
    const request = requests[0]!;
    assert.equal(
      request.url,
      "https://app.example.com/api/internal/mailboxes/workflow-send",
    );
    const raw = String(request.init.body);
    const payload = JSON.parse(raw) as Record<string, unknown>;
    assert.equal(payload["to"], "test@example.com");
    assert.equal(payload["subject"], "Hi Test");
    assert.equal(payload["body"], "Welcome, Test.");
    assert.equal(payload["idempotencyKey"], `${KEYS.run}:send-email:execute`);
    assert.ok(Number(payload["expiresAt"]) - Date.now() <= 60_000);
    const headers = new Headers(request.init.headers);
    assert.equal(
      headers.get("x-systemcraft-signature"),
      createHmac("sha256", "workflow-email-secret")
        .update(`workflow-send-email:${raw}`)
        .digest("hex"),
    );
  } finally {
    fetchMock.mock.restore();
    [env["FUNCTIONS_SECRET"], env["NEXT_PUBLIC_APP_URL"]] = saved;
    if (saved[0] === undefined) delete env["FUNCTIONS_SECRET"];
    if (saved[1] === undefined) delete env["NEXT_PUBLIC_APP_URL"];
  }
});

test("workflow text fills merge fields from the contact record, with fallbacks", async () => {
  reset();
  overrides.set("listCustomFields", async () => []);
  overrides.set("listCustomValues", async () => []);
  const created: unknown[] = [];
  overrides.set("createNote", async (_workspaceId: unknown, input: unknown) => {
    created.push(input);
    return { id: randomUUID() };
  });
  await applyWorkflowAction(
    KEYS.workspace,
    node("contactAddNote", {
      title: "Hi {{contact.first_name}}",
      body: "{{contact.first_name}} <{{contact.email}}>, {{contact.job_title | no title}}",
    }),
    context(),
    KEYS.run,
    `${KEYS.run}:note:execute`,
  );
  const note = created[0] as { title: string; body: string };
  assert.equal(note.title, "Hi Test");
  assert.match(note.body, /^Test <test@example\.com>, no title/);
});

test("conversationContinue fills merge fields in the message it posts", async () => {
  reset();
  overrides.set("listCustomFields", async () => []);
  overrides.set("listCustomValues", async () => []);
  overrides.set("appendConversationMessage", async () => ["m1"]);
  await applyWorkflowAction(
    KEYS.workspace,
    node("conversationContinue", {
      message: "{{contact.first_name}}, finish setup",
      respectDnd: false,
    }),
    {
      ...context(),
      trigger: { kind: "x", data: { conversationId: randomUUID() } },
    },
    KEYS.run,
    `${KEYS.run}:continue-merge:execute`,
  );
  const [, , messages] = calls.get("appendConversationMessage")![0]!.args as [
    unknown,
    unknown,
    { body: string }[],
  ];
  assert.equal(messages[0]!.body, "Test, finish setup");
});

test("text without merge fields reads no contact data", async () => {
  reset();
  overrides.set("appendConversationMessage", async () => ["m1"]);
  await applyWorkflowAction(
    KEYS.workspace,
    node("conversationContinue", {
      message: "Following up",
      respectDnd: false,
    }),
    {
      ...context(),
      trigger: { kind: "x", data: { conversationId: randomUUID() } },
    },
    KEYS.run,
    `${KEYS.run}:continue-plain:execute`,
  );
  assert.equal(calls.get("listCustomValues"), undefined);
  assert.equal(calls.get("readContactFull"), undefined);
  assert.ok(calls.get("appendConversationMessage"));
});

test("sendEmail skips a run without a valid recipient and never calls out", async () => {
  reset();
  const fetchMock = mock.method(globalThis, "fetch", async () =>
    Response.json({}),
  );
  try {
    const result = await applyWorkflowAction(
      KEYS.workspace,
      node("sendEmail", {
        to: "{{contact.missing}}",
        subject: "Hi",
        body: "Hi",
      }),
      context(),
      KEYS.run,
      `${KEYS.run}:send-email-skip:execute`,
    );
    assert.match(result.detail, /no valid recipient/);
    assert.equal(fetchMock.mock.callCount(), 0);
  } finally {
    fetchMock.mock.restore();
  }
});

test("sendEmail treats an empty rich-text body as empty and never calls out", async () => {
  reset();
  const fetchMock = mock.method(globalThis, "fetch", async () =>
    Response.json({}),
  );
  try {
    const result = await applyWorkflowAction(
      KEYS.workspace,
      node("sendEmail", {
        to: "{{contact.email}}",
        subject: "Hi",
        body: "<p></p><p>&nbsp;</p>",
      }),
      context(),
      KEYS.run,
      `${KEYS.run}:send-email-empty-rich:execute`,
    );
    assert.match(result.detail, /subject or message is empty/);
    assert.equal(fetchMock.mock.callCount(), 0);
  } finally {
    fetchMock.mock.restore();
  }
});

test("sendEmail respects email Do Not Disturb unless the toggle is off", async () => {
  reset();
  overrides.set("findContactsForChannelAddress", async () => [CONTACT_ID]);
  overrides.set("readActiveContactFull", async () => ({
    ...contact,
    dnd: false,
    dndEmail: true,
    dndSms: false,
  }));
  const env = process.env as unknown as Record<string, string | undefined>;
  const saved = [env["FUNCTIONS_SECRET"], env["NEXT_PUBLIC_APP_URL"]];
  env["FUNCTIONS_SECRET"] = "workflow-email-secret";
  env["NEXT_PUBLIC_APP_URL"] = "https://app.example.com";
  const fetchMock = mock.method(globalThis, "fetch", async () =>
    Response.json({ status: "sent", detail: "Sent email to test@example.com" }),
  );
  const send = (config: Record<string, unknown>) =>
    applyWorkflowAction(
      KEYS.workspace,
      node("sendEmail", {
        to: "test@example.com",
        subject: "Hi",
        body: "Hi",
        ...config,
      }),
      context(),
      KEYS.run,
      `${KEYS.run}:send-email-dnd:${JSON.stringify(config)}`,
    );
  try {
    // A node saved before the toggle existed respects DND too.
    assert.match((await send({})).detail, /Do Not Disturb on for email/);
    assert.match(
      (await send({ respectDnd: true })).detail,
      /Do Not Disturb on for email/,
    );
    assert.equal(fetchMock.mock.callCount(), 0);
    assert.equal(
      (await send({ respectDnd: false })).detail,
      "Sent email to test@example.com",
    );
    assert.equal(fetchMock.mock.callCount(), 1);
  } finally {
    fetchMock.mock.restore();
    [env["FUNCTIONS_SECRET"], env["NEXT_PUBLIC_APP_URL"]] = saved;
    if (saved[0] === undefined) delete env["FUNCTIONS_SECRET"];
    if (saved[1] === undefined) delete env["NEXT_PUBLIC_APP_URL"];
  }
});

test("conversation messages skip a contact with DND on for that channel", async () => {
  reset();
  const conversationId = randomUUID();
  overrides.set("getConversationSummary", async () => ({
    id: conversationId,
    crmContactId: CONTACT_ID,
    visitor: { channel: "whatsapp" },
  }));
  overrides.set("readActiveContactFull", async () => ({
    ...contact,
    dnd: true,
    dndEmail: true,
    dndSms: true,
  }));
  overrides.set("appendConversationMessage", async () => ["message-1"]);
  const withConversation = {
    ...context(),
    trigger: { ...context().trigger, data: { conversationId } },
  };
  const skipped = await applyWorkflowAction(
    KEYS.workspace,
    node("conversationContinue", { message: "Following up" }),
    withConversation,
    KEYS.run,
    `${KEYS.run}:continue-dnd:execute`,
  );
  assert.match(skipped.detail, /Do Not Disturb on for whatsapp/);
  assert.equal(calls.get("appendConversationMessage"), undefined);

  const sent = await applyWorkflowAction(
    KEYS.workspace,
    node("conversationContinue", {
      message: "Following up",
      respectDnd: false,
    }),
    withConversation,
    KEYS.run,
    `${KEYS.run}:continue-dnd-off:execute`,
  );
  assert.equal(sent.detail, "Continued conversation");
});

test("sendSms and sendWhatsapp send a signed request with the phone from the contact", async () => {
  reset();
  const env = process.env as unknown as Record<string, string | undefined>;
  const saved = [env["FUNCTIONS_SECRET"], env["NEXT_PUBLIC_APP_URL"]];
  env["FUNCTIONS_SECRET"] = "workflow-message-secret";
  env["NEXT_PUBLIC_APP_URL"] = "https://app.example.com";
  const requests: { url: string; init: RequestInit }[] = [];
  const fetchMock = mock.method(
    globalThis,
    "fetch",
    async (url: URL, init: RequestInit) => {
      requests.push({ url: String(url), init });
      return Response.json({ status: "sent", detail: "Sent" });
    },
  );
  try {
    for (const kind of ["sendSms", "sendWhatsapp"] as const) {
      await applyWorkflowAction(
        KEYS.workspace,
        node(kind, {
          to: "{{contact.phone}}",
          message: "Hi {{contact.name}}",
          respectDnd: false,
        }),
        {
          ...context(),
          contact: {
            ...context().contact,
            phone: "+46 70 123 45 67",
            name: "Test",
          },
        },
        KEYS.run,
        `${KEYS.run}:${kind}:execute`,
      );
    }
    assert.equal(requests.length, 2);
    for (const [index, channel] of ["sms", "whatsapp"].entries()) {
      const request = requests[index]!;
      assert.equal(
        request.url,
        "https://app.example.com/api/internal/channels/workflow-send",
      );
      const raw = String(request.init.body);
      const payload = JSON.parse(raw) as Record<string, unknown>;
      assert.equal(payload["channel"], channel);
      assert.equal(payload["to"], "+46 70 123 45 67");
      assert.equal(payload["body"], "Hi Test");
      assert.equal(
        new Headers(request.init.headers).get("x-systemcraft-signature"),
        createHmac("sha256", "workflow-message-secret")
          .update(`workflow-send-message:${raw}`)
          .digest("hex"),
      );
    }
  } finally {
    fetchMock.mock.restore();
    [env["FUNCTIONS_SECRET"], env["NEXT_PUBLIC_APP_URL"]] = saved;
    if (saved[0] === undefined) delete env["FUNCTIONS_SECRET"];
    if (saved[1] === undefined) delete env["NEXT_PUBLIC_APP_URL"];
  }
});

test("sendSms skips a run without a phone number and never calls out", async () => {
  reset();
  const fetchMock = mock.method(globalThis, "fetch", async () =>
    Response.json({}),
  );
  try {
    const result = await applyWorkflowAction(
      KEYS.workspace,
      node("sendSms", { to: "{{contact.missing}}", message: "Hi" }),
      context(),
      KEYS.run,
      `${KEYS.run}:sms:execute`,
    );
    assert.match(result.detail, /no valid phone number/);
    assert.equal(fetchMock.mock.callCount(), 0);
  } finally {
    fetchMock.mock.restore();
  }
});

test("rateLimit lets runs through, then marks the run limited", async () => {
  reset();
  let calls = 0;
  overrides.set("consumeRateLimit", async () => {
    calls += 1;
    return { allowed: calls <= 2, retryAfterMs: 1000 };
  });
  const step = node("rateLimit", {
    limit: 2,
    perHours: 1,
    scope: "All contacts together",
  });
  const run = (n: number) =>
    applyWorkflowAction(
      KEYS.workspace,
      step,
      context(),
      KEYS.run,
      `${KEYS.run}:rate:${n}`,
    );
  assert.equal((await run(1)).context.values["rateLimited"], false);
  assert.equal((await run(2)).context.values["rateLimited"], false);
  const third = await run(3);
  assert.equal(third.context.values["rateLimited"], true);
  assert.match(third.detail, /Rate limit reached \(2 per 1 hour\)/);
});

test("rateLimit counts per workspace and workflow, and skips contactless runs", async () => {
  reset();
  const keys: string[] = [];
  overrides.set("consumeRateLimit", async (input: unknown) => {
    keys.push((input as { key: string }).key);
    return { allowed: true, retryAfterMs: 0 };
  });
  const step = node("rateLimit", {
    limit: 5,
    perHours: 1,
    scope: "Each contact",
  });
  const workflowId = randomUUID();
  const counted = await applyWorkflowAction(
    KEYS.workspace,
    step,
    context(),
    KEYS.run,
    `${KEYS.run}:rate:a`,
    undefined,
    workflowId,
  );
  assert.equal(counted.context.values["rateLimited"], false);
  assert.deepEqual(keys, [
    `workflow-rate:${KEYS.workspace}:${workflowId}:${step.id}:${CONTACT_ID}`,
  ]);
  const contactless = await applyWorkflowAction(
    KEYS.workspace,
    step,
    { ...context(), contact: {}, values: {} },
    KEYS.run,
    `${KEYS.run}:rate:b`,
    undefined,
    workflowId,
  );
  assert.equal(contactless.context.values["rateLimited"], false);
  assert.match(contactless.detail, /no contact to count/);
  assert.equal(keys.length, 1);
});

test("internalNotification writes a workflow notification with the filled text", async () => {
  reset();
  const created: unknown[] = [];
  overrides.set("createNotifications", async (_ws: unknown, input: unknown) => {
    created.push(input);
    return [{ id: "n1" }, { id: "n2" }];
  });
  const workflowId = "00000000-0000-4000-8000-0000000000aa";
  const result = await applyWorkflowAction(
    KEYS.workspace,
    node("internalNotification", {
      title: "New lead {{contact.name}}",
      message: "Call them back",
    }),
    { ...context(), contact: { ...context().contact, name: "Ada" } },
    KEYS.run,
    `${KEYS.run}:notify:execute`,
    undefined,
    workflowId,
  );
  assert.equal(result.detail, "Notified 2 team members");
  const input = created[0] as Record<string, unknown>;
  assert.equal(input["type"], "workflow_notification");
  assert.equal(input["entityType"], "workflow");
  assert.equal(input["entityId"], workflowId);
  assert.deepEqual(input["params"], {
    title: "New lead Ada",
    message: "Call them back",
  });
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  CRM_TAG_NAME_MAX_LENGTH,
  crmTagSchema,
  saveCrmTagSchema,
  setContactTagsInputSchema,
} from "./crm-tags.ts";
import {
  CRM_CUSTOM_VALUE_MAX_LENGTH,
  crmCustomFieldSchema,
  crmCustomValueSchema,
  saveCrmCustomFieldSchema,
  setContactCustomValuesInputSchema,
  updateCrmCustomFieldSchema,
} from "./crm-custom-fields.ts";
import {
  CRM_TASK_TITLE_MAX_LENGTH,
  crmTaskListQuerySchema,
  crmTaskSchema,
  crmTaskViewSchema,
  saveCrmTaskSchema,
  setCrmTaskDoneInputSchema,
} from "./crm-tasks.ts";
import {
  CRM_NOTE_COLORS,
  CRM_NOTE_TITLE_MAX_LENGTH,
  createCrmNoteSchema,
  crmNoteSchema,
  saveCrmNoteSchema,
} from "./crm-notes.ts";
import {
  crmAuditActionSchema,
  crmAuditEntityTypeSchema,
  crmAuditEventSchema,
} from "./crm-audit.ts";
import {
  CRM_SMART_LIST_COLUMNS_MAX,
  CRM_SMART_LIST_NAME_MAX_LENGTH,
  crmContactListQuerySchema,
  crmListQuerySchema,
  crmSmartListConditionSchema,
  crmSmartListFilterSchema,
  crmSmartListSchema,
  crmSmartListSortSchema,
  reorderCrmSmartListsInputSchema,
  saveCrmSmartListSchema,
} from "./crm-smart-lists.ts";
import {
  CRM_IMPORT_ERRORS_MAX,
  completeCrmImportRunSchema,
  crmImportErrorSchema,
  crmImportRunSchema,
  startCrmImportRunSchema,
} from "./crm-imports.ts";

const UUID = "5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f";
const OTHER_UUID = "1a2b3c4d-5e6f-4a9b-8c7d-2b3c4d5e6f7a";
const THIRD_UUID = "9b8a7c6d-5e4f-4a3b-8c1d-0e9f8a7b6c5d";
const NOW = "2026-11-14T00:00:00.000Z";

// -- Tags -------------------------------------------------------------------

const VALID_TAG = {
  id: UUID,
  name: "VIP",
  color: null,
  createdAt: NOW,
  updatedAt: NOW,
};

test("accepts a tag and rejects bad names or colors", () => {
  assert.deepEqual(crmTagSchema.parse(VALID_TAG), VALID_TAG);
  assert.equal(
    crmTagSchema.safeParse({ ...VALID_TAG, color: "red" }).success,
    true,
    "a preset color",
  );
  for (const bad of [
    { name: "" },
    { name: "   " },
    { name: "a".repeat(CRM_TAG_NAME_MAX_LENGTH + 1) },
    { color: "a".repeat(21) },
    { id: "nope" },
  ]) {
    assert.equal(
      crmTagSchema.safeParse({ ...VALID_TAG, ...bad }).success,
      false,
      JSON.stringify(bad),
    );
  }
});

test("the tag save input carries only name and color", () => {
  const input = { name: "VIP", color: "red" };
  assert.deepEqual(saveCrmTagSchema.parse(input), input);
  assert.deepEqual(
    saveCrmTagSchema.parse({ ...input, id: UUID, createdAt: NOW }),
    input,
    "the save input ignores server-owned fields",
  );
  assert.deepEqual(
    saveCrmTagSchema.parse({ name: "VIP" }),
    { name: "VIP" },
    "the color is optional",
  );
});

test("the contact tags input is a complete set", () => {
  const input = { id: OTHER_UUID, tagIds: [UUID, THIRD_UUID] };
  assert.deepEqual(setContactTagsInputSchema.parse(input), input);
  assert.deepEqual(
    setContactTagsInputSchema.parse({ id: OTHER_UUID, tagIds: [] }),
    { id: OTHER_UUID, tagIds: [] },
    "an empty list removes every tag",
  );
  assert.equal(
    setContactTagsInputSchema.safeParse({ id: OTHER_UUID, tagIds: ["nope"] })
      .success,
    false,
    "a non-uuid tag id",
  );
});

// -- Custom fields ----------------------------------------------------------

const VALID_FIELD = {
  id: UUID,
  name: "Plan tier",
  slug: "plan-tier",
  type: "select",
  options: ["Free", "Pro"],
  archivedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
};

test("a select field requires at least one option; other types have none", () => {
  assert.deepEqual(crmCustomFieldSchema.parse(VALID_FIELD), VALID_FIELD);
  assert.equal(
    crmCustomFieldSchema.safeParse({
      ...VALID_FIELD,
      type: "text",
      options: null,
    }).success,
    true,
    "a text field with no options",
  );
  for (const bad of [
    { options: [] },
    { options: null },
    { ...VALID_FIELD, type: "text", options: ["Free"] },
  ]) {
    assert.equal(
      crmCustomFieldSchema.safeParse({ ...VALID_FIELD, ...bad }).success,
      false,
      JSON.stringify(bad),
    );
  }
});

test("the custom field save carries the type but never the slug", () => {
  const input = { name: "Plan tier", type: "select", options: ["Free"] };
  assert.deepEqual(saveCrmCustomFieldSchema.parse(input), input);
  assert.deepEqual(
    saveCrmCustomFieldSchema.parse({
      ...input,
      slug: "plan-tier",
      id: UUID,
      archivedAt: NOW,
    }),
    input,
    "the save input ignores server-owned fields",
  );
  for (const bad of [
    { name: "Plan tier", type: "select" },
    { name: "Plan tier", type: "select", options: [] },
    { name: "", type: "text" },
    { name: "Plan tier", type: "dropdown", options: null },
  ]) {
    assert.equal(
      saveCrmCustomFieldSchema.safeParse(bad as unknown).success,
      false,
      JSON.stringify(bad),
    );
  }
});

test("the custom field update input has no type", () => {
  const input = { name: "Plan tier" };
  assert.deepEqual(updateCrmCustomFieldSchema.parse(input), input);
  assert.deepEqual(
    updateCrmCustomFieldSchema.parse({ ...input, type: "text", slug: "x" }),
    input,
    "the update input ignores the immutable type and the slug",
  );
  assert.equal(
    updateCrmCustomFieldSchema.safeParse({
      name: "Plan tier",
      options: [],
    }).success,
    false,
    "an empty option list",
  );
});

test("custom values serialize number and date fields as strings", () => {
  for (const value of ["42", "1990-05-14", "Pro"]) {
    assert.deepEqual(
      crmCustomValueSchema.parse({ fieldId: UUID, value }),
      { fieldId: UUID, value },
      value,
    );
  }
  assert.deepEqual(
    crmCustomValueSchema.parse({ fieldId: UUID, value: null }),
    { fieldId: UUID, value: null },
    "an unset value",
  );
  assert.equal(
    crmCustomValueSchema.safeParse({
      fieldId: UUID,
      value: "a".repeat(CRM_CUSTOM_VALUE_MAX_LENGTH + 1),
    }).success,
    false,
    "an over-long value",
  );
});

test("the contact custom values input is a complete set", () => {
  const input = {
    id: OTHER_UUID,
    values: [{ fieldId: UUID, value: "42" }],
  };
  assert.deepEqual(setContactCustomValuesInputSchema.parse(input), input);
  assert.deepEqual(
    setContactCustomValuesInputSchema.parse({ id: OTHER_UUID, values: [] }),
    { id: OTHER_UUID, values: [] },
    "an empty list clears every value",
  );
  assert.equal(
    setContactCustomValuesInputSchema.safeParse({
      id: OTHER_UUID,
      values: [{ fieldId: "nope", value: "42" }],
    }).success,
    false,
    "a non-uuid field id",
  );
});

// -- Tasks ------------------------------------------------------------------

const VALID_TASK = {
  id: UUID,
  title: "Send the follow-up",
  description: null,
  dueAt: "2026-11-20T09:00:00.000Z",
  doneAt: null,
  status: "upcoming",
  boardId: null,
  columnId: null,
  columnName: null,
  priority: "none",
  tagIds: [],
  assigneeId: null,
  assigneeName: null,
  contacts: [],
  createdAt: NOW,
  updatedAt: NOW,
};

test("accepts a task and rejects bad titles or due dates", () => {
  assert.deepEqual(crmTaskSchema.parse(VALID_TASK), VALID_TASK);
  for (const bad of [
    { title: "" },
    { title: "   " },
    { title: "a".repeat(CRM_TASK_TITLE_MAX_LENGTH + 1) },
    { dueAt: "tomorrow" },
    { dueAt: "2026-11-20" },
    { status: "pending" },
    { assigneeId: "nope" },
  ]) {
    assert.equal(
      crmTaskSchema.safeParse({ ...VALID_TASK, ...bad }).success,
      false,
      JSON.stringify(bad),
    );
  }
});

test("the task save input carries no computed status", () => {
  const input = {
    title: "Send the follow-up",
    description: "Ask about the roll-out",
    dueAt: "2026-11-20T09:00:00.000Z",
    assigneeId: OTHER_UUID,
  };
  assert.deepEqual(saveCrmTaskSchema.parse(input), input);
  assert.deepEqual(
    saveCrmTaskSchema.parse({
      ...input,
      status: "overdue",
      doneAt: NOW,
      id: UUID,
    }),
    input,
    "the save input ignores the status, doneAt and id",
  );
  assert.deepEqual(
    saveCrmTaskSchema.parse({ ...input, contactIds: [] }),
    { ...input, contactIds: [] },
    "an empty contact list is the complete clear-all set",
  );
  assert.deepEqual(
    saveCrmTaskSchema.parse(input),
    input,
    "a missing contactIds key leaves the associations untouched",
  );
  assert.equal(
    saveCrmTaskSchema.safeParse({
      ...input,
      contactIds: [UUID, "nope"],
    }).success,
    false,
    "a non-uuid contact id",
  );
  assert.equal(
    saveCrmTaskSchema.safeParse({ title: "  " }).success,
    false,
    "a blank title",
  );
});

test("the task list query defaults to the all view", () => {
  assert.deepEqual(crmTaskListQuerySchema.parse({}), { view: "all" });
  assert.deepEqual(crmTaskListQuerySchema.parse({ view: "overdue" }), {
    view: "overdue",
  });
  assert.equal(crmTaskViewSchema.safeParse("soon").success, false);
});

test("the task done input toggles the done state", () => {
  assert.deepEqual(setCrmTaskDoneInputSchema.parse({ id: UUID, done: true }), {
    id: UUID,
    done: true,
  });
  assert.equal(
    setCrmTaskDoneInputSchema.safeParse({ id: UUID, done: "yes" }).success,
    false,
  );
});

// -- Notes ------------------------------------------------------------------

const VALID_NOTE = {
  id: UUID,
  title: null,
  body: "Met at the fair, wants a demo.",
  color: null,
  contacts: [{ id: OTHER_UUID, name: "Robin Example" }],
  createdAt: NOW,
  updatedAt: NOW,
};

test("accepts a note and rejects unknown colors", () => {
  assert.deepEqual(crmNoteSchema.parse(VALID_NOTE), VALID_NOTE);
  for (const color of CRM_NOTE_COLORS) {
    assert.equal(
      crmNoteSchema.safeParse({ ...VALID_NOTE, color }).success,
      true,
      color,
    );
  }
  for (const bad of [
    { color: "pink" },
    { color: "RED" },
    { title: "a".repeat(CRM_NOTE_TITLE_MAX_LENGTH + 1) },
    { contacts: "Robin" },
  ]) {
    assert.equal(
      crmNoteSchema.safeParse({ ...VALID_NOTE, ...bad }).success,
      false,
      JSON.stringify(bad),
    );
  }
  assert.equal(
    crmNoteSchema.safeParse({ ...VALID_NOTE, color: null }).success,
    true,
    "an unset color",
  );
});

test("the note save and create inputs", () => {
  const input = { title: "Follow-up", body: "Call next week.", color: "blue" };
  assert.deepEqual(saveCrmNoteSchema.parse(input), input);
  assert.deepEqual(
    saveCrmNoteSchema.parse({ ...input, id: UUID }),
    input,
    "the save input ignores the id",
  );
  assert.deepEqual(
    createCrmNoteSchema.parse({ ...input, contactId: OTHER_UUID }),
    { ...input, contactId: OTHER_UUID },
  );
  assert.equal(
    createCrmNoteSchema.safeParse(input).success,
    false,
    "a note is created from a contact",
  );
  assert.deepEqual(
    saveCrmNoteSchema.parse({ color: "none" }),
    { color: "none" },
    "an empty note save may only carry the neutral preset",
  );
});

// -- Audit ------------------------------------------------------------------

const VALID_EVENT = {
  id: UUID,
  entityType: "contact",
  entityId: OTHER_UUID,
  entityLabel: "Robin Example",
  action: "edited",
  summary: "Renamed from Robin Example to Robin B. Example",
  actorName: "Youssef",
  createdAt: NOW,
};

test("accepts an audit event and rejects unknown entity types or actions", () => {
  assert.deepEqual(crmAuditEventSchema.parse(VALID_EVENT), VALID_EVENT);
  assert.deepEqual(
    crmAuditEventSchema.parse({
      ...VALID_EVENT,
      summary: null,
      actorName: null,
    }),
    { ...VALID_EVENT, summary: null, actorName: null },
    "summaries and actors may be missing",
  );
  for (const bad of [
    { entityType: "widget" },
    { action: "unknown" },
    { entityId: "nope" },
    { summary: "a".repeat(501) },
  ]) {
    assert.equal(
      crmAuditEventSchema.safeParse({ ...VALID_EVENT, ...bad }).success,
      false,
      JSON.stringify(bad),
    );
  }
  for (const entityType of [
    "contact",
    "company",
    "opportunity",
    "task",
    "note",
  ]) {
    assert.equal(
      crmAuditEntityTypeSchema.safeParse(entityType).success,
      true,
      entityType,
    );
  }
  for (const action of ["created", "edited", "deleted", "merged"]) {
    assert.equal(crmAuditActionSchema.safeParse(action).success, true, action);
  }
});

// -- Smart lists ------------------------------------------------------------

const VALID_FILTER = {
  groups: [
    {
      op: "and",
      conditions: [{ field: "type", operator: "is", values: ["lead"] }],
    },
  ],
};

const VALID_SMART_LIST = {
  id: UUID,
  name: "Hot leads",
  filters: VALID_FILTER,
  sort: { field: "createdAt", direction: "desc" },
  columns: ["name", "type"],
  position: 0,
  createdAt: NOW,
  updatedAt: NOW,
};

test("the filter AST rejects unknown operators and keys", () => {
  assert.deepEqual(crmSmartListFilterSchema.parse(VALID_FILTER), VALID_FILTER);
  assert.equal(
    crmSmartListFilterSchema.safeParse({
      groups: [
        {
          op: "or",
          conditions: [{ field: "type", operator: "is", values: ["lead"] }],
        },
      ],
    }).success,
    false,
    "groups are AND-ed; there is no or",
  );
  assert.equal(
    crmSmartListConditionSchema.safeParse({
      field: "type",
      operator: "contains",
      values: ["lead"],
    }).success,
    false,
    "an unknown operator",
  );
  assert.equal(
    crmSmartListFilterSchema.safeParse({
      groups: [
        {
          op: "and",
          conditions: [{ field: "type", operator: "is", values: ["lead"] }],
          extra: true,
        },
      ],
      extra: true,
    }).success,
    false,
    "the AST is strict about unknown keys",
  );
  assert.equal(
    crmSmartListFilterSchema.safeParse({ groups: [] }).success,
    true,
    "an empty filter matches everything",
  );
  assert.equal(
    crmSmartListFilterSchema.safeParse({
      groups: [{ op: "and", conditions: [] }],
    }).success,
    true,
    "an empty group is allowed and matches everything",
  );
  assert.equal(
    crmSmartListFilterSchema.safeParse({
      groups: [
        {
          op: "and",
          conditions: [
            {
              field: "type",
              operator: "is_any_of",
              values: ["lead", "customer"],
            },
          ],
        },
        {
          op: "and",
          conditions: [
            { field: "custom:uuid-1", operator: "is_not_empty", values: [] },
          ],
        },
      ],
    }).success,
    true,
    "two AND-ed groups over core and custom fields",
  );
});

test("accepts a smart list and rejects bad names, columns or positions", () => {
  assert.deepEqual(
    crmSmartListSchema.parse(VALID_SMART_LIST),
    VALID_SMART_LIST,
  );
  assert.deepEqual(
    crmSmartListSchema.parse({ ...VALID_SMART_LIST, sort: null }),
    { ...VALID_SMART_LIST, sort: null },
    "no sort",
  );
  for (const bad of [
    { name: "" },
    { name: "a".repeat(CRM_SMART_LIST_NAME_MAX_LENGTH + 1) },
    {
      columns: Array.from(
        { length: CRM_SMART_LIST_COLUMNS_MAX + 1 },
        (_, i) => `c${i}`,
      ),
    },
    { position: -1 },
    { position: 0.5 },
    { sort: { field: "createdAt", direction: "up" } },
  ]) {
    assert.equal(
      crmSmartListSchema.safeParse({ ...VALID_SMART_LIST, ...bad }).success,
      false,
      JSON.stringify(bad),
    );
  }
});

test("the smart list save input carries filters and columns", () => {
  const input = {
    name: "Hot leads",
    filters: VALID_FILTER,
    columns: ["name"],
  };
  assert.deepEqual(saveCrmSmartListSchema.parse(input), input);
  assert.deepEqual(
    saveCrmSmartListSchema.parse({
      ...input,
      sort: { field: "name", direction: "asc" },
    }),
    { ...input, sort: { field: "name", direction: "asc" } },
  );
  assert.equal(
    saveCrmSmartListSchema.safeParse({
      ...input,
      filters: { groups: [{ op: "and", conditions: [{ field: "x" }] }] },
    }).success,
    false,
    "a condition needs its operator and values",
  );
});

test("the smart list reorder input is a complete ordered id list", () => {
  const input = { ids: [UUID, OTHER_UUID] };
  assert.deepEqual(reorderCrmSmartListsInputSchema.parse(input), input);
  assert.equal(
    reorderCrmSmartListsInputSchema.safeParse({ ids: ["nope"] }).success,
    false,
  );
});

test("the contacts table query defaults to page one", () => {
  assert.deepEqual(
    crmContactListQuerySchema.parse({ filters: VALID_FILTER }),
    {
      filters: VALID_FILTER,
      page: 1,
      pageSize: 20,
    },
    "pagination defaults apply",
  );
  assert.deepEqual(
    crmListQuerySchema.parse({
      filters: VALID_FILTER,
      search: "  Robin  ",
      sort: null,
      page: 3,
      pageSize: 50,
    }),
    {
      filters: VALID_FILTER,
      search: "Robin",
      sort: null,
      page: 3,
      pageSize: 50,
    },
  );
  for (const bad of [
    { filters: VALID_FILTER, page: 0 },
    { filters: VALID_FILTER, pageSize: 0 },
    { filters: VALID_FILTER, pageSize: 101 },
    { filters: VALID_FILTER, search: "a".repeat(101) },
    { sort: null },
  ]) {
    assert.equal(
      crmContactListQuerySchema.safeParse(bad as unknown).success,
      false,
      JSON.stringify(bad),
    );
  }
  assert.equal(
    crmSmartListSortSchema.safeParse({ field: "name", direction: "asc" })
      .success,
    true,
  );
});

// -- Import runs ------------------------------------------------------------

const VALID_RUN = {
  id: UUID,
  object: "contact",
  mode: "create_update",
  status: "completed",
  fileName: "contacts.csv",
  totalRows: 120,
  createdCount: 100,
  updatedCount: 15,
  skippedCount: 3,
  failedCount: 2,
  errors: [{ row: 4, message: "Invalid email." }],
  startedAt: NOW,
  completedAt: NOW,
  createdByName: "Youssef",
};

test("accepts an import run and rejects bad counts or error rows", () => {
  assert.deepEqual(crmImportRunSchema.parse(VALID_RUN), VALID_RUN);
  assert.deepEqual(
    crmImportRunSchema.parse({ ...VALID_RUN, completedAt: null }),
    { ...VALID_RUN, completedAt: null },
    "a running or failed run has no completion time",
  );
  for (const bad of [
    { object: "widget" },
    { mode: "upsert" },
    { status: "cancelled" },
    { totalRows: -1 },
    { errors: [{ row: 0, message: "Invalid email." }] },
    {
      errors: Array.from({ length: CRM_IMPORT_ERRORS_MAX + 1 }, (_, i) => ({
        row: i + 1,
        message: "Bad row.",
      })),
    },
  ]) {
    assert.equal(
      crmImportRunSchema.safeParse({ ...VALID_RUN, ...bad }).success,
      false,
      JSON.stringify(bad),
    );
  }
  assert.deepEqual(
    crmImportErrorSchema.parse({ row: 12, message: "Missing name." }),
    { row: 12, message: "Missing name." },
  );
});

test("the import start and complete inputs", () => {
  const start = { object: "contact", mode: "create", fileName: "contacts.csv" };
  assert.deepEqual(startCrmImportRunSchema.parse(start), start);
  assert.equal(
    startCrmImportRunSchema.safeParse({ ...start, fileName: "" }).success,
    false,
    "a file name is required",
  );

  const complete = {
    id: UUID,
    totalRows: 10,
    createdCount: 8,
    updatedCount: 0,
    skippedCount: 1,
    failedCount: 1,
    errors: [{ row: 9, message: "Invalid email." }],
  };
  assert.deepEqual(completeCrmImportRunSchema.parse(complete), complete);
  assert.deepEqual(
    completeCrmImportRunSchema.parse({ ...complete, status: "failed" }),
    { ...complete, status: "failed" },
    "the status may be given explicitly",
  );
  assert.equal(
    completeCrmImportRunSchema.safeParse(complete).success,
    true,
    "the status may be omitted; the handler derives it",
  );
});

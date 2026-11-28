/* Smoke test for the CRM data layer against the dev database. Self-cleaning. */
import { readFileSync } from "node:fs";
import { Temporal } from "temporal-polyfill";

for (const line of readFileSync("../../apps/web/.env.local", "utf8").split(
  "\n",
)) {
  const match = line.trim().match(/^([A-Z0-9_]+)=(.*)$/);
  if (match)
    process.env[match[1]] ??= match[2].replace(/^["']|["']$/g, "").trim();
}
process.env["DATABASE_URL"] ??= process.env["DATABASE_URL_UNPOOLED"];

const db = await import("../src/index.ts");

function assert(condition: boolean, label: string): void {
  if (!condition) throw new Error(`FAIL: ${label}`);
  console.log(`ok - ${label}`);
}

// Find the workspace (dev has exactly one in practice).
const workspaces = await db.getDb().orm.public.Workspace.select("id").all();
const workspaceId = workspaces[0].id;
assert(workspaces.length > 0, "workspace found");

let createdTagId: string | null = null;
let createdFieldId: string | null = null;
let companyId: string | null = null;
let contactAId: string | null = null;
let contactBId: string | null = null;
let taskId: string | null = null;
let loserTaskId: string | null = null;
let noteId: string | null = null;
let listId: string | null = null;

try {
  const tag = await db.createTag(workspaceId, {
    name: "smoke-tag",
    color: "#123456",
  });
  createdTagId = tag.id;
  assert(tag.name === "smoke-tag", "createTag record shape");
  let tagExists = false;
  try {
    await db.createTag(workspaceId, { name: "smoke-tag" });
  } catch (error) {
    tagExists = error instanceof db.TagExistsError;
  }
  assert(tagExists, "duplicate tag → TagExistsError");

  const field = await db.createCustomField(workspaceId, {
    name: "Smoke Field",
    type: "select",
    options: ["a", "b"],
  });
  createdFieldId = field.id;
  assert(field.slug === "smoke-field", "slug kebab-case");
  const fields = await db.listCustomFields(workspaceId);
  assert(
    fields.some((f) => f.id === field.id && f.valuesCount === 0),
    "listCustomFields valuesCount",
  );

  const company = await db.createCompany(workspaceId, {
    name: "Smoke Co",
    domain: "smoke.example",
    phone: "+10000000000",
    email: "info@smoke.example",
    street: "1 Way",
    city: "Town",
    state: "ST",
    postalCode: "00000",
    country: "US",
  });
  companyId = company.id;
  assert(
    company.postalCode === "00000" && company.domain === "smoke.example",
    "company new fields round-trip",
  );

  const contactA = await db.createContact(workspaceId, {
    companyId: company.id,
    name: "Smoke One",
    source: "smoke-import",
    dateOfBirth: Temporal.Instant.from("1990-05-05T00:00:00Z"),
    emails: [{ value: "one@smoke.example" }, { value: "dup@smoke.example" }],
    phones: [{ value: "+11111111111" }],
  });
  contactAId = contactA.id;
  assert(
    contactA.source === "smoke-import" && contactA.dateOfBirth !== null,
    "contact new fields round-trip",
  );
  assert(
    contactA.tags.length === 0 && contactA.customValues.length === 0,
    "contact joins empty by default",
  );

  const tagsOnContact = await db.setContactTags(workspaceId, contactA.id, [
    tag.id,
    tag.id,
  ]);
  assert(tagsOnContact.length === 1, "setContactTags dedupes");

  await db.setContactCustomValues(workspaceId, contactA.id, [
    { fieldId: field.id, value: "a" },
  ]);
  const contactAfterJoins = await db.readContactFull(workspaceId, contactA.id);
  assert(contactAfterJoins !== null, "readContactFull");
  assert(
    contactAfterJoins !== null &&
      contactAfterJoins.tags[0]?.id === tag.id &&
      contactAfterJoins.customValues[0]?.value === "a",
    "contact record carries tags + customValues",
  );
  const values = await db.getContactCustomValues(workspaceId, contactA.id);
  assert(values[0]?.fieldId === field.id, "getContactCustomValues");
  await db.setContactCustomValues(workspaceId, contactA.id, [
    { fieldId: field.id },
  ]);
  assert(
    (await db.getContactCustomValues(workspaceId, contactA.id)).length === 0,
    "clearing a custom value deletes the row",
  );
  let fieldNotFound = false;
  try {
    await db.setContactCustomValues(workspaceId, contactA.id, [
      { fieldId: "00000000-0000-0000-0000-000000000000", value: "x" },
    ]);
  } catch (error) {
    fieldNotFound = error instanceof db.CustomFieldNotFoundError;
  }
  assert(fieldNotFound, "foreign field → CustomFieldNotFoundError");

  const task = await db.createTask(workspaceId, {
    title: "Smoke task",
    description: "smoke",
    dueAt: Temporal.Now.instant().add({ minutes: 5 }),
    contactIds: [contactA.id],
  });
  taskId = task.id;
  assert(
    task.contacts.length === 1 && task.contacts[0].id === contactA.id,
    "createTask contact join",
  );
  const tasksAll = await db.listTasks(workspaceId, {
    view: "all",
    search: "smoke",
  });
  assert(
    tasksAll.some((t) => t.id === task.id),
    "listTasks all+search",
  );
  const tasksDueToday = await db.listTasks(workspaceId, { view: "due_today" });
  assert(
    tasksDueToday.some((t) => t.id === task.id),
    "later-today task counts as due_today",
  );
  const tasksUpcoming = await db.listTasks(workspaceId, { view: "upcoming" });
  assert(
    !tasksUpcoming.some((t) => t.id === task.id),
    "due-today task is not 'upcoming' (that view is beyond today)",
  );
  await db.setTaskDone(workspaceId, task.id, true);
  const tasksOverdue = await db.listTasks(workspaceId, { view: "overdue" });
  assert(
    !tasksOverdue.some((t) => t.id === task.id),
    "done task leaves overdue view",
  );

  const note = await db.createNote(workspaceId, {
    body: "smoke note body",
    contactIds: [contactA.id],
  });
  noteId = note.id;
  assert(note.title === null && note.color === null, "createNote record shape");
  assert(
    (await db.listNotesByContact(workspaceId, contactA.id)).some(
      (n) => n.id === note.id,
    ),
    "listNotesByContact",
  );
  assert(
    (await db.listRecentNotes(workspaceId, 5)).some((n) => n.id === note.id),
    "listRecentNotes",
  );

  const list = await db.createSmartList(workspaceId, {
    name: "Smoke list",
    filters: { groups: [] },
    columns: ["name"],
  });
  listId = list.id;
  assert(list.position >= 0, "createSmartList position");
  await db.reorderSmartLists(workspaceId, [list.id]);
  const dup = await db.duplicateSmartList(workspaceId, list.id);
  assert(dup !== null && dup.name === "Smoke list copy", "duplicateSmartList");
  assert(
    dup !== null && (await db.deleteSmartList(workspaceId, dup.id)) !== null,
    "deleteSmartList copy",
  );

  // Merge: B duplicates A on the shared email.
  const contactB = await db.createContact(workspaceId, {
    companyId: company.id,
    name: "Smoke Two",
    source: "loser-source",
    jobTitle: "Loser title",
    emails: [{ value: "one@smoke.example" }, { value: "DUP@smoke.example" }],
    phones: [{ value: "+12222222222" }],
  });
  contactBId = contactB.id;
  await db.setContactTags(workspaceId, contactB.id, [tag.id]);
  await db.setContactCustomValues(workspaceId, contactB.id, [
    { fieldId: field.id, value: "b" },
  ]);
  await db
    .createTask(workspaceId, { title: "Loser task", contactIds: [contactB.id] })
    .then((task) => {
      loserTaskId = task.id;
    });

  const pairs = await db.detectDuplicatePairs(workspaceId);
  assert(
    pairs.some(
      (p) =>
        (p.aId === contactA.id && p.bId === contactB.id) ||
        (p.aId === contactB.id && p.bId === contactA.id),
    ),
    "detectDuplicatePairs finds the pair",
  );

  const merged = await db.mergeContacts(workspaceId, contactA.id, contactB.id, {
    name: "survivor",
    jobTitle: "loser",
    source: "loser",
  });
  assert(merged.name === "Smoke One", "merge keeps picked survivor name");
  assert(
    merged.jobTitle === "Loser title",
    "merge takes picked loser jobTitle",
  );
  assert(
    merged.emails.some((e) => e.value === "dup@smoke.example") &&
      merged.emails.length === 2,
    "email fold dedupes case-insensitively",
  );
  assert(merged.tags.length === 1, "tags union");
  assert(
    merged.customValues[0]?.value === "b",
    "empty custom slot fills from the loser",
  );
  const loserGone = await db.readContactFull(workspaceId, contactB.id);
  assert(loserGone === null, "loser row deleted");
  const loserTask = await db.getTask(workspaceId, loserTaskId);
  assert(
    loserTask !== null && loserTask.contacts.some((c) => c.id === contactA.id),
    "loser task join retargeted to survivor",
  );
  const events = await db.listAuditEvents(
    workspaceId,
    { entityId: contactB.id },
    10,
  );
  assert(
    events.some((e) => e.action === "merged" && e.entityLabel === "Smoke Two"),
    "merged audit event for the loser",
  );

  console.log("SMOKE PASS");
} finally {
  if (contactBId)
    await db
      .getDb()
      .orm.public.CrmContact.select("id")
      .where({ id: contactBId, workspaceId })
      .delete()
      .catch(() => {});
  if (contactAId)
    await db
      .getDb()
      .orm.public.CrmContact.select("id")
      .where({ id: contactAId, workspaceId })
      .delete()
      .catch(() => {});
  if (taskId)
    await db
      .getDb()
      .orm.public.CrmTask.select("id")
      .where({ id: taskId, workspaceId })
      .delete()
      .catch(() => {});
  if (loserTaskId)
    await db
      .getDb()
      .orm.public.CrmTask.select("id")
      .where({ id: loserTaskId, workspaceId })
      .delete()
      .catch(() => {});
  if (noteId)
    await db
      .getDb()
      .orm.public.CrmNote.select("id")
      .where({ id: noteId, workspaceId })
      .delete()
      .catch(() => {});
  if (listId)
    await db
      .getDb()
      .orm.public.CrmSmartList.select("id")
      .where({ id: listId, workspaceId })
      .delete()
      .catch(() => {});
  if (createdFieldId)
    await db
      .getDb()
      .orm.public.CrmCustomField.select("id")
      .where({ id: createdFieldId, workspaceId })
      .delete()
      .catch(() => {});
  if (createdTagId)
    await db
      .getDb()
      .orm.public.CrmTag.select("id")
      .where({ id: createdTagId, workspaceId })
      .delete()
      .catch(() => {});
  if (companyId)
    await db
      .getDb()
      .orm.public.CrmCompany.select("id")
      .where({ id: companyId, workspaceId })
      .delete()
      .catch(() => {});
  console.log("cleanup done");
}

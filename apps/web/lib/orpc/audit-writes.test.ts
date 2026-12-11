import assert from "node:assert/strict";
import test from "node:test";
import { auditActionFor, auditModuleFor, describeWrite, isAuditedWrite } from "./audit-writes.ts";

test("every feature's writes are audited; reads and noise are not", () => {
  assert.equal(isAuditedWrite(["marketing", "socialPlanner", "posts", "create"]), true);
  assert.equal(isAuditedWrite(["features", "updatePolicyBatch"]), true);
  assert.equal(isAuditedWrite(["sites", "publish"]), true);
  assert.equal(isAuditedWrite(["sites", "list"]), false, "reads");
  assert.equal(isAuditedWrite(["inbox", "reply"]), false, "chat traffic");
  assert.equal(isAuditedWrite(["inbox", "markRead"]), false, "read markers");
  assert.equal(isAuditedWrite(["media", "createUpload"]), false, "upload links");
});

test("areas that keep their own audit trail aren't logged twice", () => {
  for (const path of [["crm", "updateContact"], ["customValues", "create"], ["users", "inviteMember"], ["workspace", "update"]]) {
    assert.equal(isAuditedWrite(path), false, path.join("."));
  }
});

test("writes land in the feature area owners filter by", () => {
  assert.equal(auditModuleFor(["marketing", "socialPlanner", "posts", "create"]), "social_planner");
  assert.equal(auditModuleFor(["marketing", "adManager", "campaigns", "create"]), "ads");
  assert.equal(auditModuleFor(["marketing", "snippets", "create"]), "marketing");
  assert.equal(auditModuleFor(["workspaceCalendars", "add"]), "calendars");
  assert.equal(auditModuleFor(["voiceAi", "update"]), "phone");
  assert.equal(isAuditedWrite(["auditLogs", "updateSettings"]), true, "a retention change is itself audited");
  assert.equal(auditModuleFor(["auditLogs", "updateSettings"]), "settings");
  assert.equal(auditModuleFor(["somethingNew", "create"]), "other");
});

test("the verb decides created, updated or deleted", () => {
  assert.equal(auditActionFor("create"), "created");
  assert.equal(auditActionFor("connectImap"), "created");
  assert.equal(auditActionFor("disconnect"), "deleted");
  assert.equal(auditActionFor("trashFile"), "deleted");
  assert.equal(auditActionFor("updatePolicyBatch"), "updated");
  assert.equal(auditActionFor("setEnabled"), "updated");
});

test("an event names the item and lists field names, never their values", () => {
  const event = describeWrite(
    ["mailboxes", "update"],
    { mailboxId: "m-1", displayName: "Sales", password: "hunter2", dailySendLimit: 40 },
    { address: "sales@acme.test" },
  );
  assert.equal(event.name, "sales@acme.test");
  assert.equal(event.action, "updated");
  assert.equal(event.details, "mailboxes.update · displayName, dailySendLimit");
  assert.ok(!event.details.includes("hunter2"));
  assert.ok(!event.details.includes("password"));
});

test("an unnamed item falls back to its area", () => {
  assert.equal(describeWrite(["marketing", "socialPlanner", "posts", "createMany"], {}, null).name, "Social planner posts");
});

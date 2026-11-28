import assert from "node:assert/strict";
import test from "node:test";
import { isNotificationRecipient } from "./notification-recipients.ts";

test("every built-in workspace role may receive notifications", () => {
  for (const role of ["owner", "admin", "member"] as const) {
    assert.equal(isNotificationRecipient({ role, roleId: null }, null), true);
  }
});

test("a custom role is eligible only when it grants conversations.manage", () => {
  assert.equal(
    isNotificationRecipient({ role: "member", roleId: "role-1" }, [
      "conversations.manage",
      "reports.view",
    ]),
    true,
  );
  assert.equal(
    isNotificationRecipient({ role: "owner", roleId: "role-1" }, [
      "reports.view",
    ]),
    false,
  );
  assert.equal(
    isNotificationRecipient({ role: "member", roleId: "role-1" }, null),
    false,
  );
});

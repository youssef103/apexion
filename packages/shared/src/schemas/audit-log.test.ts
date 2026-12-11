import assert from "node:assert/strict";
import test from "node:test";
import {
  AUDIT_LOG_RETENTION_DAYS,
  DEFAULT_AUDIT_LOG_RETENTION_DAYS,
  auditLogModuleSchema,
  auditLogSettingsSchema,
} from "./audit-log.ts";

test("retention accepts only the offered periods, 30 days by default", () => {
  assert.ok(
    (AUDIT_LOG_RETENTION_DAYS as readonly number[]).includes(
      DEFAULT_AUDIT_LOG_RETENTION_DAYS,
    ),
  );
  assert.equal(DEFAULT_AUDIT_LOG_RETENTION_DAYS, 30);
  for (const days of AUDIT_LOG_RETENTION_DAYS) {
    assert.equal(
      auditLogSettingsSchema.safeParse({ retentionDays: days }).success,
      true,
      String(days),
    );
  }
  for (const days of [0, 1, 29, 31, 366, 3650, 30.5, -30]) {
    assert.equal(
      auditLogSettingsSchema.safeParse({ retentionDays: days }).success,
      false,
      String(days),
    );
  }
});

test("an area this build doesn't know reads as other", () => {
  assert.equal(auditLogModuleSchema.parse("sites"), "sites");
  assert.equal(auditLogModuleSchema.parse("somethingAddedLater"), "other");
});

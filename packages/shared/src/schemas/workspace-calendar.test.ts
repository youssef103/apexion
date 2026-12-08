import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseCalendarBookingSettings,
  updateWorkspaceCalendarSchema,
} from "./workspace-calendar.ts";

const own = {
  schedule: {
    timezone: "Europe/Stockholm",
    intervals: [{ day: 1, open: "09:00", close: "12:00" }],
  },
  horizonDays: 14,
  minNoticeMinutes: 60,
};

test("a calendar's own booking hours are used only when they are valid", () => {
  assert.deepEqual(parseCalendarBookingSettings(own), own);
  assert.equal(parseCalendarBookingSettings(null), null);
  assert.equal(parseCalendarBookingSettings({ ...own, horizonDays: 0 }), null);
  assert.equal(parseCalendarBookingSettings("nope"), null);
});

test("updating a calendar can set or clear its own hours", () => {
  const id = "0197b0c8-5b0e-7a3e-9a7c-4a1f2b3c4d5e";
  assert.ok(
    updateWorkspaceCalendarSchema.safeParse({
      calendarId: id,
      bookingSettings: own,
    }).success,
  );
  assert.ok(
    updateWorkspaceCalendarSchema.safeParse({
      calendarId: id,
      bookingSettings: null,
    }).success,
  );
  assert.ok(
    !updateWorkspaceCalendarSchema.safeParse({
      calendarId: id,
      bookingSettings: { ...own, minNoticeMinutes: -1 },
    }).success,
  );
});

import assert from "node:assert/strict";
import test from "node:test";
import type { CalendarWidgetRecord } from "@systemcraft/db";
import { DEFAULT_CALENDAR_WIDGET_FEATURES } from "@systemcraft/shared";
import {
  applyWidgetFeatures,
  toCalendarWidgetUpdate,
  toPublicCalendarWidgetConfig,
  toSavedCalendarWidget,
} from "./settings.ts";

const WIDGET_ID = "00000000-0000-4000-8000-000000000001";

function record(
  overrides: Partial<CalendarWidgetRecord> = {},
): CalendarWidgetRecord {
  return {
    id: WIDGET_ID,
    workspaceId: "00000000-0000-4000-8000-000000000900",
    name: "Booking",
    mode: "floating",
    position: "bottom-right",
    color: "#2563eb",
    provider: "google",
    calendarId: null,
    title: null,
    buttonLabel: null,
    confirmationMessage: null,
    features: { notes: false, bogus: 1 },
    allowedDomains: ["example.com"],
    snippetInstalledAt: null,
    ...overrides,
  };
}

test("stored null copy reads back as empty strings in the console settings", () => {
  const saved = toSavedCalendarWidget(record(), null);
  assert.equal(saved.settings.title, "");
  assert.equal(saved.settings.buttonLabel, "");
  assert.equal(saved.settings.confirmationMessage, "");
  assert.deepEqual(saved.settings.features, {
    ...DEFAULT_CALENDAR_WIDGET_FEATURES,
    notes: false,
  });
  assert.deepEqual(saved.calendar, {
    connected: false,
    provider: "google",
    name: null,
  });
});

test("the calendar status carries only the connection's name, never tokens", () => {
  const saved = toSavedCalendarWidget(record(), {
    bookingId: "b",
    calendarId: "primary",
    calendarSummary: "Team calendar",
    calendarTimezone: "UTC",
    connectedAt: "2026-12-01T00:00:00Z",
  });
  assert.deepEqual(saved.calendar, {
    connected: true,
    provider: "google",
    name: "Team calendar",
  });
});

test("empty copy is stored as null and domains are deduplicated", () => {
  const update = toCalendarWidgetUpdate({
    mode: "inline",
    position: "bottom-left",
    color: "#000000",
    provider: "google",
    calendarId: null,
    title: "  ",
    buttonLabel: "",
    confirmationMessage: "See you soon",
    features: DEFAULT_CALENDAR_WIDGET_FEATURES,
    allowedDomains: ["example.com", "example.com"],
  });
  assert.equal(update.title, null);
  assert.equal(update.buttonLabel, null);
  assert.equal(update.confirmationMessage, "See you soon");
  assert.deepEqual(update.allowedDomains, ["example.com"]);
});

test("the public config serves null for empty copy and hides workspace data", () => {
  const config = toPublicCalendarWidgetConfig(
    record({ title: "", buttonLabel: "Book" }),
  );
  assert.equal(config.title, null);
  assert.equal(config.buttonLabel, "Book");
  assert.equal(config.confirmationMessage, null);
  assert.equal("workspaceId" in config, false);
  assert.equal("allowedDomains" in config, false);
});

test("notes are dropped from a booking when the widget has them off", () => {
  const booking = {
    typeId: WIDGET_ID,
    start: "2026-12-10T10:00:00Z",
    name: "Ada",
    email: "ada@example.com",
    notes: "hello",
  };
  const off = applyWidgetFeatures(booking, {
    ...DEFAULT_CALENDAR_WIDGET_FEATURES,
    notes: false,
  });
  assert.equal("notes" in off, false);
  const on = applyWidgetFeatures(booking, DEFAULT_CALENDAR_WIDGET_FEATURES);
  assert.equal(on.notes, "hello");
});

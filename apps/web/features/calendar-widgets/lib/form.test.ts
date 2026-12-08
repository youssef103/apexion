import assert from "node:assert/strict";
import test from "node:test";
import {
  type CalendarWidgetSettings,
  DEFAULT_CALENDAR_WIDGET_FEATURES,
} from "@systemcraft/shared";
import {
  WORKSPACE_CALENDAR_VALUE,
  calendarIdFromSelectValue,
  calendarSelectValue,
  resolveCopy,
  serializeSettings,
  toFormValues,
  toSettings,
} from "./form.ts";

const saved: CalendarWidgetSettings = {
  mode: "floating",
  position: "bottom-right",
  color: "#2563eb",
  provider: "google",
  calendarId: null,
  title: "",
  buttonLabel: "",
  confirmationMessage: "",
  features: { ...DEFAULT_CALENDAR_WIDGET_FEATURES },
  allowedDomains: ["example.com"],
};

test("loads saved settings into the form unchanged, keeping null and empty copy", () => {
  const values = toFormValues(saved);
  assert.deepEqual(values, saved);
  assert.equal(values.calendarId, null);
  assert.equal(values.title, "");
  assert.notEqual(values.allowedDomains, saved.allowedDomains);
});

test("fills features missing from stored settings with the defaults", () => {
  const partial = {
    ...saved,
    features: { notes: false },
  } as unknown as CalendarWidgetSettings;
  assert.deepEqual(toFormValues(partial).features, {
    ...DEFAULT_CALENDAR_WIDGET_FEATURES,
    notes: false,
  });
});

test("falls back to every default when stored features are not an object", () => {
  const broken = {
    ...saved,
    features: null,
  } as unknown as CalendarWidgetSettings;
  assert.deepEqual(
    toFormValues(broken).features,
    DEFAULT_CALENDAR_WIDGET_FEATURES,
  );
});

test("form values round-trip to the same settings", () => {
  const result = toSettings(toFormValues(saved));
  assert.ok(result.success);
  assert.deepEqual(result.settings, saved);
});

test("blank copy is saved as an empty string, meaning the translated default", () => {
  const result = toSettings({
    ...saved,
    title: "   ",
    buttonLabel: "  Book now  ",
    confirmationMessage: "\n",
  });
  assert.ok(result.success);
  assert.equal(result.settings.title, "");
  assert.equal(result.settings.buttonLabel, "Book now");
  assert.equal(result.settings.confirmationMessage, "");
});

test("normalizes and deduplicates allowed domains", () => {
  const result = toSettings({
    ...saved,
    allowedDomains: ["https://WWW.Example.com/pricing", "www.example.com"],
  });
  assert.ok(result.success);
  assert.deepEqual(result.settings.allowedDomains, ["www.example.com"]);
});

test("rejects copy over the limit and unknown modes", () => {
  assert.equal(toSettings({ ...saved, title: "x".repeat(81) }).success, false);
  assert.equal(toSettings({ ...saved, mode: "popup" }).success, false);
  assert.equal(toSettings({ ...saved, color: "blue" }).success, false);
});

test("maps the workspace calendar to and from the select value", () => {
  assert.equal(calendarSelectValue(null), WORKSPACE_CALENDAR_VALUE);
  assert.equal(
    calendarSelectValue("team@group.calendar"),
    "team@group.calendar",
  );
  assert.equal(calendarIdFromSelectValue(WORKSPACE_CALENDAR_VALUE), null);
  assert.equal(
    calendarIdFromSelectValue("team@group.calendar"),
    "team@group.calendar",
  );
});

test("serializes the same settings identically whatever the key order", () => {
  const reordered: CalendarWidgetSettings = {
    allowedDomains: saved.allowedDomains,
    features: {
      manageLink: true,
      meetingDetails: true,
      notes: true,
      typeStep: true,
    },
    confirmationMessage: "",
    buttonLabel: "",
    title: "",
    calendarId: null,
    provider: "google",
    color: "#2563EB",
    position: "bottom-right",
    mode: "floating",
  };
  assert.equal(serializeSettings(reordered), serializeSettings(saved));
  assert.notEqual(
    serializeSettings({
      ...saved,
      features: { ...saved.features, notes: false },
    }),
    serializeSettings(saved),
  );
});

test("shows the translated default when copy is blank", () => {
  assert.equal(resolveCopy("", "Book a time"), "Book a time");
  assert.equal(resolveCopy("  ", "Book a time"), "Book a time");
  assert.equal(resolveCopy(" Reserve ", "Book a time"), "Reserve");
});

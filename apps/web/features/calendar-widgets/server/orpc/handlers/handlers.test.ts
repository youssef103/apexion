import assert from "node:assert/strict";
import test, { mock } from "node:test";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const WORKSPACE_A = uuid(900);
const WORKSPACE_B = uuid(901);
const WIDGET_A = uuid(1);
const WIDGET_B = uuid(2);

type Widget = {
  id: string;
  workspaceId: string;
  name: string;
  mode: "floating" | "inline";
  position: "bottom-left" | "bottom-right";
  color: string;
  provider: "google";
  calendarId: string | null;
  title: string | null;
  buttonLabel: string | null;
  confirmationMessage: string | null;
  features: unknown;
  allowedDomains: string[];
  snippetInstalledAt: string | null;
};

const widget = (id: string, workspaceId: string): Widget => ({
  id,
  workspaceId,
  name: `Widget ${id.slice(-1)}`,
  mode: "floating",
  position: "bottom-right",
  color: "#2563eb",
  provider: "google",
  calendarId: null,
  title: null,
  buttonLabel: null,
  confirmationMessage: null,
  features: {
    typeStep: true,
    notes: false,
    meetingDetails: true,
    manageLink: true,
  },
  allowedDomains: [],
  snippetInstalledAt: null,
});

const store = new Map<string, Widget>([
  [WIDGET_A, widget(WIDGET_A, WORKSPACE_A)],
  [WIDGET_B, widget(WIDGET_B, WORKSPACE_B)],
]);
const features = new Map<string, { appointments: boolean }>([
  [WORKSPACE_A, { appointments: true }],
  [WORKSPACE_B, { appointments: false }],
]);
const calls: { name: string; args: unknown[] }[] = [];
const record = (name: string, ...args: unknown[]) => calls.push({ name, args });
const owned = (workspaceId: string, widgetId: string) => {
  const found = store.get(widgetId);
  return found && found.workspaceId === workspaceId ? found : null;
};

mock.module("@systemcraft/db", {
  namedExports: {
    listCalendarWidgets: async (workspaceId: string) =>
      [...store.values()].filter((w) => w.workspaceId === workspaceId),
    getCalendarWidget: async (workspaceId: string, widgetId: string) =>
      owned(workspaceId, widgetId),
    getPublicCalendarWidget: async (widgetId: string) =>
      store.get(widgetId) ?? null,
    markCalendarWidgetInstalled: async (widgetId: string) =>
      record("markCalendarWidgetInstalled", widgetId),
    createCalendarWidget: async (workspaceId: string, name: string) => ({
      ...widget(uuid(3), workspaceId),
      name,
    }),
    renameCalendarWidget: async (
      workspaceId: string,
      widgetId: string,
      name: string,
    ) => {
      const found = owned(workspaceId, widgetId);
      return found ? { ...found, name } : null;
    },
    updateCalendarWidget: async (
      workspaceId: string,
      widgetId: string,
      update: Partial<Widget>,
    ) => {
      record("updateCalendarWidget", workspaceId, widgetId, update);
      const found = owned(workspaceId, widgetId);
      return found ? { ...found, ...update } : null;
    },
    deleteCalendarWidget: async (workspaceId: string, widgetId: string) =>
      owned(workspaceId, widgetId) !== null,
    getCalendarConnectionMeta: async () => null,
    getWorkspaceFeatures: async (workspaceId: string) =>
      features.get(workspaceId) ?? { appointments: false },
  },
});
// Any `procedure.a.b.handler(fn)` chain resolves to `fn` itself.
const chain: object = new Proxy(
  {},
  { get: (_t, key) => (key === "handler" ? (fn: unknown) => fn : chain) },
);
mock.module("@/lib/orpc/procedures", {
  namedExports: { base: chain, ownerProcedure: chain },
});
mock.module("@/lib/orpc/handlers/notifications", {
  namedExports: {
    notifyWorkspaceOnce: async (...args: unknown[]) =>
      record("notifyWorkspaceOnce", ...args),
  },
});
mock.module("@/platform/security/public-write-limit", {
  namedExports: {
    BOOKING_PUBLIC_LIMITS: {
      book: { limit: 10, windowMs: 60_000 },
      read: { limit: 120, windowMs: 60_000 },
    },
    enforcePublicWriteLimit: async (...args: unknown[]) =>
      record("enforcePublicWriteLimit", ...args),
  },
});
mock.module("@/features/appointments/server", {
  namedExports: {
    listBookableTypes: async (workspaceId: string) => {
      record("listBookableTypes", workspaceId);
      return { types: [] };
    },
    getBookingAvailability: async (
      workspaceId: string,
      input: unknown,
      options?: unknown,
    ) => {
      record("getBookingAvailability", workspaceId, input, options);
      return { days: [] };
    },
    bookAppointment: async (...args: unknown[]) => {
      record("bookAppointment", ...args);
      return {
        appointment: {
          id: uuid(77),
          typeTitle: "Intro",
          start: "2026-12-10T10:00:00Z",
        },
      };
    },
  },
});

mock.module("@/features/appointments/server/booking/workspace-calendar", {
  namedExports: {
    assertBookableCalendar: async (...args: unknown[]) =>
      record("assertBookableCalendar", ...args),
  },
});

const owner = await import("./calendar-widgets.ts");
const pub = await import("./calendar-widget.ts");
const { CalendarWidgetNotFoundError, FeatureDisabledError } =
  await import("@systemcraft/shared");

type Handler = (args: { context: object; input: unknown }) => Promise<unknown>;
const ownerCall = (fn: unknown, input: unknown, workspaceId = WORKSPACE_A) =>
  (fn as Handler)({ context: { workspaceId }, input });
const publicCall = (fn: unknown, input: unknown) =>
  (fn as Handler)({ context: { headers: new Headers() }, input });
const notFound = (error: unknown) =>
  error instanceof CalendarWidgetNotFoundError;
const disabled = (error: unknown) => error instanceof FeatureDisabledError;

const booking = {
  typeId: uuid(50),
  start: "2026-12-10T10:00:00Z",
  name: "Ada",
  email: "ada@example.com",
  notes: "please call first",
  bookingKey: uuid(60),
};

test("public calls with an unknown widget id are not found", async () => {
  for (const fn of [pub.getConfig, pub.listTypes]) {
    await assert.rejects(publicCall(fn, { widgetId: uuid(404) }), notFound);
  }
  await assert.rejects(
    publicCall(pub.book, { widgetId: uuid(404), ...booking }),
    notFound,
  );
});

test("public calls are refused when the widget's workspace has appointments off", async () => {
  await assert.rejects(
    publicCall(pub.getConfig, { widgetId: WIDGET_B }),
    disabled,
  );
  calls.length = 0;
  await assert.rejects(
    publicCall(pub.book, { widgetId: WIDGET_B, ...booking }),
    disabled,
  );
  assert.equal(
    calls.some((c) => c.name === "bookAppointment"),
    false,
  );
});

test("the workspace comes from the widget record, never from input", async () => {
  calls.length = 0;
  await publicCall(pub.listTypes, {
    widgetId: WIDGET_A,
    workspaceId: WORKSPACE_B,
  });
  await publicCall(pub.getAvailability, {
    widgetId: WIDGET_A,
    workspaceId: WORKSPACE_B,
    typeId: uuid(50),
  });
  const types = calls.find((c) => c.name === "listBookableTypes");
  const availability = calls.find((c) => c.name === "getBookingAvailability");
  assert.equal(types?.args[0], WORKSPACE_A);
  assert.equal(availability?.args[0], WORKSPACE_A);
  assert.equal("widgetId" in (availability?.args[1] as object), false);
});

test("book limits first, strips disabled notes, and books with the key", async () => {
  calls.length = 0;
  await publicCall(pub.book, { widgetId: WIDGET_A, ...booking });
  assert.equal(calls[0]?.name, "enforcePublicWriteLimit");
  assert.equal(calls[0]?.args[1], "booking.book");
  const booked = calls.find((c) => c.name === "bookAppointment");
  assert.ok(booked);
  const [workspaceId, visitorId, input, metadata, bookingKey] = booked.args;
  assert.equal(workspaceId, WORKSPACE_A);
  assert.equal(visitorId, null);
  assert.deepEqual(metadata, {});
  assert.equal(bookingKey, booking.bookingKey);
  assert.deepEqual(input, {
    typeId: booking.typeId,
    start: booking.start,
    name: booking.name,
    email: booking.email,
  });
  const notified = calls.find((c) => c.name === "notifyWorkspaceOnce");
  assert.equal(notified?.args[0], WORKSPACE_A);
});

test("only an embed config request from an allowed domain records installation", async () => {
  calls.length = 0;
  store.set(WIDGET_A, {
    ...widget(WIDGET_A, WORKSPACE_A),
    allowedDomains: ["example.com"],
  });
  await publicCall(pub.getConfig, { widgetId: WIDGET_A });
  await publicCall(pub.getConfig, {
    widgetId: WIDGET_A,
    embedHost: "localhost",
  });
  assert.equal(
    calls.some((c) => c.name === "markCalendarWidgetInstalled"),
    false,
  );

  await publicCall(pub.getConfig, {
    widgetId: WIDGET_A,
    embedHost: "example.com",
  });
  assert.deepEqual(
    calls.find((c) => c.name === "markCalendarWidgetInstalled")?.args,
    [WIDGET_A],
  );
  store.set(WIDGET_A, widget(WIDGET_A, WORKSPACE_A));
});

test("public booking reads are rate limited and use the widget calendar", async () => {
  calls.length = 0;
  const calendarId = uuid(60);
  store.set(WIDGET_A, { ...widget(WIDGET_A, WORKSPACE_A), calendarId });
  await publicCall(pub.listTypes, { widgetId: WIDGET_A });
  await publicCall(pub.getAvailability, {
    widgetId: WIDGET_A,
    typeId: uuid(50),
  });
  await publicCall(pub.book, { widgetId: WIDGET_A, ...booking });
  const limited = calls.filter((c) => c.name === "enforcePublicWriteLimit");
  assert.deepEqual(
    limited.map((c) => c.args[1]),
    ["calendarWidget.read", "calendarWidget.read", "booking.book"],
  );
  const availability = calls.find((c) => c.name === "getBookingAvailability");
  assert.deepEqual(availability?.args[2], { calendarId });
  const booked = calls.find((c) => c.name === "bookAppointment");
  assert.deepEqual(booked?.args[5], { calendarId });
  store.set(WIDGET_A, widget(WIDGET_A, WORKSPACE_A));
});

test("a booking result leaves out what the widget doesn't show", async () => {
  store.set(WIDGET_A, {
    ...widget(WIDGET_A, WORKSPACE_A),
    features: {
      typeStep: true,
      notes: false,
      meetingDetails: false,
      manageLink: false,
    },
  });
  const result = (await publicCall(pub.book, {
    widgetId: WIDGET_A,
    ...booking,
  })) as {
    appointment: { location: string | null; googleMeetLink: string | null };
    token?: string;
  };
  assert.equal(result.token, undefined);
  assert.equal(result.appointment.location, null);
  assert.equal(result.appointment.googleMeetLink, null);
  store.set(WIDGET_A, widget(WIDGET_A, WORKSPACE_A));
});

test("owner update checks the calendar belongs to the workspace", async () => {
  calls.length = 0;
  await ownerCall(owner.update, {
    widgetId: WIDGET_A,
    mode: "inline",
    position: "bottom-left",
    color: "#000000",
    provider: "google",
    calendarId: uuid(61),
    title: "",
    buttonLabel: "Book",
    confirmationMessage: "",
    features: {
      typeStep: true,
      notes: true,
      meetingDetails: true,
      manageLink: true,
    },
    allowedDomains: [],
  });
  const check = calls.find((c) => c.name === "assertBookableCalendar");
  assert.deepEqual(check?.args, [WORKSPACE_A, uuid(61)]);
});

test("owner calls are scoped to the context workspace", async () => {
  await assert.rejects(ownerCall(owner.get, { widgetId: WIDGET_B }), notFound);
  await assert.rejects(
    ownerCall(owner.rename, { widgetId: WIDGET_B, name: "x" }),
    notFound,
  );
  await assert.rejects(
    ownerCall(owner.remove, { widgetId: WIDGET_B }),
    notFound,
  );
  const listed = (await ownerCall(owner.list, {})) as { id: string }[];
  assert.deepEqual(
    listed.map((w) => w.id),
    [WIDGET_A],
  );
  const saved = (await ownerCall(owner.get, { widgetId: WIDGET_A })) as {
    settings: { title: string };
  };
  assert.equal(saved.settings.title, "");
});

test("owner update stores empty copy as null in the context workspace", async () => {
  calls.length = 0;
  const saved = (await ownerCall(owner.update, {
    widgetId: WIDGET_A,
    workspaceId: WORKSPACE_B,
    mode: "inline",
    position: "bottom-left",
    color: "#000000",
    provider: "google",
    calendarId: null,
    title: "",
    buttonLabel: "Book now",
    confirmationMessage: "",
    features: {
      typeStep: true,
      notes: true,
      meetingDetails: true,
      manageLink: true,
    },
    allowedDomains: ["example.com"],
  })) as { settings: { title: string; buttonLabel: string } };
  const update = calls.find((c) => c.name === "updateCalendarWidget");
  assert.equal(update?.args[0], WORKSPACE_A);
  const stored = update?.args[2] as Record<string, unknown>;
  assert.equal(stored.title, null);
  assert.equal(stored.confirmationMessage, null);
  assert.equal(stored.buttonLabel, "Book now");
  assert.equal("workspaceId" in stored, false);
  assert.equal(saved.settings.title, "");
  assert.equal(saved.settings.buttonLabel, "Book now");
});

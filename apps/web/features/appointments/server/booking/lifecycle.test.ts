import assert from "node:assert/strict";
import test from "node:test";
import { GoogleCalendarApiError } from "@/lib/google-calendar/client";
import type {
  CalendarEvent,
  CalendarEventInput,
  CalendarEventPatch,
} from "@/platform/calendar/provider";
import {
  conferenceRequestIdForAppointment,
  googleCalendarAdapter,
  googleEventIdForAppointment,
} from "./google-calendar-adapter.ts";
import {
  CANCEL_CLAIM_FROM,
  cancelAppointmentEvent,
  classifyEventSlot,
  moveAppointmentEvent,
  planPendingRecovery,
  proceedPendingAppointment,
  type AppointmentEventClient,
  type AppointmentLifecycleState,
  type AppointmentPersistence,
  type RescheduleOperation,
} from "./lifecycle.ts";

// ---------------------------------------------------------------------------
// Fixtures and fakes

const APPOINTMENT_ID = "018f1ac0-5f1e-7000-8000-000000000001";
const EVENT_ID = "018f1ac05f1e70008000000000000001";
const MEET_LINK = "https://meet.google.com/abc-defg-hij";
const OLD_START = "2026-11-20T09:00:00Z";
const OLD_END = "2026-11-20T09:30:00Z";
const NEW_START = "2026-11-25T10:00:00Z";
const NEW_END = "2026-11-25T10:30:00Z";

function stateWith(
  overrides: Partial<AppointmentLifecycleState> = {},
): AppointmentLifecycleState {
  return {
    id: APPOINTMENT_ID,
    workspaceId: "018f1ac0-5f1e-7000-8000-000000000002",
    pendingOperation: "book",
    status: "pending",
    typeTitle: "Intro call",
    typeDurationMinutes: 30,
    visitorName: "Sam Visitor",
    visitorEmail: "sam@example.com",
    needsMeet: true,
    location: null,
    startAt: OLD_START,
    endAt: OLD_END,
    googleEventId: null,
    googleMeetLink: null,
    ...overrides,
  };
}

/** The exact pendingOperationData a reschedule claim stores (fence). */
function rescheduleOperation(
  overrides: Partial<RescheduleOperation> = {},
): RescheduleOperation {
  const previous = {
    startAt: OLD_START,
    endAt: OLD_END,
    status: "confirmed" as const,
  };
  const operation: RescheduleOperation = {
    id: "op-1",
    targetStartAt: NEW_START,
    targetEndAt: NEW_END,
    previous,
    data: JSON.stringify({
      id: "op-1",
      targetStartAt: NEW_START,
      targetEndAt: NEW_END,
      previousStartAt: previous.startAt,
      previousEndAt: previous.endAt,
      previousStatus: previous.status,
    }),
    ...overrides,
  };
  return operation;
}

function eventWith(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: EVENT_ID,
    revision: '"etag-1"',
    start: OLD_START,
    end: OLD_END,
    conferenceUrl: null,
    meetingRequestId: EVENT_ID,
    conferenceStatus: "pending",
    ...overrides,
  };
}

type ClientScript = {
  createEvent?: (event: CalendarEventInput) => Promise<CalendarEvent>;
  getEvent?: (eventId: string) => Promise<CalendarEvent>;
  patchEvent?: (
    eventId: string,
    patch: CalendarEventPatch,
    ifMatch?: string,
  ) => Promise<CalendarEvent>;
  deleteEvent?: (
    eventId: string,
    ifMatch?: string,
  ) => Promise<"deleted" | "notFound">;
};

function fakeClient(
  script: ClientScript,
): AppointmentEventClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    eventIdForAppointment: googleEventIdForAppointment,
    createEvent: async (event) => {
      calls.push(`create:${event.id}:${event.meetingRequestId ?? ""}`);
      if (!script.createEvent) throw new Error("unexpected createEvent call");
      return script.createEvent(event);
    },
    getEvent: async (eventId) => {
      calls.push(`get:${eventId}`);
      if (!script.getEvent) throw new Error("unexpected getEvent call");
      return script.getEvent(eventId);
    },
    patchEvent: async (eventId, patch, ifMatch) => {
      calls.push(`patch:${eventId}:${ifMatch ?? ""}`);
      if (!script.patchEvent) throw new Error("unexpected patchEvent call");
      return script.patchEvent(eventId, patch, ifMatch);
    },
    deleteEvent: async (eventId, ifMatch) => {
      calls.push(`delete:${eventId}:${ifMatch ?? ""}`);
      if (!script.deleteEvent) throw new Error("unexpected deleteEvent call");
      return script.deleteEvent(eventId, ifMatch);
    },
  };
}

type PersistenceScript = {
  /** Which guarded writes report "stale" (guard lost). */
  stale?: string[];
};

function fakePersistence(
  script: PersistenceScript = {},
): AppointmentPersistence & {
  log: string[];
} {
  const log: string[] = [];
  const guarded =
    (name: string) =>
    (...args: unknown[]): Promise<boolean> => {
      log.push(`${name}:${args.join(":")}`);
      return Promise.resolve(!script.stale?.includes(name));
    };
  return {
    log,
    saveEventId: (appointmentId, googleEventId, operation) =>
      guarded("saveEventId")(appointmentId, googleEventId, operation),
    saveEventLink: (appointmentId, googleEventId, meetLink, operation) =>
      guarded("saveEventLink")(
        appointmentId,
        googleEventId,
        meetLink,
        operation,
      ),
    confirm: (appointmentId, googleEventId, meetLink, operation) =>
      guarded("confirm")(appointmentId, googleEventId, meetLink, operation),
    cancel: (appointmentId, operation) =>
      guarded("cancel")(appointmentId, operation),
    completeMove: (
      appointmentId,
      startAt,
      endAt,
      status,
      operation,
      expectedData,
    ) =>
      guarded("completeMove")(
        appointmentId,
        startAt,
        endAt,
        status,
        operation,
        expectedData,
      ),
  };
}

/** The default wait: three attempts with a recorded no-op delay. */
function meetWait(attempts = 3): {
  attempts: number;
  delayMs: number;
  delays: number[];
} {
  const delays: number[] = [];
  return { attempts, delayMs: 10, delays };
}

function optionsFor(
  meet: ReturnType<typeof meetWait>,
  selfServiceUrl = "https://app.example.com/booking/abc123",
) {
  return {
    selfServiceUrl,
    meet: {
      ...meet,
      delay: async (ms: number) => {
        meet.delays.push(ms);
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Deterministic remote identifiers and claim policy

test("googleEventIdForAppointment strips the uuid to a valid Calendar event id", () => {
  const eventId = googleEventIdForAppointment(APPOINTMENT_ID);
  assert.equal(eventId, EVENT_ID);
  assert.match(eventId, /^[0-9a-v]{32}$/);
});

test("conferenceRequestIdForAppointment is stable per appointment", () => {
  assert.equal(
    conferenceRequestIdForAppointment(APPOINTMENT_ID),
    conferenceRequestIdForAppointment(APPOINTMENT_ID),
  );
  assert.match(
    conferenceRequestIdForAppointment(APPOINTMENT_ID),
    /^[0-9a-v]{32}$/,
  );
});

test("a cancellation may supersede a reschedule but never a booking", () => {
  // ETag-conditional event mutations make a cancel-over-reschedule safe:
  // the racing PATCH loses with 412/404 and the reschedule's fenced
  // completion loses its guard. An in-flight booking settle must never be
  // superseded.
  assert.deepEqual(CANCEL_CLAIM_FROM, [null, "cancel", "reschedule"]);
  assert.ok(!CANCEL_CLAIM_FROM.includes("book"));
});

// ---------------------------------------------------------------------------
// Event slot classification (reconcile before revert/complete)

test("classifyEventSlot recognizes target, previous, divergent, and unknown", () => {
  const target = { startAt: NEW_START, endAt: NEW_END };
  const previous = { startAt: OLD_START, endAt: OLD_END };
  assert.equal(
    classifyEventSlot({ start: NEW_START, end: NEW_END }, target, previous),
    "target",
  );
  assert.equal(
    classifyEventSlot({ start: OLD_START, end: OLD_END }, target, previous),
    "previous",
  );
  // Offsets and fractional seconds name the same instants.
  assert.equal(
    classifyEventSlot(
      {
        start: "2026-11-25T11:00:00.000+01:00",
        end: "2026-11-25T11:30:00.000+01:00",
      },
      target,
      previous,
    ),
    "target",
  );
  assert.equal(
    classifyEventSlot(
      { start: "2026-11-26T09:00:00Z", end: "2026-11-26T09:30:00Z" },
      target,
      previous,
    ),
    "divergent",
  );
  assert.equal(
    classifyEventSlot({ start: null, end: null }, target, previous),
    "unknown",
  );
});

// ---------------------------------------------------------------------------
// Proceeding a pending appointment

test("creates the event, waits for Meet, invites the guest, and confirms", async () => {
  const client = fakeClient({
    createEvent: async (event) => {
      assert.equal(event.id, EVENT_ID);
      assert.equal(event.meetingRequestId, EVENT_ID);
      assert.equal(event.title, "Intro call");
      assert.deepEqual(event.attendees, undefined); // no guest before Meet exists
      return eventWith({ start: null, end: null, conferenceStatus: "pending" });
    },
    getEvent: async () =>
      eventWith({
        start: null,
        end: null,
        conferenceUrl: MEET_LINK,
        conferenceStatus: "success",
      }),
    patchEvent: async (_eventId, patch, ifMatch) => {
      assert.deepEqual(patch.attendees, [
        { email: "sam@example.com", displayName: "Sam Visitor" },
      ]);
      assert.ok(
        patch.description?.includes("https://app.example.com/booking/abc123"),
      );
      assert.equal(ifMatch, '"etag-1"');
      return eventWith({ start: null, end: null, conferenceUrl: MEET_LINK });
    },
  });
  const persistence = fakePersistence();
  const meet = meetWait();
  const outcome = await proceedPendingAppointment(
    client,
    persistence,
    stateWith(),
    optionsFor(meet),
  );
  assert.deepEqual(outcome, { outcome: "confirmed" });
  assert.deepEqual(client.calls, [
    `create:${EVENT_ID}:${EVENT_ID}`,
    `get:${EVENT_ID}`,
    `patch:${EVENT_ID}:"etag-1"`,
  ]);
  assert.deepEqual(persistence.log, [
    `saveEventId:${APPOINTMENT_ID}:${EVENT_ID}:book`,
    `confirm:${APPOINTMENT_ID}:${EVENT_ID}:${MEET_LINK}:book`,
  ]);
});

test("retries of the same appointment reuse the deterministic event id", async () => {
  const client = fakeClient({
    getEvent: async () =>
      eventWith({
        start: null,
        end: null,
        conferenceUrl: MEET_LINK,
        conferenceStatus: "success",
      }),
    patchEvent: async () =>
      eventWith({ start: null, end: null, conferenceUrl: MEET_LINK }),
  });
  const persistence = fakePersistence();
  const outcome = await proceedPendingAppointment(
    client,
    persistence,
    stateWith({ googleEventId: EVENT_ID }),
    optionsFor(meetWait()),
  );
  assert.deepEqual(outcome, { outcome: "confirmed" });
  assert.deepEqual(client.calls, [
    `get:${EVENT_ID}`,
    `patch:${EVENT_ID}:"etag-1"`,
  ]);
});

test("a 409 on create reconciles the existing event instead of a second one", async () => {
  let createCalls = 0;
  const client = fakeClient({
    createEvent: async () => {
      createCalls += 1;
      throw new GoogleCalendarApiError(
        "Google Calendar request failed (HTTP 409).",
        409,
        null,
      );
    },
    getEvent: async () =>
      eventWith({
        start: null,
        end: null,
        conferenceUrl: MEET_LINK,
        conferenceStatus: "success",
      }),
    patchEvent: async () =>
      eventWith({ start: null, end: null, conferenceUrl: MEET_LINK }),
  });
  const persistence = fakePersistence();
  const outcome = await proceedPendingAppointment(
    client,
    persistence,
    stateWith(),
    optionsFor(meetWait()),
  );
  assert.equal(createCalls, 1);
  assert.deepEqual(outcome, { outcome: "confirmed" });
});

test("a Meet conference that stays pending keeps the appointment pending", async () => {
  const client = fakeClient({
    createEvent: async () =>
      eventWith({ start: null, end: null, conferenceStatus: "pending" }),
    getEvent: async () =>
      eventWith({ start: null, end: null, conferenceStatus: "pending" }),
  });
  const persistence = fakePersistence();
  const meet = meetWait(3);
  const outcome = await proceedPendingAppointment(
    client,
    persistence,
    stateWith(),
    optionsFor(meet),
  );
  assert.deepEqual(outcome, { outcome: "pending" });
  assert.deepEqual(client.calls, [
    `create:${EVENT_ID}:${EVENT_ID}`,
    `get:${EVENT_ID}`,
    `get:${EVENT_ID}`,
    `get:${EVENT_ID}`,
  ]);
  assert.deepEqual(persistence.log, [
    `saveEventId:${APPOINTMENT_ID}:${EVENT_ID}:book`,
  ]);
  assert.deepEqual(meet.delays, [10, 10, 10]);
});

test("a failed Meet conference is cleaned up and the booking cancelled", async () => {
  const client = fakeClient({
    createEvent: async () =>
      eventWith({ start: null, end: null, conferenceStatus: "pending" }),
    getEvent: async () =>
      eventWith({ start: null, end: null, conferenceStatus: "failure" }),
    deleteEvent: async (_eventId, ifMatch) => {
      assert.equal(ifMatch, '"etag-1"');
      return "deleted";
    },
  });
  const persistence = fakePersistence();
  const outcome = await proceedPendingAppointment(
    client,
    persistence,
    stateWith(),
    optionsFor(meetWait(2)),
  );
  assert.deepEqual(outcome, { outcome: "cancelled" });
  assert.deepEqual(persistence.log, [
    `saveEventId:${APPOINTMENT_ID}:${EVENT_ID}:book`,
    `cancel:${APPOINTMENT_ID}:book`,
  ]);
});

test("a guest patch failure keeps the Meet link and stays retryable", async () => {
  const client = fakeClient({
    createEvent: async () =>
      eventWith({ start: null, end: null, conferenceStatus: "pending" }),
    getEvent: async () =>
      eventWith({
        start: null,
        end: null,
        conferenceUrl: MEET_LINK,
        conferenceStatus: "success",
      }),
    patchEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar request failed (HTTP 500).",
        500,
        null,
      );
    },
  });
  const persistence = fakePersistence();
  await assert.rejects(
    proceedPendingAppointment(
      client,
      persistence,
      stateWith(),
      optionsFor(meetWait()),
    ),
    GoogleCalendarApiError,
  );
  assert.deepEqual(persistence.log, [
    `saveEventId:${APPOINTMENT_ID}:${EVENT_ID}:book`,
    `saveEventLink:${APPOINTMENT_ID}:${EVENT_ID}:${MEET_LINK}:book`,
  ]);
});

test("a guest patch always carries the regenerated self-service link", async () => {
  const client = fakeClient({
    getEvent: async () =>
      eventWith({
        start: null,
        end: null,
        conferenceUrl: MEET_LINK,
        conferenceStatus: "success",
      }),
    patchEvent: async (_eventId, patch) => {
      assert.ok(
        patch.description?.includes(
          "https://app.example.com/booking/recovered",
        ),
      );
      return eventWith({ start: null, end: null, conferenceUrl: MEET_LINK });
    },
  });
  const persistence = fakePersistence();
  await proceedPendingAppointment(
    client,
    persistence,
    stateWith({ googleEventId: EVENT_ID, googleMeetLink: MEET_LINK }),
    optionsFor(meetWait(), "https://app.example.com/booking/recovered"),
  );
  assert.ok(client.calls.some((call) => call.startsWith("patch:")));
});

// ---------------------------------------------------------------------------
// Guarded completions: a stale operation never overwrites newer state

test("a lost saveEventId guard stops the settle before any confirmation", async () => {
  const client = fakeClient({
    createEvent: async () =>
      eventWith({ start: null, end: null, conferenceStatus: "pending" }),
    getEvent: async () =>
      eventWith({
        start: null,
        end: null,
        conferenceUrl: MEET_LINK,
        conferenceStatus: "success",
      }),
    patchEvent: async () =>
      eventWith({ start: null, end: null, conferenceUrl: MEET_LINK }),
  });
  const persistence = fakePersistence({ stale: ["saveEventId"] });
  const outcome = await proceedPendingAppointment(
    client,
    persistence,
    stateWith(),
    optionsFor(meetWait()),
  );
  assert.deepEqual(outcome, { outcome: "superseded" });
  assert.deepEqual(client.calls, [`create:${EVENT_ID}:${EVENT_ID}`]);
  assert.deepEqual(persistence.log, [
    `saveEventId:${APPOINTMENT_ID}:${EVENT_ID}:book`,
  ]);
});

test("a lost confirm guard reports the settle as superseded", async () => {
  const client = fakeClient({
    createEvent: async () =>
      eventWith({ start: null, end: null, conferenceStatus: "pending" }),
    getEvent: async () =>
      eventWith({
        start: null,
        end: null,
        conferenceUrl: MEET_LINK,
        conferenceStatus: "success",
      }),
    patchEvent: async () =>
      eventWith({ start: null, end: null, conferenceUrl: MEET_LINK }),
  });
  const persistence = fakePersistence({ stale: ["confirm"] });
  const outcome = await proceedPendingAppointment(
    client,
    persistence,
    stateWith(),
    optionsFor(meetWait()),
  );
  assert.deepEqual(outcome, { outcome: "superseded" });
});

test("a lost cancel guard reports the Meet-failure cleanup as superseded", async () => {
  const client = fakeClient({
    createEvent: async () =>
      eventWith({ start: null, end: null, conferenceStatus: "pending" }),
    getEvent: async () =>
      eventWith({ start: null, end: null, conferenceStatus: "failure" }),
    deleteEvent: async () => "deleted",
  });
  const persistence = fakePersistence({ stale: ["cancel"] });
  const outcome = await proceedPendingAppointment(
    client,
    persistence,
    stateWith(),
    optionsFor(meetWait(2)),
  );
  assert.deepEqual(outcome, { outcome: "superseded" });
});

test("two racing settles of one appointment produce exactly one Calendar event", async () => {
  const createdEventIds: string[] = [];
  const client: AppointmentEventClient = {
    eventIdForAppointment: googleEventIdForAppointment,
    createEvent: async (event) => {
      if (createdEventIds.includes(event.id!)) {
        throw new GoogleCalendarApiError(
          "Google Calendar request failed (HTTP 409).",
          409,
          null,
        );
      }
      createdEventIds.push(event.id!);
      return eventWith({
        id: event.id!,
        start: null,
        end: null,
        conferenceStatus: "pending",
      });
    },
    getEvent: async () =>
      eventWith({
        start: null,
        end: null,
        conferenceUrl: MEET_LINK,
        conferenceStatus: "success",
      }),
    patchEvent: async () =>
      eventWith({ start: null, end: null, conferenceUrl: MEET_LINK }),
    deleteEvent: async () => "deleted",
  };
  const persistence = fakePersistence();
  const options = optionsFor(meetWait());
  const [first, second] = await Promise.all([
    proceedPendingAppointment(client, persistence, stateWith(), options),
    proceedPendingAppointment(client, persistence, stateWith(), options),
  ]);
  assert.deepEqual(first, { outcome: "confirmed" });
  assert.deepEqual(second, { outcome: "confirmed" });
  assert.deepEqual(createdEventIds, [EVENT_ID]);
});

// ---------------------------------------------------------------------------
// Reschedule with ETag-fenced, target-bound operations

test("moveAppointmentEvent patches conditionally and completes with the fence", async () => {
  const client = fakeClient({
    getEvent: async () => eventWith(), // still at the previous slot
    patchEvent: async (_eventId, patch, ifMatch) => {
      assert.deepEqual(patch.start?.dateTime, NEW_START);
      assert.deepEqual(patch.end?.dateTime, NEW_END);
      assert.equal(ifMatch, '"etag-1"');
      return eventWith({ start: NEW_START, end: NEW_END });
    },
  });
  const persistence = fakePersistence();
  const operation = rescheduleOperation();
  const result = await moveAppointmentEvent(
    client,
    persistence,
    stateWith({
      googleEventId: EVENT_ID,
      status: "confirmed",
      pendingOperation: "reschedule",
    }),
    operation,
  );
  assert.deepEqual(result, { remote: "moved", applied: true });
  assert.deepEqual(persistence.log, [
    `completeMove:${APPOINTMENT_ID}:${NEW_START}:${NEW_END}:confirmed:reschedule:${operation.data}`,
  ]);
});

test("moveAppointmentEvent completes without patching when Calendar is already at the target", async () => {
  // The earlier attempt's PATCH may have landed despite an error response.
  const client = fakeClient({
    getEvent: async () => eventWith({ start: NEW_START, end: NEW_END }),
  });
  const persistence = fakePersistence();
  const result = await moveAppointmentEvent(
    client,
    persistence,
    stateWith({
      googleEventId: EVENT_ID,
      status: "confirmed",
      pendingOperation: "reschedule",
    }),
    rescheduleOperation(),
  );
  assert.deepEqual(result, { remote: "moved", applied: true });
  assert.deepEqual(client.calls, [`get:${EVENT_ID}`]);
  assert.deepEqual(persistence.log, [
    `completeMove:${APPOINTMENT_ID}:${NEW_START}:${NEW_END}:confirmed:reschedule:${rescheduleOperation().data}`,
  ]);
});

test("a divergent Calendar event leaves the move pending and writes nothing", async () => {
  // Someone moved the event to a third time: this operation must not
  // complete or revert over the remote change.
  const client = fakeClient({
    getEvent: async () =>
      eventWith({ start: "2026-11-26T09:00:00Z", end: "2026-11-26T09:30:00Z" }),
  });
  const persistence = fakePersistence();
  await assert.rejects(
    moveAppointmentEvent(
      client,
      persistence,
      stateWith({
        googleEventId: EVENT_ID,
        status: "confirmed",
        pendingOperation: "reschedule",
      }),
      rescheduleOperation(),
    ),
  );
  assert.deepEqual(client.calls, [`get:${EVENT_ID}`]);
  assert.deepEqual(persistence.log, []);
});

test("an ambiguous patch failure reconciles: reread at target completes", async () => {
  const client = fakeClient({
    getEvent: async () => eventWith(), // first read: at previous
    patchEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar did not respond.",
        0,
        null,
      );
    },
  });
  // The reread must see the target (the PATCH landed despite the error).
  client.getEvent = async () => eventWith({ start: NEW_START, end: NEW_END });
  const persistence = fakePersistence();
  const operation = rescheduleOperation();
  const result = await moveAppointmentEvent(
    client,
    persistence,
    stateWith({
      googleEventId: EVENT_ID,
      status: "confirmed",
      pendingOperation: "reschedule",
    }),
    operation,
  );
  assert.deepEqual(result, { remote: "moved", applied: true });
  assert.deepEqual(persistence.log, [
    `completeMove:${APPOINTMENT_ID}:${NEW_START}:${NEW_END}:confirmed:reschedule:${operation.data}`,
  ]);
});

test("an old-slot reread after a timed-out patch stays pending (no rollback)", async () => {
  // Ruling 3: a timed-out request may still commit after the reread, so an
  // old-slot view is NOT proof the PATCH never landed. The operation stays
  // pending and blocking; nothing is reverted or cleared.
  const client = fakeClient({
    getEvent: async () => eventWith(), // both reads: at previous
    patchEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar did not respond.",
        0,
        null,
      );
    },
  });
  const persistence = fakePersistence();
  const operation = rescheduleOperation();
  await assert.rejects(
    moveAppointmentEvent(
      client,
      persistence,
      stateWith({
        googleEventId: EVENT_ID,
        status: "confirmed",
        pendingOperation: "reschedule",
      }),
      operation,
    ),
  );
  assert.deepEqual(persistence.log, []);
});

test("a same-target retry after a pending patch converges toward the target", async () => {
  // The retry fetches a fresh ETag and retries; a divergent third-party
  // time is never overwritten unconditionally.
  const client = fakeClient({
    getEvent: async () => eventWith(), // first attempt: at previous, patch times out
    patchEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar did not respond.",
        0,
        null,
      );
    },
  });
  const persistence = fakePersistence();
  const operation = rescheduleOperation();
  const state = stateWith({
    googleEventId: EVENT_ID,
    status: "confirmed",
    pendingOperation: "reschedule",
  });
  await assert.rejects(
    moveAppointmentEvent(client, persistence, state, operation),
  );
  // Retry: the event is still at the previous slot (fresh ETag), and this
  // time the patch succeeds and the fenced completion applies.
  client.getEvent = async () => eventWith({ revision: '"etag-2"' });
  client.patchEvent = async (_eventId, patch, ifMatch) => {
    assert.equal(ifMatch, '"etag-2"');
    return eventWith({ revision: '"etag-3"', start: NEW_START, end: NEW_END });
  };
  const result = await moveAppointmentEvent(
    client,
    persistence,
    state,
    operation,
  );
  assert.deepEqual(result, { remote: "moved", applied: true });
  assert.deepEqual(persistence.log, [
    `completeMove:${APPOINTMENT_ID}:${NEW_START}:${NEW_END}:confirmed:reschedule:${operation.data}`,
  ]);
});

test("a 412 whose reread shows the previous keeps the move pending", async () => {
  // A conditional 412 must never be retried blindly or treated as success
  // unless the reread proves the target.
  const client = fakeClient({
    getEvent: async () => eventWith(),
    patchEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar request failed (HTTP 412).",
        412,
        null,
      );
    },
  });
  const persistence = fakePersistence();
  const operation = rescheduleOperation();
  await assert.rejects(
    moveAppointmentEvent(
      client,
      persistence,
      stateWith({
        googleEventId: EVENT_ID,
        status: "confirmed",
        pendingOperation: "reschedule",
      }),
      operation,
    ),
    (error: unknown) =>
      error instanceof GoogleCalendarApiError && error.status === 412,
  );
  assert.deepEqual(persistence.log, []);
});

test("a 412 whose reread shows the target completes the move", async () => {
  const client = fakeClient({
    getEvent: async () => eventWith(),
    patchEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar request failed (HTTP 412).",
        412,
        null,
      );
    },
  });
  client.getEvent = async () => eventWith({ start: NEW_START, end: NEW_END });
  const persistence = fakePersistence();
  const operation = rescheduleOperation();
  const result = await moveAppointmentEvent(
    client,
    persistence,
    stateWith({
      googleEventId: EVENT_ID,
      status: "confirmed",
      pendingOperation: "reschedule",
    }),
    operation,
  );
  assert.deepEqual(result, { remote: "moved", applied: true });
  assert.deepEqual(persistence.log, [
    `completeMove:${APPOINTMENT_ID}:${NEW_START}:${NEW_END}:confirmed:reschedule:${operation.data}`,
  ]);
});

test("a reschedule racing a cancellation that deleted the event stays pending", async () => {
  // Cancel-vs-reschedule ETag interleaving: the cancellation claimed the
  // row and deleted the event; the reschedule's conditional PATCH gets 412
  // and its reread finds nothing. The move writes nothing and stays
  // pending — the cancellation owns the appointment.
  const client = fakeClient({
    getEvent: async () => eventWith(),
    patchEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar request failed (HTTP 412).",
        412,
        null,
      );
    },
  });
  client.getEvent = async () => {
    throw new GoogleCalendarApiError(
      "Google Calendar request failed (HTTP 404).",
      404,
      null,
    );
  };
  const persistence = fakePersistence();
  await assert.rejects(
    moveAppointmentEvent(
      client,
      persistence,
      stateWith({
        googleEventId: EVENT_ID,
        status: "confirmed",
        pendingOperation: "reschedule",
      }),
      rescheduleOperation(),
    ),
  );
  assert.deepEqual(persistence.log, []);
});

test("a move whose event is already gone stays pending without remote writes", async () => {
  const client = fakeClient({
    getEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar request failed (HTTP 404).",
        404,
        null,
      );
    },
  });
  const persistence = fakePersistence();
  await assert.rejects(
    moveAppointmentEvent(
      client,
      persistence,
      stateWith({
        googleEventId: EVENT_ID,
        status: "confirmed",
        pendingOperation: "reschedule",
      }),
      rescheduleOperation(),
    ),
  );
  assert.deepEqual(client.calls, [`get:${EVENT_ID}`]);
  assert.deepEqual(persistence.log, []);
});

test("a failed reread keeps the operation pending (uncertain state)", async () => {
  const client = fakeClient({
    getEvent: async () => eventWith(),
    patchEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar did not respond.",
        0,
        null,
      );
    },
  });
  client.getEvent = async () => {
    throw new GoogleCalendarApiError(
      "Google Calendar did not respond.",
      0,
      null,
    );
  };
  const persistence = fakePersistence();
  await assert.rejects(
    moveAppointmentEvent(
      client,
      persistence,
      stateWith({
        googleEventId: EVENT_ID,
        status: "confirmed",
        pendingOperation: "reschedule",
      }),
      rescheduleOperation(),
    ),
  );
  assert.deepEqual(persistence.log, []);
});

test("a stale reschedule completion never overwrites newer state", async () => {
  const client = fakeClient({
    getEvent: async () => eventWith(),
    patchEvent: async () => eventWith({ start: NEW_START, end: NEW_END }),
  });
  const persistence = fakePersistence({ stale: ["completeMove"] });
  const result = await moveAppointmentEvent(
    client,
    persistence,
    stateWith({
      googleEventId: EVENT_ID,
      status: "confirmed",
      pendingOperation: "reschedule",
    }),
    rescheduleOperation(),
  );
  assert.deepEqual(result, { remote: "moved", applied: false });
});

test("moveAppointmentEvent completes locally when there is no event yet", async () => {
  const client = fakeClient({});
  const persistence = fakePersistence();
  const operation = rescheduleOperation();
  const result = await moveAppointmentEvent(
    client,
    persistence,
    stateWith({ status: "confirmed", pendingOperation: "reschedule" }),
    operation,
  );
  assert.deepEqual(result, { remote: "skipped", applied: true });
  assert.deepEqual(client.calls, []);
  assert.deepEqual(persistence.log, [
    `completeMove:${APPOINTMENT_ID}:${NEW_START}:${NEW_END}:confirmed:reschedule:${operation.data}`,
  ]);
});

// ---------------------------------------------------------------------------
// Cancel with conditional delete

test("cancelAppointmentEvent reads the event, deletes with If-Match, cancels", async () => {
  const client = fakeClient({
    getEvent: async () => eventWith(),
    deleteEvent: async (_eventId, ifMatch) => {
      assert.equal(ifMatch, '"etag-1"');
      return "deleted";
    },
  });
  const persistence = fakePersistence();
  const applied = await cancelAppointmentEvent(
    client,
    persistence,
    stateWith({
      googleEventId: EVENT_ID,
      status: "confirmed",
      pendingOperation: "cancel",
    }),
  );
  assert.equal(applied, true);
  assert.deepEqual(client.calls, [
    `get:${EVENT_ID}`,
    `delete:${EVENT_ID}:"etag-1"`,
  ]);
  assert.deepEqual(persistence.log, [`cancel:${APPOINTMENT_ID}:cancel`]);
});

test("cancelAppointmentEvent falls back to the deterministic event id", async () => {
  const client = fakeClient({
    getEvent: async () => eventWith(),
    deleteEvent: async () => "deleted",
  });
  const persistence = fakePersistence();
  const applied = await cancelAppointmentEvent(
    client,
    persistence,
    stateWith({ googleEventId: null, pendingOperation: "cancel" }),
  );
  assert.equal(applied, true);
  assert.deepEqual(client.calls, [
    `get:${EVENT_ID}`,
    `delete:${EVENT_ID}:"etag-1"`,
  ]);
  assert.deepEqual(persistence.log, [`cancel:${APPOINTMENT_ID}:cancel`]);
});

test("a missing event is confirmed cancellation without a delete", async () => {
  const client = fakeClient({
    getEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar request failed (HTTP 404).",
        404,
        null,
      );
    },
  });
  const persistence = fakePersistence();
  const applied = await cancelAppointmentEvent(
    client,
    persistence,
    stateWith({ googleEventId: null, pendingOperation: "cancel" }),
  );
  assert.equal(applied, true);
  assert.deepEqual(client.calls, [`get:${EVENT_ID}`]);
  assert.deepEqual(persistence.log, [`cancel:${APPOINTMENT_ID}:cancel`]);
});

test("an HTTP 410 on the event read keeps cancellation pending", async () => {
  const methods: (string | undefined)[] = [];
  const { events } = googleCalendarAdapter("test-token", async (_url, init) => {
    methods.push(init?.method);
    return new Response(null, { status: 410 });
  });
  const persistence = fakePersistence();

  await assert.rejects(
    cancelAppointmentEvent(
      events,
      persistence,
      stateWith({ googleEventId: EVENT_ID, pendingOperation: "cancel" }),
    ),
    (error: unknown) =>
      error instanceof GoogleCalendarApiError && error.status === 410,
  );
  assert.deepEqual(methods, ["GET"]);
  assert.deepEqual(persistence.log, []);
});

test("a stale ETag keeps the cancellation pending without marking it cancelled", async () => {
  const client = fakeClient({
    getEvent: async () => eventWith(),
    deleteEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar request failed (HTTP 412).",
        412,
        null,
      );
    },
  });
  const persistence = fakePersistence();
  await assert.rejects(
    cancelAppointmentEvent(
      client,
      persistence,
      stateWith({
        googleEventId: EVENT_ID,
        status: "confirmed",
        pendingOperation: "cancel",
      }),
    ),
    (error: unknown) =>
      error instanceof GoogleCalendarApiError && error.status === 412,
  );
  // No guarded write: the cancellation stays retryable, never falsely done.
  assert.deepEqual(persistence.log, []);
});

test("an uncertain delete keeps the pending-cancel state", async () => {
  const client = fakeClient({
    getEvent: async () => eventWith(),
    deleteEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar did not respond.",
        0,
        null,
      );
    },
  });
  const persistence = fakePersistence();
  await assert.rejects(
    cancelAppointmentEvent(
      client,
      persistence,
      stateWith({
        googleEventId: EVENT_ID,
        status: "confirmed",
        pendingOperation: "cancel",
      }),
    ),
  );
  assert.deepEqual(persistence.log, []);
});

test("a delete racing to 404 still cancels (the event is gone)", async () => {
  const client = fakeClient({
    getEvent: async () => eventWith(),
    deleteEvent: async () => {
      throw new GoogleCalendarApiError(
        "Google Calendar request failed (HTTP 404).",
        404,
        null,
      );
    },
  });
  const persistence = fakePersistence();
  const applied = await cancelAppointmentEvent(
    client,
    persistence,
    stateWith({
      googleEventId: EVENT_ID,
      status: "confirmed",
      pendingOperation: "cancel",
    }),
  );
  assert.equal(applied, true);
  assert.deepEqual(persistence.log, [`cancel:${APPOINTMENT_ID}:cancel`]);
});

test("a stale cancel completion reports as not applied", async () => {
  const client = fakeClient({
    getEvent: async () => eventWith(),
    deleteEvent: async () => "deleted",
  });
  const persistence = fakePersistence({ stale: ["cancel"] });
  const applied = await cancelAppointmentEvent(
    client,
    persistence,
    stateWith({
      googleEventId: EVENT_ID,
      status: "confirmed",
      pendingOperation: "cancel",
    }),
  );
  assert.equal(applied, false);
});

// ---------------------------------------------------------------------------
// Pending recovery planning

test("planPendingRecovery conflicts while a cancellation owns the appointment", () => {
  assert.equal(
    planPendingRecovery({
      googleEventId: "evt-1",
      deterministicEventExists: true,
      pendingOperation: "cancel",
    }),
    "conflict",
  );
  assert.equal(
    planPendingRecovery({
      googleEventId: null,
      deterministicEventExists: false,
      pendingOperation: "cancel",
    }),
    "conflict",
  );
});

test("planPendingRecovery reconciles when the event id is known or exists", () => {
  assert.equal(
    planPendingRecovery({
      googleEventId: "evt-1",
      deterministicEventExists: null,
      pendingOperation: "book",
    }),
    "reconcile",
  );
  assert.equal(
    planPendingRecovery({
      googleEventId: null,
      deterministicEventExists: true,
      pendingOperation: null,
    }),
    "reconcile",
  );
});

test("planPendingRecovery rechecks availability when no event exists anywhere", () => {
  assert.equal(
    planPendingRecovery({
      googleEventId: null,
      deterministicEventExists: false,
      pendingOperation: "book",
    }),
    "recheck-availability",
  );
  assert.equal(
    planPendingRecovery({
      googleEventId: null,
      deterministicEventExists: null,
      pendingOperation: "book",
    }),
    "recheck-availability",
  );
});

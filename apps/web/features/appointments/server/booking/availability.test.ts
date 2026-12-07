import assert from "node:assert/strict";
import test from "node:test";
import { Temporal } from "temporal-polyfill";
import {
  bookingAvailability,
  computeAvailability,
  isSlotOffered,
  localDayOf,
  type AvailabilitySettings,
  type AvailabilityStores,
  type BusyIntervalInput,
} from "./availability.ts";

// ---------------------------------------------------------------------------
// Fixtures

/** Monday–Friday 09:00–17:00 in UTC, plus a Sunday interval where needed. */
function settingsWith(
  overrides: Partial<AvailabilitySettings> = {},
): AvailabilitySettings {
  return {
    schedule: {
      timezone: "UTC",
      intervals: [{ day: 1, open: "09:00", close: "17:00" }],
    },
    horizonDays: 30,
    minNoticeMinutes: 24 * 60,
    ...overrides,
  };
}

function busyAt(start: string, end: string): BusyIntervalInput {
  return { start, end };
}

/** `now` defaults to a Monday 2026-11-16T10:00:00Z; type lasts 60 minutes. */
function storesWith(
  overrides: {
    now?: Temporal.Instant;
    settings?: AvailabilitySettings | null;
    durationMinutes?: number;
    busy?: BusyIntervalInput[] | Error;
  } = {},
): AvailabilityStores & { durationMinutes: number } {
  const busy: AvailabilityStores["busy"] = async () => {
    if (overrides.busy instanceof Error) throw overrides.busy;
    return overrides.busy ?? [];
  };
  return {
    now: () => overrides.now ?? Temporal.Instant.from("2026-11-16T10:00:00Z"),
    settings: async () => overrides.settings ?? settingsWith(),
    type: async () => ({ durationMinutes: overrides.durationMinutes ?? 60 }),
    busy,
    durationMinutes: overrides.durationMinutes ?? 60,
  } as const;
}

const MONDAY_9AM = "2026-11-16T09:00:00Z";

// ---------------------------------------------------------------------------
// Pure slot computation

test("offers aligned slots inside schedule hours", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [{ day: 1, open: "09:00", close: "12:00" }],
    },
    durationMinutes: 60,
    horizonDays: 1,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    startDay: "2026-11-16",
    busy: [],
  });
  assert.equal(result.timezone, "UTC");
  assert.deepEqual(result.slots, [
    "2026-11-16T09:00:00Z",
    "2026-11-16T10:00:00Z",
    "2026-11-16T11:00:00Z",
  ]);
});

test("aligns the first slot up to the five-minute grid", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [{ day: 1, open: "09:03", close: "10:30" }],
    },
    durationMinutes: 30,
    horizonDays: 1,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    startDay: "2026-11-16",
    busy: [],
  });
  assert.deepEqual(result.slots, [
    "2026-11-16T09:05:00Z",
    "2026-11-16T09:35:00Z",
  ]);
});

test("drops an interval shorter than the appointment duration", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [{ day: 1, open: "09:00", close: "09:30" }],
    },
    durationMinutes: 60,
    horizonDays: 30,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    startDay: "2026-11-16",
    busy: [],
  });
  assert.deepEqual(result.slots, []);
});

test("maps schedule day 0 to Sunday and day 1 to Monday", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [
        { day: 0, open: "08:00", close: "09:00" },
        { day: 1, open: "08:00", close: "09:00" },
      ],
    },
    durationMinutes: 60,
    horizonDays: 7,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    startDay: "2026-11-16",
    busy: [],
  });
  // Monday 2026-11-16 and Sunday 2026-11-22.
  assert.deepEqual(result.slots, [
    "2026-11-16T08:00:00Z",
    "2026-11-22T08:00:00Z",
  ]);
});

test("keeps slots inside the interval; the last one ends at close", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [{ day: 1, open: "09:00", close: "10:00" }],
    },
    durationMinutes: 30,
    horizonDays: 1,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    startDay: "2026-11-16",
    busy: [],
  });
  assert.deepEqual(result.slots, [
    "2026-11-16T09:00:00Z",
    "2026-11-16T09:30:00Z",
  ]);
});

test("slots in the schedule's time zone carry real instants", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "Europe/Berlin",
      intervals: [{ day: 1, open: "09:00", close: "10:00" }],
    },
    durationMinutes: 30,
    horizonDays: 1,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    startDay: "2026-11-16",
    busy: [],
  });
  // 09:00–10:00 in Berlin in winter is 08:00–09:00 UTC.
  assert.deepEqual(result.slots, [
    "2026-11-16T08:00:00Z",
    "2026-11-16T08:30:00Z",
  ]);
});

// ---------------------------------------------------------------------------
// DST policy: nonexistent and ambiguous local times are never offered

test("skips nonexistent local times at a spring-forward gap", () => {
  // 2026-03-08: America/New_York jumps 02:00 → 03:00 local; `now` is local
  // midnight on that day.
  const result = computeAvailability({
    schedule: {
      timezone: "America/New_York",
      intervals: [{ day: 0, open: "00:00", close: "06:00" }],
    },
    durationMinutes: 30,
    horizonDays: 1,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-03-08T05:00:00Z"),
    startDay: null,
    busy: [],
  });
  assert.deepEqual(result.slots, [
    "2026-03-08T05:00:00Z", // 00:00 EST
    "2026-03-08T05:30:00Z",
    "2026-03-08T06:00:00Z",
    "2026-03-08T06:30:00Z", // 01:30 EST, the last one before the gap
    "2026-03-08T07:00:00Z", // 03:00 EDT; 02:00 and 02:30 do not exist
    "2026-03-08T07:30:00Z",
    "2026-03-08T08:00:00Z",
    "2026-03-08T08:30:00Z",
    "2026-03-08T09:00:00Z",
    "2026-03-08T09:30:00Z",
  ]);
});

test("skips ambiguous local times at a fall-back fold", () => {
  // 2026-11-01: America/New_York goes back 02:00 → 01:00; 01:00 and 01:30
  // happen twice, so neither is offered. `now` is local midnight (EDT).
  const result = computeAvailability({
    schedule: {
      timezone: "America/New_York",
      intervals: [{ day: 0, open: "00:00", close: "06:00" }],
    },
    durationMinutes: 30,
    horizonDays: 1,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-01T04:00:00Z"),
    startDay: null,
    busy: [],
  });
  assert.deepEqual(result.slots, [
    "2026-11-01T04:00:00Z", // 00:00 EDT
    "2026-11-01T04:30:00Z",
    // 01:00 and 01:30 are ambiguous and skipped in both passes.
    "2026-11-01T07:00:00Z", // 02:00 EST
    "2026-11-01T07:30:00Z",
    "2026-11-01T08:00:00Z",
    "2026-11-01T08:30:00Z",
    "2026-11-01T09:00:00Z",
    "2026-11-01T09:30:00Z",
    "2026-11-01T10:00:00Z",
    "2026-11-01T10:30:00Z",
  ]);
});

test("a slot whose zoned end passes schedule close is never offered", () => {
  // On the spring-forward day a 305-minute slot starting 00:00 EST ends at
  // 06:05 EDT in wall-clock terms — after the 06:00 close — even though
  // naive wall arithmetic (00:00 + 305 min = 05:05) would have offered it.
  const result = computeAvailability({
    schedule: {
      timezone: "America/New_York",
      intervals: [{ day: 0, open: "00:00", close: "06:00" }],
    },
    durationMinutes: 305,
    horizonDays: 1,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-03-08T05:00:00Z"),
    startDay: null,
    busy: [],
  });
  assert.deepEqual(result.slots, []);
});

test("overlapping schedule intervals don't duplicate a slot", () => {
  // An owner's broad interval plus a nested one covers the same wall-clock
  // minutes twice; the contract requires strictly ascending slot starts.
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [
        { day: 1, open: "09:00", close: "12:00" },
        { day: 1, open: "10:00", close: "11:00" },
      ],
    },
    durationMinutes: 60,
    horizonDays: 1,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T05:00:00Z"),
    startDay: "2026-11-16",
    busy: [],
  });
  assert.deepEqual(result.slots, [
    "2026-11-16T09:00:00Z",
    "2026-11-16T10:00:00Z",
    "2026-11-16T11:00:00Z",
  ]);
});

// ---------------------------------------------------------------------------
// Notice and window

test("applies the minimum notice from now", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [
        { day: 1, open: "09:00", close: "17:00" },
        { day: 2, open: "09:00", close: "17:00" },
      ],
    },
    durationMinutes: 60,
    horizonDays: 2,
    minNoticeMinutes: 24 * 60,
    now: Temporal.Instant.from("2026-11-16T09:30:00Z"),
    startDay: "2026-11-16",
    busy: [],
  });
  // Notice expires Tuesday 2026-11-17T09:30Z: every Monday slot is too soon
  // and Tuesday 09:00 is gone too; Tuesday 10:00 onward is offered.
  assert.deepEqual(result.slots, [
    "2026-11-17T10:00:00Z",
    "2026-11-17T11:00:00Z",
    "2026-11-17T12:00:00Z",
    "2026-11-17T13:00:00Z",
    "2026-11-17T14:00:00Z",
    "2026-11-17T15:00:00Z",
    "2026-11-17T16:00:00Z",
  ]);
});

test("clamps a requested start day before today to today", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [{ day: 1, open: "09:00", close: "17:00" }],
    },
    durationMinutes: 60,
    horizonDays: 1,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T12:00:00Z"),
    startDay: "2026-11-09",
    busy: [],
  });
  // The previous Monday (2026-11-09) is not offered; today is, from now on.
  assert.deepEqual(result.slots, [
    "2026-11-16T12:00:00Z",
    "2026-11-16T13:00:00Z",
    "2026-11-16T14:00:00Z",
    "2026-11-16T15:00:00Z",
    "2026-11-16T16:00:00Z",
  ]);
});

test("a start day beyond the horizon offers nothing", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [{ day: 1, open: "09:00", close: "17:00" }],
    },
    durationMinutes: 60,
    horizonDays: 30,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    startDay: "2026-12-16", // today + 30 days: outside the window
    busy: [],
  });
  assert.deepEqual(result.slots, []);
});

test("slots stop before today plus the horizon days", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [{ day: 3, open: "09:00", close: "10:00" }],
    },
    durationMinutes: 60,
    horizonDays: 3,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    startDay: null,
    busy: [],
  });
  // Window: Nov 16 (today) through Nov 18; Wednesday Nov 18 is the last day.
  assert.deepEqual(result.slots, ["2026-11-18T09:00:00Z"]);
});

test("a shorter horizon excludes the day after it", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [{ day: 3, open: "09:00", close: "10:00" }],
    },
    durationMinutes: 60,
    horizonDays: 2,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    startDay: null,
    busy: [],
  });
  // Window: Nov 16 through Nov 17; Wednesday Nov 18 is outside.
  assert.deepEqual(result.slots, []);
});

// ---------------------------------------------------------------------------
// Busy intervals (half-open overlap)

test("removes slots that overlap a busy interval", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [{ day: 1, open: "09:00", close: "12:00" }],
    },
    durationMinutes: 60,
    horizonDays: 1,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    startDay: "2026-11-16",
    busy: [busyAt("2026-11-16T10:30:00Z", "2026-11-16T11:15:00Z")],
  });
  // 09:00 fits; 10:00 and 11:00 are covered by the busy block.
  assert.deepEqual(result.slots, ["2026-11-16T09:00:00Z"]);
});

test("a busy interval ending at a slot start does not block it", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [{ day: 1, open: "09:00", close: "12:00" }],
    },
    durationMinutes: 60,
    horizonDays: 1,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    startDay: "2026-11-16",
    busy: [busyAt("2026-11-16T07:00:00Z", "2026-11-16T09:00:00Z")],
  });
  assert.deepEqual(result.slots, [
    "2026-11-16T09:00:00Z",
    "2026-11-16T10:00:00Z",
    "2026-11-16T11:00:00Z",
  ]);
});

test("a busy interval starting at a slot end does not block it", () => {
  const result = computeAvailability({
    schedule: {
      timezone: "UTC",
      intervals: [{ day: 1, open: "09:00", close: "12:00" }],
    },
    durationMinutes: 60,
    horizonDays: 1,
    minNoticeMinutes: 0,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    startDay: "2026-11-16",
    busy: [busyAt("2026-11-16T10:00:00Z", "2026-11-16T11:00:00Z")],
  });
  // 09:00 ends when the busy block starts; 11:00 starts when it ends.
  assert.deepEqual(result.slots, [
    "2026-11-16T09:00:00Z",
    "2026-11-16T11:00:00Z",
  ]);
});

// ---------------------------------------------------------------------------
// Single-slot validation

test("localDayOf renders the calendar day in the schedule's time zone", () => {
  assert.equal(
    localDayOf(Temporal.Instant.from("2026-11-16T23:30:00Z"), "Europe/Berlin"),
    "2026-11-17",
  );
  assert.equal(
    localDayOf(Temporal.Instant.from("2026-11-16T23:30:00Z"), "UTC"),
    "2026-11-16",
  );
});

test("isSlotOffered rejects a slot inside the minimum notice", () => {
  const offered = isSlotOffered(
    {
      settings: settingsWith(),
      durationMinutes: 60,
      now: Temporal.Instant.from("2026-11-16T10:00:00Z"),
      slotStart: MONDAY_9AM,
    },
    "2026-11-16",
  );
  assert.equal(offered, false); // inside the 24-hour notice
});

test("isSlotOffered rejects slots outside the schedule or window", () => {
  const base = {
    settings: settingsWith({ minNoticeMinutes: 0 }),
    durationMinutes: 60,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
  };
  // Monday 09:00 with no notice is fine.
  assert.equal(
    isSlotOffered({ ...base, slotStart: MONDAY_9AM }, "2026-11-16"),
    true,
  );
  // Not aligned to five minutes.
  assert.equal(
    isSlotOffered({ ...base, slotStart: "2026-11-16T09:01:00Z" }, "2026-11-16"),
    false,
  );
  // Outside schedule hours.
  assert.equal(
    isSlotOffered({ ...base, slotStart: "2026-11-16T18:00:00Z" }, "2026-11-16"),
    false,
  );
  // A Sunday, when the schedule is closed.
  assert.equal(
    isSlotOffered({ ...base, slotStart: "2026-11-22T09:00:00Z" }, "2026-11-22"),
    false,
  );
  // Beyond the horizon.
  assert.equal(
    isSlotOffered({ ...base, slotStart: "2027-01-04T09:00:00Z" }, "2027-01-04"),
    false,
  );
});

test("isSlotOffered accepts offset inputs that name an offered instant", () => {
  const offered = isSlotOffered(
    {
      settings: settingsWith({ minNoticeMinutes: 0 }),
      durationMinutes: 60,
      now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
      // 10:00+01:00 is 09:00 UTC, a real slot on the hour grid.
      slotStart: "2026-11-16T10:00:00+01:00",
    },
    "2026-11-16",
  );
  assert.equal(offered, true);
});

// ---------------------------------------------------------------------------
// Orchestration over injected stores

test("bookingAvailability returns slots, type, and the schedule time zone", async () => {
  const stores = storesWith({
    settings: settingsWith({
      schedule: {
        timezone: "Europe/Berlin",
        intervals: [{ day: 1, open: "09:00", close: "10:00" }],
      },
      minNoticeMinutes: 0,
      horizonDays: 1,
    }),
    durationMinutes: 30,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    busy: [busyAt("2026-11-16T08:00:00Z", "2026-11-16T08:30:00Z")],
  });
  const result = await bookingAvailability(stores, "type-1", null);
  assert.equal(result?.typeId, "type-1");
  assert.equal(result?.timezone, "Europe/Berlin");
  assert.deepEqual(result?.slots, ["2026-11-16T08:30:00Z"]);
});

test("bookingAvailability asks Google for busy intervals over the whole window", async () => {
  let askedFrom = "";
  let askedTo = "";
  const stores = storesWith({
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    busy: [],
  });
  stores.busy = async (from, to) => {
    askedFrom = from.toString();
    askedTo = to.toString();
    return [];
  };
  await bookingAvailability(stores, "type-1", null);
  assert.equal(askedFrom, "2026-11-16T00:00:00Z");
  assert.equal(askedTo, "2026-12-16T00:00:00Z");
});

test("bookingAvailability returns no slots when the calendar errors (never free)", async () => {
  const stores = storesWith({
    busy: new Error("Google Calendar request failed (HTTP 500)."),
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
  });
  const result = await bookingAvailability(stores, "type-1", null);
  assert.deepEqual(result?.slots, []);
});

test("bookingAvailability returns no slots when the schedule is unconfigured", async () => {
  const stores = storesWith({
    settings: {
      schedule: null,
      horizonDays: 30,
      minNoticeMinutes: 24 * 60,
    },
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
  });
  const result = await bookingAvailability(stores, "type-1", null);
  assert.deepEqual(result?.slots, []);
  assert.equal(result?.timezone, "UTC");
});

test("bookingAvailability returns null for a missing type", async () => {
  const stores = storesWith();
  stores.type = async () => null;
  assert.equal(await bookingAvailability(stores, "nope", null), null);
});

test("bookingAvailability passes the requested start day through", async () => {
  const stores = storesWith({
    settings: settingsWith({
      schedule: {
        timezone: "UTC",
        intervals: [{ day: 1, open: "09:00", close: "10:00" }],
      },
      minNoticeMinutes: 0,
    }),
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
  });
  const result = await bookingAvailability(stores, "type-1", "2026-11-23");
  // Every Monday from the requested day through the horizon.
  assert.deepEqual(result?.slots, [
    "2026-11-23T09:00:00Z",
    "2026-11-30T09:00:00Z",
    "2026-12-07T09:00:00Z",
    "2026-12-14T09:00:00Z",
  ]);
});

// ---------------------------------------------------------------------------
// Existing app bookings block slots too, alongside Google free/busy

test("bookingAvailability merges pending/confirmed app bookings into the busy set", async () => {
  const stores = storesWith({
    settings: settingsWith({ minNoticeMinutes: 0, horizonDays: 1 }),
    durationMinutes: 30,
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    busy: [],
  });
  stores.localBusy = async () => [
    { start: "2026-11-16T09:30:00Z", end: "2026-11-16T10:30:00Z" },
  ];
  const result = await bookingAvailability(stores, "type-1", null);
  // Monday 09:00–17:00, 30-minute slots; 09:30 and 10:00 are held by the app.
  assert.deepEqual(result?.slots, [
    "2026-11-16T09:00:00Z",
    "2026-11-16T10:30:00Z",
    "2026-11-16T11:00:00Z",
    "2026-11-16T11:30:00Z",
    "2026-11-16T12:00:00Z",
    "2026-11-16T12:30:00Z",
    "2026-11-16T13:00:00Z",
    "2026-11-16T13:30:00Z",
    "2026-11-16T14:00:00Z",
    "2026-11-16T14:30:00Z",
    "2026-11-16T15:00:00Z",
    "2026-11-16T15:30:00Z",
    "2026-11-16T16:00:00Z",
    "2026-11-16T16:30:00Z",
  ]);
});

test("a blocked-off interval removes overlapping slots but preserves adjacent ones", async () => {
  const stores = storesWith({
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    settings: settingsWith({
      horizonDays: 1,
      minNoticeMinutes: 0,
      schedule: {
        timezone: "UTC",
        intervals: [{ day: 1, open: "09:00", close: "12:00" }],
      },
    }),
  });
  stores.localBusy = async () => [
    busyAt("2026-11-16T10:00:00Z", "2026-11-16T11:00:00Z"),
  ];
  const result = await bookingAvailability(stores, "type-1", null);
  assert.deepEqual(result?.slots, [
    "2026-11-16T09:00:00Z",
    "2026-11-16T11:00:00Z",
  ]);
});

test("a Google busy error still fails closed even when app bookings would fit", async () => {
  const stores = storesWith({
    settings: settingsWith({ minNoticeMinutes: 0, horizonDays: 1 }),
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    busy: new Error("Google Calendar request failed (HTTP 500)."),
  });
  stores.localBusy = async () => [];
  const result = await bookingAvailability(stores, "type-1", null);
  assert.deepEqual(result?.slots, []);
});

test("an app-booking read error propagates instead of masquerading as availability", async () => {
  const stores = storesWith({
    settings: settingsWith({ minNoticeMinutes: 0, horizonDays: 1 }),
    now: Temporal.Instant.from("2026-11-16T00:00:00Z"),
    busy: [],
  });
  stores.localBusy = async () => {
    throw new Error("database unreachable");
  };
  await assert.rejects(
    bookingAvailability(stores, "type-1", null),
    /database unreachable/,
  );
});

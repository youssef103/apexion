import assert from "node:assert/strict";
import test from "node:test";
import {
  APPOINTMENT_DURATION_MINUTES_MAX,
  APPOINTMENT_TITLE_MAX_LENGTH,
  appointmentSchema,
  appointmentTypeSchema,
  bookingAvailabilityInputSchema,
  bookingAvailabilitySchema,
  calendarBlockSchema,
  bookingSettingsSchema,
  createBookingSchema,
  selfServiceCancelSchema,
  selfServiceLookupSchema,
  selfServiceRescheduleSchema,
  selfServiceTokenClaimsSchema,
  slotStartSchema,
  weeklyScheduleSchema,
} from "./appointments.ts";

const VALID_INTERVAL = { day: 1, open: "09:00", close: "17:00" };

const VALID_TYPE = {
  id: "5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f",
  title: "Intro call",
  durationMinutes: 30,
  meetingType: "remote",
  location: null,
  calendarId: null,
  status: "active",
  archivedAt: null,
  createdAt: "2026-11-14T00:00:00.000Z",
};

const VALID_APPOINTMENT = {
  id: "1a2b3c4d-5e6f-4a9b-8c7d-2b3c4d5e6f7a",
  conversationId: "8c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f",
  typeId: VALID_TYPE.id,
  typeTitle: "Intro call",
  typeDurationMinutes: 30,
  notes: null,
  meetingType: "remote",
  location: null,
  visitorName: "Robin Example",
  visitorEmail: "robin@example.com",
  start: "2026-11-20T09:00:00.000Z",
  end: "2026-11-20T09:30:00.000Z",
  status: "confirmed",
  googleEventId: "abc123",
  googleMeetLink: "https://meet.google.com/abc-defg-hij",
  createdAt: "2026-11-14T00:00:00.000Z",
};

test("accepts an appointment type and rejects out-of-range durations", () => {
  assert.deepEqual(appointmentTypeSchema.parse(VALID_TYPE), VALID_TYPE);
  for (const durationMinutes of [
    0,
    -30,
    4,
    7,
    APPOINTMENT_DURATION_MINUTES_MAX + 5,
  ]) {
    assert.equal(
      appointmentTypeSchema.safeParse({ ...VALID_TYPE, durationMinutes })
        .success,
      false,
      String(durationMinutes),
    );
  }
});

test("rejects empty or oversized appointment type titles", () => {
  for (const title of [
    "",
    "   ",
    "a".repeat(APPOINTMENT_TITLE_MAX_LENGTH + 1),
  ]) {
    assert.equal(
      appointmentTypeSchema.safeParse({ ...VALID_TYPE, title }).success,
      false,
      title,
    );
  }
});

test("accepts archived types and rejects unknown statuses", () => {
  assert.equal(
    appointmentTypeSchema.safeParse({
      ...VALID_TYPE,
      status: "archived",
      archivedAt: "2026-11-14T10:00:00.000Z",
    }).success,
    true,
  );
  assert.equal(
    appointmentTypeSchema.safeParse({ ...VALID_TYPE, status: "deleted" })
      .success,
    false,
  );
});

test("accepts a valid weekly schedule with several intervals", () => {
  const schedule = {
    timezone: "Europe/Berlin",
    intervals: [
      VALID_INTERVAL,
      { day: 3, open: "10:00", close: "12:00" },
      { day: 3, open: "14:00", close: "18:00" },
    ],
  };
  assert.deepEqual(weeklyScheduleSchema.parse(schedule), schedule);
});

test("rejects schedule intervals that span midnight or repeat", () => {
  for (const interval of [
    { day: 2, open: "08:00", close: "08:00" },
    { day: 2, open: "14:00", close: "02:00" },
    { day: 9, open: "09:00", close: "17:00" },
    { day: 2, open: "9:00", close: "17:00" },
    { day: 2, open: "24:00", close: "24:30" },
  ]) {
    assert.equal(
      weeklyScheduleSchema.safeParse({
        timezone: "UTC",
        intervals: [interval],
      }).success,
      false,
      JSON.stringify(interval),
    );
  }
  assert.equal(
    weeklyScheduleSchema.safeParse({
      timezone: "UTC",
      intervals: [VALID_INTERVAL, { ...VALID_INTERVAL }],
    }).success,
    false,
    "the same interval twice",
  );
  assert.equal(
    weeklyScheduleSchema.safeParse({
      timezone: "UTC",
      intervals: [VALID_INTERVAL, { day: 2, open: "08:00", close: "08:00" }],
    }).success,
    false,
    "zero-length interval inside a longer list",
  );
});

test("accepts booking settings inside their bounds and rejects outside them", () => {
  const settings = {
    schedule: { timezone: "UTC", intervals: [VALID_INTERVAL] },
    horizonDays: 30,
    minNoticeMinutes: 1440,
  };
  assert.deepEqual(bookingSettingsSchema.parse(settings), settings);
  for (const horizonDays of [0, 91, 12.5]) {
    assert.equal(
      bookingSettingsSchema.safeParse({ ...settings, horizonDays }).success,
      false,
      String(horizonDays),
    );
  }
  for (const minNoticeMinutes of [-1, 7 * 24 * 60 + 1, 60.5]) {
    assert.equal(
      bookingSettingsSchema.safeParse({ ...settings, minNoticeMinutes })
        .success,
      false,
      String(minNoticeMinutes),
    );
  }
});

test("accepts a calendar block with a positive time range", () => {
  const block = {
    title: "Team off-site",
    start: "2026-11-20T09:00:00.000Z",
    end: "2026-11-20T10:00:00.000Z",
  };
  assert.deepEqual(calendarBlockSchema.parse(block), block);
  assert.equal(
    calendarBlockSchema.safeParse({
      ...block,
      start: "2026-11-20T09:00:00Z",
      end: "2026-11-20T09:00:00.500Z",
    }).success,
    true,
  );
  assert.equal(
    calendarBlockSchema.safeParse({
      ...block,
      start: "2026-11-20T09:00:00.5000Z",
      end: "2026-11-20T09:00:00.500Z",
    }).success,
    false,
  );
  assert.equal(
    calendarBlockSchema.safeParse({ ...block, end: block.start }).success,
    false,
  );
});

test("accepts a visitor booking input and rejects bad details", () => {
  const booking = {
    typeId: VALID_TYPE.id,
    start: "2026-11-20T09:00:00.000Z",
    name: "Robin Example",
    email: "robin@example.com",
  };
  assert.deepEqual(createBookingSchema.parse(booking), booking);
  for (const input of [
    { ...booking, name: "" },
    { ...booking, name: "   " },
    { ...booking, name: "a".repeat(121) },
    { ...booking, email: "not-an-email" },
    { ...booking, start: "tomorrow" },
    { ...booking, start: "2026-11-20T09:30:30.000Z" },
    { ...booking, typeId: "nope" },
  ]) {
    assert.equal(
      createBookingSchema.safeParse(input).success,
      false,
      JSON.stringify(input),
    );
  }
});

test("keeps minute-aligned starts with a UTC offset", () => {
  assert.equal(
    createBookingSchema.safeParse({
      typeId: VALID_TYPE.id,
      start: "2026-11-20T09:00:00.000+05:30",
      name: "Robin Example",
      email: "robin@example.com",
    }).success,
    true,
  );
});

test("accepts an appointment projection and rejects unknown statuses", () => {
  assert.deepEqual(
    appointmentSchema.parse(VALID_APPOINTMENT),
    VALID_APPOINTMENT,
  );
  assert.equal(
    appointmentSchema.safeParse({
      ...VALID_APPOINTMENT,
      conversationId: null,
      typeId: null,
      googleEventId: null,
      googleMeetLink: null,
      status: "pending",
    }).success,
    true,
  );
  assert.equal(
    appointmentSchema.safeParse({ ...VALID_APPOINTMENT, status: "booked" })
      .success,
    false,
  );
  // A projection stores what the booking recorded; it stays readable even
  // when the email the visitor gave was malformed back then.
  assert.equal(
    appointmentSchema.safeParse({
      ...VALID_APPOINTMENT,
      visitorEmail: "not-an-email",
    }).success,
    true,
  );
});

test("validates the availability request's date shape", () => {
  assert.deepEqual(
    bookingAvailabilityInputSchema.parse({ typeId: VALID_TYPE.id }),
    { typeId: VALID_TYPE.id },
  );
  assert.equal(
    bookingAvailabilityInputSchema.safeParse({
      typeId: VALID_TYPE.id,
      startDate: "2026-11-20",
    }).success,
    true,
  );
  for (const startDate of ["2026-1-1", "20-11-2026", "not-a-date", ""]) {
    assert.equal(
      bookingAvailabilityInputSchema.safeParse({
        typeId: VALID_TYPE.id,
        startDate,
      }).success,
      false,
      startDate,
    );
  }
});

test("validates availability output slots as ISO instants", () => {
  const availability = {
    typeId: VALID_TYPE.id,
    timezone: "Europe/Berlin",
    slots: ["2026-11-20T09:00:00.000Z", "2026-11-20T09:30:00.000Z"],
  };
  assert.deepEqual(bookingAvailabilitySchema.parse(availability), availability);
  assert.equal(
    bookingAvailabilitySchema.safeParse({
      ...availability,
      slots: ["2026-11-20T09:00:00.000Z", "nope"],
    }).success,
    false,
  );
  assert.equal(
    bookingAvailabilitySchema.safeParse({
      ...availability,
      slots: ["2026-11-20T09:30:00.000Z", "2026-11-20T09:00:00.000Z"],
    }).success,
    false,
    "slots must be ascending",
  );
});

test("accepts real IANA time zones and rejects made-up ones", () => {
  for (const timezone of ["UTC", "Europe/Berlin", "America/Sao_Paulo"]) {
    assert.equal(
      weeklyScheduleSchema.safeParse({ timezone, intervals: [] }).success,
      true,
      timezone,
    );
  }
  for (const timezone of ["", "Mars/Phobos", "Not/AZone", "GMT+3"]) {
    assert.equal(
      weeklyScheduleSchema.safeParse({ timezone, intervals: [] }).success,
      false,
      timezone,
    );
  }
});

test("rejects impossible calendar dates in availability requests", () => {
  for (const startDate of ["2026-02-31", "2026-04-31", "2026-02-29"]) {
    assert.equal(
      bookingAvailabilityInputSchema.safeParse({
        typeId: VALID_TYPE.id,
        startDate,
      }).success,
      false,
      startDate,
    );
  }
  for (const startDate of ["2026-11-20", "2028-02-29"]) {
    assert.equal(
      bookingAvailabilityInputSchema.safeParse({
        typeId: VALID_TYPE.id,
        startDate,
      }).success,
      true,
      startDate,
    );
  }
});

test("rejects whole-minute starts that miss the five-minute increments", () => {
  for (const start of [
    "2026-11-20T09:01:00.000Z",
    "2026-11-20T09:04:00.000Z",
    "2026-11-20T09:01:00.000+05:30",
  ]) {
    assert.equal(
      createBookingSchema.safeParse({
        typeId: VALID_TYPE.id,
        start,
        name: "Robin Example",
        email: "robin@example.com",
      }).success,
      false,
      start,
    );
  }
  assert.equal(
    createBookingSchema.safeParse({
      typeId: VALID_TYPE.id,
      start: "2026-11-20T09:05:00.000+05:30",
      name: "Robin Example",
      email: "robin@example.com",
    }).success,
    true,
  );
});

test("validates self-service token claims with a scoped workspace id", () => {
  const claims = {
    sub: "1a2b3c4d-5e6f-4a9b-8c7d-2b3c4d5e6f7a",
    wid: "5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f",
    iat: 1_763_200_000,
  };
  assert.deepEqual(selfServiceTokenClaimsSchema.parse(claims), claims);
  for (const bad of [
    { ...claims, sub: "nope" },
    { ...claims, wid: "nope" },
    { sub: claims.sub, iat: claims.iat },
    { sub: claims.sub, wid: claims.wid },
    { ...claims, iat: "yesterday" },
  ]) {
    assert.equal(
      selfServiceTokenClaimsSchema.safeParse(bad).success,
      false,
      JSON.stringify(bad),
    );
  }
});

/**
 * A representative self-service token of the agreed envelope (HS256 JWT,
 * `aud: "booking-self-service"`, claims `{ sub, wid, iat }`), 264 characters.
 * Signature validity is Task 3; here the token must simply fit the input.
 */
const JWT_SHAPED_TOKEN =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxYTJiM2M0ZC01ZTZmLTRhOWItOGM3ZC0yYjNjNGQ1ZTZmN2EiLCJ3aWQiOiI1ZjBiM2MxZS05YTRkLTRlMmYtOGI2Yy0xYTJiM2M0ZDVlNmYiLCJhdWQiOiJib29raW5nLXNlbGYtc2VydmljZSIsImlhdCI6MTc2MzIwMDAwMH0.hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh";

test("accepts a JWT-shaped token on every self-service input", () => {
  assert.ok(JWT_SHAPED_TOKEN.length > 128, "a real signed token is longer");
  assert.deepEqual(selfServiceLookupSchema.parse({ token: JWT_SHAPED_TOKEN }), {
    token: JWT_SHAPED_TOKEN,
  });
  assert.equal(
    selfServiceRescheduleSchema.safeParse({
      token: JWT_SHAPED_TOKEN,
      start: "2026-11-25T10:00:00.000Z",
    }).success,
    true,
  );
  assert.equal(
    selfServiceCancelSchema.safeParse({ token: JWT_SHAPED_TOKEN }).success,
    true,
  );
});

test("validates self-service inputs around a non-empty token", () => {
  const token = "a".repeat(64);
  assert.deepEqual(selfServiceLookupSchema.parse({ token }), { token });
  assert.equal(
    selfServiceRescheduleSchema.safeParse({
      token,
      start: "2026-11-25T10:00:00.000Z",
    }).success,
    true,
  );
  for (const token of ["", "   ", "a".repeat(4097)]) {
    for (const schema of [
      selfServiceLookupSchema,
      selfServiceRescheduleSchema,
    ]) {
      assert.equal(schema.safeParse({ token }).success, false, token);
    }
  }
  for (const start of ["not-a-date", "2026-11-25T10:00:30.000Z"]) {
    assert.equal(
      selfServiceRescheduleSchema.safeParse({ token, start }).success,
      false,
      start,
    );
  }
});

test("names the five-minute rule in the misaligned-start error", () => {
  const result = slotStartSchema.safeParse("2026-11-20T09:01:00.000Z");
  assert.equal(result.success, false);
  assert.ok(
    result.error!.issues.some(
      (issue) =>
        issue.message === "Appointment times start every five minutes.",
    ),
    JSON.stringify(result.error?.issues),
  );
});

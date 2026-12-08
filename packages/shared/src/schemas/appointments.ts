import * as z from "zod";
import { emailSchema } from "./auth.ts";

// ---------------------------------------------------------------------------
// Appointment types

export const APPOINTMENT_TITLE_MAX_LENGTH = 120;
export const APPOINTMENT_DURATION_MINUTES_MIN = 5;
export const APPOINTMENT_DURATION_MINUTES_MAX = 480;
/** Durations and slot starts align to five minutes. */
export const APPOINTMENT_MINUTES_MULTIPLE = 5;

export const appointmentTypeStatusSchema = z.enum(["active", "archived"]);
export type AppointmentTypeStatus = z.infer<typeof appointmentTypeStatusSchema>;

export const MEETING_TYPES = ["remote", "in-place"] as const;
export const meetingTypeSchema = z.enum(MEETING_TYPES);
export type MeetingType = z.infer<typeof meetingTypeSchema>;

export const appointmentTypeSchema = z.object({
  id: z.string().uuid(),
  title: z
    .string()
    .trim()
    .min(1, { error: "Give the appointment type a title." })
    .max(APPOINTMENT_TITLE_MAX_LENGTH, {
      error: `Keep the title under ${APPOINTMENT_TITLE_MAX_LENGTH} characters.`,
    }),
  durationMinutes: z
    .number()
    .int()
    .min(APPOINTMENT_DURATION_MINUTES_MIN, {
      error: "An appointment lasts at least 5 minutes.",
    })
    .max(APPOINTMENT_DURATION_MINUTES_MAX, {
      error: "An appointment lasts at most 8 hours.",
    })
    .refine((minutes) => minutes % APPOINTMENT_MINUTES_MULTIPLE === 0, {
      error: "Round the duration to a multiple of 5 minutes.",
    }),
  meetingType: meetingTypeSchema,
  location: z.string().nullable(),
  /** The workspace calendar bookings go to; null uses the default calendar. */
  calendarId: z.uuid().nullable(),
  status: appointmentTypeStatusSchema,
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type AppointmentType = z.infer<typeof appointmentTypeSchema>;

/** Creating or editing an appointment type: title, duration, and how the meeting happens. */
export const saveAppointmentTypeSchema = appointmentTypeSchema
  .pick({
    title: true,
    durationMinutes: true,
    meetingType: true,
    location: true,
  })
  .extend({ calendarId: z.uuid().nullable().optional() });
export type SaveAppointmentTypeInput = z.infer<
  typeof saveAppointmentTypeSchema
>;

// ---------------------------------------------------------------------------
// Shared weekly schedule and booking settings

export const scheduleIntervalSchema = z.object({
  /** 0 (Sunday) to 6 (Saturday). */
  day: z.number().int().min(0).max(6),
  open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});

/** Whether the string names an IANA time zone, aliases included. */
function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const timeZoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine(isTimeZone, { error: "Pick a real IANA time zone." });

/** The one weekly schedule every appointment type books from. */
export const weeklyScheduleSchema = z.object({
  /** IANA time zone the schedule is evaluated in, e.g. `Europe/Berlin`. */
  timezone: timeZoneSchema,
  intervals: z
    .array(scheduleIntervalSchema)
    .refine(
      (intervals) =>
        intervals.every(({ open, close }) => open < close) &&
        intervals.every(
          (interval, index, all) =>
            all.findIndex(
              (other) =>
                other.day === interval.day &&
                other.open === interval.open &&
                other.close === interval.close,
            ) === index,
        ),
      {
        error:
          "Schedule hours must not span midnight or repeat the same interval.",
      },
    ),
});
export type WeeklySchedule = z.infer<typeof weeklyScheduleSchema>;

/** How far ahead the widget offers appointments. */
export const BOOKING_HORIZON_DAYS_DEFAULT = 30;
export const BOOKING_HORIZON_DAYS_MIN = 1;
export const BOOKING_HORIZON_DAYS_MAX = 90;

/** How soon before a slot a visitor may still book it. */
export const BOOKING_MIN_NOTICE_MINUTES_DEFAULT = 24 * 60;
export const BOOKING_MIN_NOTICE_MINUTES_MIN = 0;
export const BOOKING_MIN_NOTICE_MINUTES_MAX = 7 * 24 * 60;

export const bookingSettingsSchema = z.object({
  schedule: weeklyScheduleSchema,
  horizonDays: z
    .number()
    .int()
    .min(BOOKING_HORIZON_DAYS_MIN, {
      error: "The booking window needs at least one day.",
    })
    .max(BOOKING_HORIZON_DAYS_MAX, {
      error: "The booking window can be at most 90 days.",
    }),
  minNoticeMinutes: z
    .number()
    .int()
    .min(BOOKING_MIN_NOTICE_MINUTES_MIN, {
      error: "The minimum notice can't be negative.",
    })
    .max(BOOKING_MIN_NOTICE_MINUTES_MAX, {
      error: "The minimum notice can be at most 7 days.",
    }),
});
export type BookingSettings = z.infer<typeof bookingSettingsSchema>;

export const CALENDAR_BLOCK_TITLE_MAX_LENGTH = 120;

export const calendarBlockSchema = z
  .object({
    title: z.string().trim().min(1).max(CALENDAR_BLOCK_TITLE_MAX_LENGTH),
    start: z.iso.datetime(),
    end: z.iso.datetime(),
  })
  .refine(
    ({ start, end }) => {
      const startMs = Date.parse(start);
      const endMs = Date.parse(end);
      if (startMs !== endMs) return startMs < endMs;
      const fraction = (value: string) =>
        (value.match(/\.(\d+)Z$/)?.[1] ?? "").replace(/0+$/, "");
      return fraction(start) < fraction(end);
    },
    {
      path: ["end"],
      error: "The blocked time must end after it starts.",
    },
  );
export type CalendarBlock = z.infer<typeof calendarBlockSchema>;

export const calendarBlockRecordSchema = calendarBlockSchema.extend({
  id: z.string().uuid(),
  createdAt: z.iso.datetime(),
});
export type CalendarBlockRecord = z.infer<typeof calendarBlockRecordSchema>;

// ---------------------------------------------------------------------------
// Appointments

export const APPOINTMENT_STATUSES = [
  "pending",
  "confirmed",
  "cancelled",
] as const;
export const appointmentStatusSchema = z.enum(APPOINTMENT_STATUSES);
export type AppointmentStatus = z.infer<typeof appointmentStatusSchema>;

export const VISITOR_NAME_MAX_LENGTH = 120;
export const VISITOR_NOTES_MAX_LENGTH = 1000;

export const appointmentSchema = z.object({
  id: z.string().uuid(),
  /** The conversation the booking was made from, when there was one. */
  conversationId: z.string().uuid().nullable(),
  /** `null` when the appointment type was removed after the booking. */
  typeId: z.string().uuid().nullable(),
  /** Snapshots of the type at booking time; they survive type edits. */
  typeTitle: z.string(),
  typeDurationMinutes: z.number().int(),
  visitorName: z.string(),
  visitorEmail: z.string(),
  notes: z.string().nullable(),
  meetingType: meetingTypeSchema,
  location: z.string().nullable(),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  status: appointmentStatusSchema,
  googleEventId: z.string().nullable(),
  googleMeetLink: z.string().nullable(),
  createdAt: z.string(),
});
export type Appointment = z.infer<typeof appointmentSchema>;

export const ownerAppointmentSchema = appointmentSchema.extend({
  internalNotes: z.string().nullable(),
  contactId: z.uuid().nullable(),
  opportunityId: z.uuid().nullable(),
  /** The provider calendar holding the event; null is the legacy primary calendar. */
  calendarExternalId: z.string().nullable(),
});
export type OwnerAppointment = z.infer<typeof ownerAppointmentSchema>;

// ---------------------------------------------------------------------------
// Visitor booking inputs

export const bookingNameSchema = z
  .string()
  .trim()
  .min(1, { error: "Add the name to book under." })
  .max(VISITOR_NAME_MAX_LENGTH, {
    error: `Keep the name under ${VISITOR_NAME_MAX_LENGTH} characters.`,
  });

/** An ISO instant aligned to a five-minute mark; UTC offsets are accepted. */
export const slotStartSchema = z.iso
  .datetime({ offset: true, error: "Pick a valid appointment time." })
  .refine(
    (value) => {
      const date = new Date(value);
      return (
        date.getTime() % (APPOINTMENT_MINUTES_MULTIPLE * 60_000) === 0 &&
        date.getUTCSeconds() === 0 &&
        date.getUTCMilliseconds() === 0
      );
    },
    { error: "Appointment times start every five minutes." },
  );
export type SlotStart = z.infer<typeof slotStartSchema>;

/** What the widget sends when a visitor books: type, slot, name, email. */
export const createBookingSchema = z.object({
  typeId: z.string().uuid(),
  start: slotStartSchema,
  name: bookingNameSchema,
  email: emailSchema,
  notes: z
    .string()
    .trim()
    .max(VISITOR_NOTES_MAX_LENGTH, {
      error: `Keep the note under ${VISITOR_NOTES_MAX_LENGTH} characters.`,
    })
    .optional(),
});
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const ownerCreateAppointmentSchema = createBookingSchema.extend({
  internalNotes: z.string().trim().max(VISITOR_NOTES_MAX_LENGTH).optional(),
  contactId: z.string().uuid().nullable().optional(),
  opportunityId: z.string().uuid().nullable().optional(),
});
export type OwnerCreateAppointmentInput = z.infer<
  typeof ownerCreateAppointmentSchema
>;

// ---------------------------------------------------------------------------
// Availability

/** A calendar day, `YYYY-MM-DD`, that really exists in the proleptic Gregorian calendar. */
export const scheduleDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (value) => {
      const date = new Date(`${value}T00:00:00Z`);
      return (
        !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
      );
    },
    { error: "Use a real calendar day." },
  );

export const bookingAvailabilityInputSchema = z.object({
  typeId: z.string().uuid(),
  /** First day to offer slots for; the handler's current day when omitted. */
  startDate: scheduleDateSchema.optional(),
});
export type BookingAvailabilityInput = z.infer<
  typeof bookingAvailabilityInputSchema
>;

export const bookingAvailabilitySchema = z.object({
  typeId: z.string().uuid(),
  /** The time zone the slots are computed in: the schedule's time zone. */
  timezone: z.string().min(1).max(64),
  /** Bookable slot starts as ISO instants, ascending. */
  slots: z
    .array(z.iso.datetime())
    .refine(
      (slots) =>
        slots.every((slot, index) => index === 0 || slot > slots[index - 1]!),
      { error: "Slots must be ascending." },
    ),
});
export type BookingAvailability = z.infer<typeof bookingAvailabilitySchema>;

// ---------------------------------------------------------------------------
// Self-service (reschedule and cancel links)

/** Audience of a self-service token, to keep it apart from widget tokens. */
export const SELF_SERVICE_TOKEN_AUDIENCE = "booking-self-service";

/**
 * The claims inside a self-service token. The token is an HS256 JWT signed
 * with the same server-side secret as the widget's visitor tokens but with
 * this audience, so the two families can never be mistaken for each other.
 * The claims carry the scoped workspace identity the token proves; they are
 * verified server-side before any lookup.
 */
export const selfServiceTokenClaimsSchema = z.object({
  /** The appointment the token opens. */
  sub: z.string().uuid(),
  /** The workspace the appointment belongs to; never taken from client input. */
  wid: z.string().uuid(),
  iat: z.number(),
});
export type SelfServiceTokenClaims = {
  appointmentId: string;
  workspaceId: string;
  issuedAt: number;
};

/**
 * The opaque self-service token, delivered through the Calendar invitation
 * and stored only as its SHA-256. Envelope: an HS256 JWT signed with the
 * server-side visitor-token secret, `aud: "booking-self-service"`, claims
 * `{ sub: appointmentId, wid: workspaceId, iat }` (`selfServiceTokenClaimsSchema`).
 * The bound matches the widget token's input ceiling: a signed JWT with
 * appointment id, workspace id, `iat` and `aud` is a few hundred characters.
 * Handlers verify the signature and audience first, then look the appointment
 * up by both the claims' `wid` and the hash of the raw token.
 */
export const selfServiceTokenSchema = z
  .string()
  .trim()
  .min(1, { error: "This link is missing its code." })
  .max(4096);

export const selfServiceLookupSchema = z.object({
  token: selfServiceTokenSchema,
});
export type SelfServiceLookupInput = z.infer<typeof selfServiceLookupSchema>;

export const selfServiceRescheduleSchema = z.object({
  token: selfServiceTokenSchema,
  start: slotStartSchema,
});
export type SelfServiceRescheduleInput = z.infer<
  typeof selfServiceRescheduleSchema
>;

export const selfServiceCancelSchema = z.object({
  token: selfServiceTokenSchema,
});
export type SelfServiceCancelInput = z.infer<typeof selfServiceCancelSchema>;

/** The visitor-facing result of a booking or self-service action. */
export const bookingResultSchema = z.object({
  appointment: appointmentSchema,
  /** Only set when a new token was issued, at booking time. */
  token: z.string().optional(),
});
export type BookingResult = z.infer<typeof bookingResultSchema>;

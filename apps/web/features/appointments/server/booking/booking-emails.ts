import "server-only";
import {
  getAppointment,
  getOrCreateAppointmentConfig,
  getWorkspace,
  getWorkspaceFeatures,
  listAppointmentsDueForReminder,
  listWorkspaceCalendars,
  type AppointmentRecord,
} from "@systemcraft/db";
import {
  isLocationFeatureEnabled,
  parseCalendarBookingSettings,
  weeklyScheduleSchema,
} from "@systemcraft/shared";
import { after } from "next/server";
import { Temporal } from "temporal-polyfill";
import { sendFromMailbox } from "@/features/mailboxes/send";
import { bookingSelfServiceUrl } from "../../booking-self-service-url";
import {
  bookingEmailSubject,
  bookingEmailText,
  bookingIcs,
  type BookingEmailKind,
} from "./booking-email-content";
import { createSelfServiceToken } from "./self-service-token";

const SEQUENCE: Record<BookingEmailKind, number> = {
  confirmation: 0,
  reminder: 0,
  reschedule: 1,
  cancellation: 2,
};

async function calendarFor(record: AppointmentRecord) {
  const calendars = await listWorkspaceCalendars(record.workspaceId);
  return (
    calendars.find((calendar) =>
      record.calendarExternalId
        ? calendar.externalId === record.calendarExternalId
        : calendar.isDefault,
    ) ?? null
  );
}

async function scheduleTimeZone(
  record: AppointmentRecord,
  calendar: Awaited<ReturnType<typeof calendarFor>>,
): Promise<string> {
  const own = parseCalendarBookingSettings(calendar?.bookingSettings);
  if (own) return own.schedule.timezone;
  const config = await getOrCreateAppointmentConfig(record.workspaceId);
  const shared = weeklyScheduleSchema.safeParse(config.schedule);
  return shared.success ? shared.data.timezone : (calendar?.timezone ?? "UTC");
}

/** Must match the key `listAppointmentsDueForReminder` looks for. */
export function bookingEmailKey(
  appointmentId: string,
  kind: BookingEmailKind,
  startAt: string,
): string {
  // A reschedule or reminder is per time slot, so a second move sends again.
  return kind === "cancellation"
    ? `booking:${appointmentId}:cancellation`
    : `booking:${appointmentId}:${kind}:${Math.floor(Date.parse(startAt) / 1000)}`;
}

/**
 * Emails the visitor about their booking from the calendar's mailbox (or the
 * workspace default). Does nothing when the workspace has no connected
 * mailbox, and never sends the same email twice.
 */
export async function sendBookingEmail(
  workspaceId: string,
  appointmentId: string,
  kind: BookingEmailKind,
): Promise<void> {
  const record = await getAppointment(workspaceId, appointmentId);
  if (!record || !record.visitorEmail) return;
  if (
    !isLocationFeatureEnabled(
      await getWorkspaceFeatures(workspaceId),
      "bookingEmails",
    )
  )
    return;
  const wantedStatus = kind === "cancellation" ? "cancelled" : "confirmed";
  if (record.status !== wantedStatus) return;
  const [calendar, workspace] = await Promise.all([
    calendarFor(record),
    getWorkspace(workspaceId),
  ]);
  let manageUrl: string | null = null;
  if (kind !== "cancellation") {
    const token = await createSelfServiceToken({
      appointmentId: record.id,
      workspaceId,
      issuedAt: Temporal.Instant.from(record.createdAt),
    });
    manageUrl = bookingSelfServiceUrl(
      process.env["NEXT_PUBLIC_APP_URL"],
      token,
    );
  }
  const facts = {
    appointmentId: record.id,
    businessName: workspace?.name ?? "Our team",
    visitorName: record.visitorName,
    typeTitle: record.typeTitle,
    startAt: record.startAt,
    endAt: record.endAt,
    timeZone: await scheduleTimeZone(record, calendar),
    meetLink: record.googleMeetLink,
    location: record.location,
    manageUrl,
  };
  const outcome = await sendFromMailbox({
    workspaceId,
    mailboxId: calendar?.mailboxId ?? null,
    purpose: "booking",
    idempotencyKey: bookingEmailKey(record.id, kind, record.startAt),
    email: {
      to: [record.visitorEmail],
      subject: bookingEmailSubject(kind, facts),
      text: bookingEmailText(kind, facts),
      attachments:
        kind === "cancellation"
          ? []
          : [
              {
                filename: "booking.ics",
                content: Buffer.from(bookingIcs(facts, SEQUENCE[kind]), "utf8"),
                contentType: "text/calendar; charset=utf-8; method=PUBLISH",
              },
            ],
    },
  });
  if (outcome.status === "failed" || outcome.status === "over_budget") {
    console.error(
      `Booking ${kind} email for ${appointmentId} wasn't sent: ${outcome.status}`,
    );
  }
}

/**
 * Runs the email after the response is sent; a failure never undoes or
 * delays the booking change itself.
 */
export function queueBookingEmail(
  workspaceId: string,
  appointmentId: string,
  kind: BookingEmailKind,
): void {
  const work = sendBookingEmail(workspaceId, appointmentId, kind).catch(
    (error: unknown) => {
      console.error(`Booking ${kind} email failed:`, error);
    },
  );
  try {
    after(work);
  } catch {
    // Outside a request (a script or test) the promise simply runs.
  }
}

/** The scheduled pass: reminders for confirmed bookings starting within a day. */
export async function sendDueBookingReminders(): Promise<number> {
  let sent = 0;
  for (const due of await listAppointmentsDueForReminder()) {
    await sendBookingEmail(
      due.workspaceId,
      due.appointmentId,
      "reminder",
    ).catch((error: unknown) =>
      console.error("Booking reminder failed:", error),
    );
    sent += 1;
  }
  return sent;
}

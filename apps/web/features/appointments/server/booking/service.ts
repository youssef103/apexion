import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import {
  archiveAppointmentType,
  claimAppointmentOperation,
  createAppointmentType,
  findDuplicateBookingAppointment,
  findAppointmentByTokenHash,
  findLatestConversation,
  getAppointment,
  getAppointmentForBookingRetry,
  getAppointmentType,
  getDb,
  getOrCreateAppointmentConfig,
  listCalendarBlocks,
  listAppointmentTypes,
  listBlockingAppointments,
  listPastAppointments,
  listUpcomingAppointments,
  listWorkspaceCalendars,
  moveAppointmentSlot,
  reserveAppointment,
  updateAppointment,
  updateAppointmentConfig,
  updateAppointmentType,
  type AppointmentConfigRecord,
  type AppointmentRecord,
  type AppointmentTypeRecord,
} from "@systemcraft/db";
import {
  AppointmentNotFoundError,
  AppointmentTypeNotFoundError,
  BookingConflictError,
  CalendarNotConnectedError,
  SelfServiceTokenInvalidError,
  SlotUnavailableError,
  type OwnerCancelAppointmentResult,
  parseCalendarBookingSettings,
} from "@systemcraft/shared";
import {
  weeklyScheduleSchema,
  type BookingSettings,
  type OwnerAppointment,
  type AppointmentType,
  type SaveAppointmentTypeInput,
  type WeeklySchedule,
  type OwnerCreateAppointmentInput,
} from "@systemcraft/shared/schemas/appointments";
import { Temporal } from "temporal-polyfill";
import {
  CalendarProviderError,
  type CalendarProvider,
} from "@/platform/calendar/provider";
import {
  bookingAvailability,
  isSlotOffered,
  type AvailabilitySettings,
  type AvailabilityStores,
  type BookingAvailabilityResult,
  type BusyIntervalInput,
} from "./availability";
import {
  CANCEL_CLAIM_FROM,
  cancelAppointmentEvent,
  moveAppointmentEvent,
  planPendingRecovery,
  proceedPendingAppointment,
  type AppointmentLifecycleState,
  type AppointmentOperation,
  type AppointmentPersistence,
  type RescheduleOperation,
} from "./lifecycle";
import {
  assertBookableCalendar,
  calendarForWorkspace,
  defaultBookingCalendarId,
} from "./workspace-calendar";
import {
  createSelfServiceToken,
  hashSelfServiceToken,
  invalidatedTokenHash,
  verifySelfServiceToken,
} from "./self-service-token";
import { bookingSelfServiceUrl } from "../../booking-self-service-url";
import { queueBookingEmail } from "./booking-emails";

/**
 * Meet conference creation is asynchronous; poll a bounded number of times
 * before giving up for this request. The appointment then stays pending and
 * a retried booking resumes it — no background job exists in v1.
 */
const MEET_POLL_ATTEMPTS = 8;
const MEET_POLL_DELAY_MS = 400;

// ---------------------------------------------------------------------------
// Workspace plumbing

/** Validated schedule, or `null` while the workspace hasn't configured one. */
async function loadAvailabilitySettings(
  workspaceId: string,
  calendarExternalId?: string | null,
): Promise<AvailabilitySettings> {
  // A calendar with its own hours replaces the shared schedule, window and notice.
  const stored = calendarExternalId
    ? (await listWorkspaceCalendars(workspaceId)).find(
        (calendar) => calendar.externalId === calendarExternalId,
      )?.bookingSettings
    : null;
  if (stored !== null && stored !== undefined) {
    const own = parseCalendarBookingSettings(stored);
    if (own) {
      return {
        schedule: own.schedule,
        horizonDays: own.horizonDays,
        minNoticeMinutes: own.minNoticeMinutes,
      };
    }
    // Hours that no longer validate close the calendar; falling back to the
    // shared (usually wider) hours would open times the owner restricted.
    return { schedule: null, horizonDays: 0, minNoticeMinutes: 0 };
  }
  const config = await getOrCreateAppointmentConfig(workspaceId);
  const schedule = weeklyScheduleSchema.safeParse(config.schedule);
  return {
    schedule: schedule.success ? schedule.data : null,
    horizonDays: config.horizonDays,
    minNoticeMinutes: config.minNoticeMinutes,
  };
}

/**
 * Persistence writes are guarded by the appointment's in-flight operation;
 * a reschedule is additionally fenced by the exact operation record (id,
 * target, snapshot) stored in `pendingOperationData`, and a move completion
 * also pins the row's current start. Each returns whether it applied, so a
 * stale settle or a racing operation can never overwrite newer state.
 */
function persistenceFor(workspaceId: string): AppointmentPersistence {
  const guarded = async (
    appointmentId: string,
    update: Parameters<typeof updateAppointment>[2],
    operation: AppointmentOperation,
    fence?: { startAt?: Temporal.Instant; pendingOperationData?: string },
  ): Promise<boolean> =>
    (await updateAppointment(workspaceId, appointmentId, update, {
      pendingOperation: operation,
      ...fence,
    })) !== null;
  return {
    saveEventId: (appointmentId, googleEventId, operation) =>
      guarded(appointmentId, { googleEventId }, operation),
    saveEventLink: (
      appointmentId,
      googleEventId,
      meetLink: string | null,
      operation,
    ) =>
      guarded(
        appointmentId,
        { googleEventId, googleMeetLink: meetLink },
        operation,
      ),
    confirm: (
      appointmentId,
      googleEventId,
      meetLink: string | null,
      operation,
    ) =>
      guarded(
        appointmentId,
        {
          status: "confirmed",
          googleEventId,
          googleMeetLink: meetLink,
          // Confirmation closes the booking operation: leaving it set would
          // block later cancels, reschedules, and duplicate recovery.
          pendingOperation: null,
          pendingOperationData: null,
        },
        operation,
      ),
    cancel: (appointmentId, operation) =>
      guarded(
        appointmentId,
        {
          status: "cancelled",
          // The token hash column is not nullable; a random unguessable hash
          // invalidates the self-service token.
          selfServiceTokenHash: invalidatedTokenHash(),
          pendingOperation: null,
          pendingOperationData: null,
        },
        operation,
      ),
    completeMove: (
      appointmentId,
      startAt,
      endAt,
      status,
      operation,
      expectedData,
    ) =>
      guarded(
        appointmentId,
        {
          startAt: Temporal.Instant.from(startAt),
          endAt: Temporal.Instant.from(endAt),
          status,
          pendingOperation: null,
          pendingOperationData: null,
        },
        operation,
        {
          startAt: Temporal.Instant.from(startAt),
          pendingOperationData: expectedData,
        },
      ),
  };
}

function lifecycleState(record: AppointmentRecord): AppointmentLifecycleState {
  const operation = record.pendingOperation;
  if (!operation) {
    throw new Error("The appointment has no lifecycle operation in flight.");
  }
  return {
    id: record.id,
    workspaceId: record.workspaceId,
    pendingOperation: operation,
    status: lifecycleStatus(record.status),
    typeTitle: record.typeTitle,
    typeDurationMinutes: record.typeDurationMinutes,
    visitorName: record.visitorName,
    visitorEmail: record.visitorEmail,
    needsMeet: record.meetingType === "remote",
    location: record.location,
    startAt: record.startAt,
    endAt: record.endAt,
    googleEventId: record.googleEventId,
    googleMeetLink: record.googleMeetLink,
  };
}

function lifecycleStatus(
  status: AppointmentRecord["status"],
): "pending" | "confirmed" {
  switch (status) {
    case "pending":
    case "confirmed":
      return status;
    case "cancelled":
      throw new Error("A cancelled appointment has no Calendar lifecycle.");
    default: {
      const exhaustive: never = status;
      throw new Error(`Unhandled appointment status: ${String(exhaustive)}`);
    }
  }
}

/** The owner- and visitor-facing projection of an appointment row: never
 * the self-service token hash or any credential material. */
function toAppointment(record: AppointmentRecord) {
  return {
    id: record.id,
    conversationId: record.conversationId,
    typeId: record.typeId,
    typeTitle: record.typeTitle,
    typeDurationMinutes: record.typeDurationMinutes,
    visitorName: record.visitorName,
    visitorEmail: record.visitorEmail,
    notes: record.notes,
    meetingType: record.meetingType,
    location: record.location,
    start: record.startAt,
    end: record.endAt,
    status: record.status,
    googleEventId: record.googleEventId,
    googleMeetLink: record.googleMeetLink,
    createdAt: record.createdAt,
  };
}

/**
 * The self-service token regenerated from stable persisted data (ids and
 * `createdAt`): a lost booking response recovers the same link without the
 * raw token ever being stored.
 */
async function regenerateSelfServiceToken(
  record: AppointmentRecord,
): Promise<string> {
  return createSelfServiceToken({
    appointmentId: record.id,
    workspaceId: record.workspaceId,
    issuedAt: Temporal.Instant.from(record.createdAt),
  });
}

/**
 * The operation record an in-flight reschedule carries: id, target, and the
 * pre-move snapshot, with the stored JSON string as the fence. `null` when
 * the record is missing or corrupt (no reconcile without a fence).
 */
function rescheduleOperationFrom(
  record: AppointmentRecord,
): RescheduleOperation | null {
  if (!record.pendingOperationData) return null;
  try {
    const parsed = JSON.parse(record.pendingOperationData) as {
      id?: string;
      targetStartAt?: string;
      targetEndAt?: string;
      previousStartAt?: string;
      previousEndAt?: string;
      previousStatus?: string;
    };
    if (
      !parsed.id ||
      !parsed.targetStartAt ||
      !parsed.targetEndAt ||
      !parsed.previousStartAt ||
      !parsed.previousEndAt ||
      (parsed.previousStatus !== "pending" &&
        parsed.previousStatus !== "confirmed")
    ) {
      return null;
    }
    return {
      id: parsed.id,
      targetStartAt: parsed.targetStartAt,
      targetEndAt: parsed.targetEndAt,
      previous: {
        startAt: parsed.previousStartAt,
        endAt: parsed.previousEndAt,
        status: parsed.previousStatus,
      },
      data: record.pendingOperationData,
    };
  } catch {
    return null;
  }
}

function rescheduleOperationData(input: {
  id: string;
  targetStartAt: string;
  targetEndAt: string;
  previous: { startAt: string; endAt: string; status: "pending" | "confirmed" };
}): string {
  return JSON.stringify({
    id: input.id,
    targetStartAt: input.targetStartAt,
    targetEndAt: input.targetEndAt,
    previousStartAt: input.previous.startAt,
    previousEndAt: input.previous.endAt,
    previousStatus: input.previous.status,
  });
}

async function localBusyIntervals(
  workspaceId: string,
  from: Temporal.Instant,
  to: Temporal.Instant,
): Promise<BusyIntervalInput[]> {
  const [bookings, blocks] = await Promise.all([
    listBlockingAppointments(workspaceId, from, to),
    listCalendarBlocks(workspaceId, from, to),
  ]);
  return [...bookings, ...blocks].map((row) => ({
    start: row.startAt,
    end: row.endAt,
  }));
}

/** Availability recomputed after a conflict, with the same busy intervals as the picker. */
async function refreshedAvailability(
  workspaceId: string,
  typeId: string,
  durationMinutes: number,
  settings: AvailabilitySettings,
  now: Temporal.Instant,
  /** The calendar the failed check used; resolved from the type when omitted. */
  usedCalendarId?: string | null,
): Promise<BookingAvailabilityResult> {
  // Same calendar the check used, so the picker and the next attempt agree.
  const eventCalendarId =
    usedCalendarId !== undefined
      ? usedCalendarId
      : await defaultBookingCalendarId(
          workspaceId,
          (await getAppointmentType(workspaceId, typeId))?.calendarId,
        );
  const stores: AvailabilityStores = {
    now: () => now,
    settings: async () => settings,
    type: async (id) => (id === typeId ? { durationMinutes } : null),
    busy: async (from, to) => {
      const calendar = await calendarForWorkspace(workspaceId, eventCalendarId);
      return calendar.busy(from.toString(), to.toString());
    },
    localBusy: (from, to) => localBusyIntervals(workspaceId, from, to),
  };
  const result = await bookingAvailability(stores, typeId, null);
  if (!result) throw new Error("The appointment type vanished.");
  return result;
}

function overlapsSlot(
  busy: readonly BusyIntervalInput[],
  slotStart: Temporal.Instant,
  slotEnd: Temporal.Instant,
): boolean {
  return busy.some(
    (interval) =>
      Temporal.Instant.compare(Temporal.Instant.from(interval.start), slotEnd) <
        0 &&
      Temporal.Instant.compare(Temporal.Instant.from(interval.end), slotStart) >
        0,
  );
}

async function busyOrUnavailable(
  workspaceId: string,
  calendar: CalendarProvider,
  slotStart: Temporal.Instant,
  slotEnd: Temporal.Instant,
): Promise<BusyIntervalInput[]> {
  try {
    const remote = await calendar.busy(
      slotStart.toString(),
      slotEnd.toString(),
    );
    const blocks = await listCalendarBlocks(workspaceId, slotStart, slotEnd);
    return [
      ...remote,
      ...blocks.map((block) => ({ start: block.startAt, end: block.endAt })),
    ];
  } catch (error) {
    if (
      error instanceof CalendarProviderError &&
      error.kind === "unavailable"
    ) {
      // Free/busy errors are unavailable, never free.
      throw new SlotUnavailableError();
    }
    throw error;
  }
}

/**
 * Runs the remote half for a pending booking: event creation, Meet
 * resolution, guest invitation, confirmation — all guarded by the booking
 * operation. Throws when the outcome is retryable; the appointment keeps
 * blocking the slot meanwhile.
 */
async function settlePendingAppointment(
  record: AppointmentRecord,
  selfServiceToken: string,
  selfServiceUrl: string,
): Promise<AppointmentRecord> {
  const calendar = await calendarForWorkspace(
    record.workspaceId,
    record.calendarExternalId,
  );
  const outcome = await proceedPendingAppointment(
    calendar.events,
    persistenceFor(record.workspaceId),
    lifecycleState(record),
    {
      selfServiceUrl,
      meet: {
        attempts: MEET_POLL_ATTEMPTS,
        delayMs: MEET_POLL_DELAY_MS,
        delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      },
    },
  );
  if (outcome.outcome === "cancelled") {
    // The reservation was released after confirmed cleanup; the visitor can
    // simply book again.
    throw new SlotUnavailableError();
  }
  if (outcome.outcome === "superseded") {
    throw new BookingConflictError();
  }
  const updated = await getAppointment(record.workspaceId, record.id);
  if (!updated) throw new Error("The appointment disappeared while settling.");
  return updated;
}

// ---------------------------------------------------------------------------
// Visitor operations

export type BookAppointmentInput = {
  typeId: string;
  start: string;
  name: string;
  email: string;
  notes?: string | null;
};

export type BookingResult = {
  appointment: ReturnType<typeof toAppointment>;
  /** The self-service token, shown once, at booking time. */
  token?: string;
};

type AppointmentMetadata = Pick<
  OwnerCreateAppointmentInput,
  "internalNotes" | "contactId" | "opportunityId"
>;

export async function listBookableTypes(workspaceId: string) {
  const types = await listAppointmentTypes(workspaceId);
  return {
    types: types
      .filter((type) => type.archivedAt === null)
      .map((type) => ({
        id: type.id,
        title: type.title,
        durationMinutes: type.durationMinutes,
        meetingType: type.meetingType,
        location: type.location,
      })),
  };
}

/** A calendar the caller prefers when the appointment type has none of its own. */
export type BookingCalendarOptions = { calendarId?: string | null };

export async function getBookingAvailability(
  workspaceId: string,
  input: { typeId: string; startDate?: string },
  options: BookingCalendarOptions = {},
): Promise<BookingAvailabilityResult> {
  const type = await getAppointmentType(workspaceId, input.typeId);
  if (!type || type.archivedAt !== null) {
    throw new AppointmentTypeNotFoundError();
  }
  const eventCalendarId = await defaultBookingCalendarId(
    workspaceId,
    type.calendarId ?? options.calendarId,
  );
  const settings = await loadAvailabilitySettings(workspaceId, eventCalendarId);
  const result = await bookingAvailability(
    {
      now: () => Temporal.Now.instant(),
      settings: async () => settings,
      type: async (id) =>
        id === input.typeId ? { durationMinutes: type.durationMinutes } : null,
      busy: async (from, to) => {
        const calendar = await calendarForWorkspace(
          workspaceId,
          eventCalendarId,
        );
        return calendar.busy(from.toString(), to.toString());
      },
      // The app's own pending/confirmed bookings block slots too.
      localBusy: (from, to) => localBusyIntervals(workspaceId, from, to),
    },
    input.typeId,
    input.startDate ?? null,
  );
  if (!result) throw new AppointmentTypeNotFoundError();
  return result;
}

/**
 * A reclaimed pending booking with no stored event may have lost the result
 * of its event creation: reconcile the deterministic event, or recheck
 * free/busy before any creation when none exists. An external event may have
 * taken the slot since the original attempt.
 */
async function assertReclaimedSlotFree(
  claimed: AppointmentRecord,
): Promise<void> {
  if (claimed.googleEventId) return;
  let deterministicEventExists: boolean | null = null;
  try {
    const { events } = await calendarForWorkspace(
      claimed.workspaceId,
      claimed.calendarExternalId,
    );
    await events.getEvent(events.eventIdForAppointment(claimed.id));
    deterministicEventExists = true;
  } catch (error) {
    if (
      !(error instanceof CalendarProviderError) ||
      error.kind !== "not_found"
    ) {
      throw error;
    }
    deterministicEventExists = false;
  }
  if (
    planPendingRecovery({
      googleEventId: claimed.googleEventId,
      deterministicEventExists,
      pendingOperation: claimed.pendingOperation,
    }) !== "recheck-availability"
  ) {
    return;
  }
  const slotStart = Temporal.Instant.from(claimed.startAt);
  const slotEnd = Temporal.Instant.from(claimed.endAt);
  const busy = await busyOrUnavailable(
    claimed.workspaceId,
    await calendarForWorkspace(claimed.workspaceId, claimed.calendarExternalId),
    slotStart,
    slotEnd,
  );
  if (overlapsSlot(busy, slotStart, slotEnd)) {
    throw new SlotUnavailableError();
  }
}

/**
 * A duplicate attempt by the same conversation for the same type, slot, and
 * contact. Recovery runs before any current horizon/notice rule: a confirmed
 * booking with nothing in flight is returned as-is with the regenerated
 * token; a pending one reclaims the book operation and resumes settlement.
 * An appointment owned by a cancellation or reschedule is a retryable
 * conflict, never a false success.
 */
async function recoverDuplicateBooking(
  duplicate: AppointmentRecord & { selfServiceTokenHash: string },
): Promise<BookingResult> {
  const token = await regenerateSelfServiceToken(duplicate);
  if (hashSelfServiceToken(token) !== duplicate.selfServiceTokenHash) {
    throw new BookingConflictError();
  }
  if (
    duplicate.pendingOperation === "cancel" ||
    duplicate.pendingOperation === "reschedule"
  ) {
    // The operation in flight owns the appointment; it must finish first.
    throw new SlotUnavailableError();
  }
  if (duplicate.status === "confirmed") {
    if (duplicate.pendingOperation !== null) {
      throw new SlotUnavailableError();
    }
    return { appointment: toAppointment(duplicate), token };
  }
  // Pending booking: reclaim the book operation (this also covers an
  // unclaimed pending row) and resume the same settle.
  const claimed = await claimAppointmentOperation(
    duplicate.workspaceId,
    duplicate.id,
    "book",
    [null, "book"],
  );
  if (!claimed) {
    throw new SlotUnavailableError();
  }
  await assertReclaimedSlotFree(claimed);
  const appointment = await settlePendingAppointment(
    claimed,
    token,
    bookingSelfServiceUrl(process.env["NEXT_PUBLIC_APP_URL"], token),
  );
  return { appointment: toAppointment(appointment), token };
}

export async function bookAppointment(
  workspaceId: string,
  visitorId: string | null,
  input: BookAppointmentInput,
  metadata: AppointmentMetadata = {},
  bookingKey?: string,
  options: BookingCalendarOptions = {},
): Promise<BookingResult> {
  const slotStart = Temporal.Instant.from(input.start);
  let appointmentId = randomUUID();
  if (bookingKey) {
    const bytes = createHash("sha256")
      .update(
        JSON.stringify([
          workspaceId,
          bookingKey,
          input.typeId,
          slotStart.toString(),
          input.name,
          input.email,
          input.notes ?? null,
        ]),
      )
      .digest();
    const hex = bytes.toString("hex");
    appointmentId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    const prior = await getAppointmentForBookingRetry(
      workspaceId,
      appointmentId,
    );
    if (prior) return recoverDuplicateBooking(prior);
  }
  const type = await getAppointmentType(workspaceId, input.typeId);
  if (!type || type.archivedAt !== null) {
    throw new AppointmentTypeNotFoundError();
  }
  // The conversation association is derived from the trusted visitor
  // session, never from client input; it stays optional.
  const conversation = visitorId
    ? await findLatestConversation(workspaceId, visitorId)
    : null;
  const conversationId = conversation?.id ?? null;
  const slotEnd = slotStart.add({ minutes: type.durationMinutes });
  const now = Temporal.Now.instant();

  // Recovery of an existing booking comes before any current
  // horizon/notice rule: a response-lost or retrying visitor gets their
  // booking back even when the settings have since changed.
  if (conversationId) {
    const duplicate = await findDuplicateBookingAppointment(
      workspaceId,
      conversationId,
      type.id,
      slotStart,
      input.name,
      input.email,
    );
    if (duplicate) {
      return recoverDuplicateBooking(duplicate);
    }
  }

  // New bookings go to the default calendar; it is stored on the
  // appointment so later moves and cancellations reach the same calendar.
  const calendarExternalId = await defaultBookingCalendarId(
    workspaceId,
    type.calendarId ?? options.calendarId,
  );
  // A genuinely new booking obeys the schedule, window, and notice.
  const settings = await loadAvailabilitySettings(
    workspaceId,
    calendarExternalId,
  );
  const offered = isSlotOffered({
    settings,
    durationMinutes: type.durationMinutes,
    now,
    slotStart: input.start,
  });
  if (!offered) {
    throw new SlotUnavailableError();
  }

  const calendar = await calendarForWorkspace(workspaceId, calendarExternalId);
  const busy = await busyOrUnavailable(
    workspaceId,
    calendar,
    slotStart,
    slotEnd,
  );
  if (overlapsSlot(busy, slotStart, slotEnd)) {
    const prior = bookingKey
      ? await getAppointmentForBookingRetry(workspaceId, appointmentId)
      : null;
    if (prior) return recoverDuplicateBooking(prior);
    throw new SlotUnavailableError({
      data: await refreshedAvailability(
        workspaceId,
        type.id,
        type.durationMinutes,
        settings,
        now,
        calendarExternalId,
      ),
    });
  }

  // The appointment id is generated first: the self-service token's claims
  // name it, and the Google event id derives from it. The pinned creation
  // time is the token's `iat`, so the token can be regenerated later.
  const nowSecond = Temporal.Instant.fromEpochMilliseconds(
    Math.floor(now.epochMilliseconds / 1000) * 1000,
  );
  const token = await createSelfServiceToken({
    appointmentId,
    workspaceId,
    issuedAt: nowSecond,
  });
  // A missing or malformed app origin fails before anything is reserved or
  // created remotely: the invite must never carry a relative link.
  const selfServiceUrl = bookingSelfServiceUrl(
    process.env["NEXT_PUBLIC_APP_URL"],
    token,
  );
  const reserved = await reserveAppointment({
    id: appointmentId,
    workspaceId,
    conversationId,
    calendarExternalId,
    typeId: type.id,
    typeTitle: type.title,
    typeDurationMinutes: type.durationMinutes,
    visitorName: input.name,
    visitorEmail: input.email,
    notes: input.notes ?? null,
    internalNotes: metadata.internalNotes ?? null,
    contactId: metadata.contactId ?? null,
    opportunityId: metadata.opportunityId ?? null,
    meetingType: type.meetingType,
    location: type.location,
    startAt: slotStart,
    endAt: slotEnd,
    selfServiceTokenHash: hashSelfServiceToken(token),
    createdAt: nowSecond,
  });
  if (!reserved) {
    const prior = bookingKey
      ? await getAppointmentForBookingRetry(workspaceId, appointmentId)
      : null;
    if (prior) return recoverDuplicateBooking(prior);
    // A concurrent booking of any overlapping slot won the reservation.
    throw new SlotUnavailableError({
      data: await refreshedAvailability(
        workspaceId,
        type.id,
        type.durationMinutes,
        settings,
        now,
        calendarExternalId,
      ),
    });
  }

  const appointment = await settlePendingAppointment(
    reserved,
    token,
    selfServiceUrl,
  );
  if (appointment.status === "confirmed") {
    queueBookingEmail(workspaceId, appointmentId, "confirmation");
  }
  await dispatchWorkflowTriggers({
    workspaceId,
    triggerKind: "appointmentBooked",
    contactKey: input.email,
    contact: { email: input.email, name: input.name },
    data: { appointmentId, typeId: type.id, start: input.start },
  });
  return { appointment: toAppointment(appointment), token };
}

export async function createOwnerAppointment(
  workspaceId: string,
  input: OwnerCreateAppointmentInput,
): Promise<BookingResult> {
  if (input.contactId) {
    const contact = await getDb()
      .orm.public.CrmContact.select("id")
      .where({ id: input.contactId, workspaceId })
      .first();
    if (!contact) throw new AppointmentNotFoundError();
  }
  if (input.opportunityId) {
    const opportunity = await getDb()
      .orm.public.CrmOpportunity.select("id")
      .where({ id: input.opportunityId, workspaceId })
      .first();
    if (!opportunity) throw new AppointmentNotFoundError();
  }
  const { internalNotes, contactId, opportunityId, ...booking } = input;
  return bookAppointment(workspaceId, null, booking, {
    internalNotes,
    contactId,
    opportunityId,
  });
}

// ---------------------------------------------------------------------------
// Self-service operations

async function resolveSelfServiceAppointment(
  token: string,
): Promise<AppointmentRecord> {
  const claims = await verifySelfServiceToken(token);
  if (!claims) throw new SelfServiceTokenInvalidError();
  const row = await findAppointmentByTokenHash(
    claims.workspaceId,
    hashSelfServiceToken(token),
  );
  if (
    !row ||
    row.id !== claims.appointmentId ||
    row.workspaceId !== claims.workspaceId
  ) {
    throw new SelfServiceTokenInvalidError();
  }
  return row;
}

export async function lookupAppointment(token: string) {
  const record = await resolveSelfServiceAppointment(token);
  return toAppointment(record);
}

export async function transitionWorkflowAppointment(
  workspaceId: string,
  appointmentId: string,
  target: "confirmed" | "cancelled",
  legacyToken?: string,
) {
  if (target === "cancelled") {
    const result = await cancelOwnerAppointment(workspaceId, appointmentId);
    if (result.appointment.status === "cancelled") {
      queueBookingEmail(workspaceId, appointmentId, "cancellation");
    }
    return {
      status: result.appointment.status,
      remoteEventRemoved: result.remoteEventRemoved,
    };
  }
  const record = await getAppointment(workspaceId, appointmentId);
  if (!record) throw new AppointmentNotFoundError();
  if (record.status === "confirmed" && !record.pendingOperation) {
    return { status: record.status, remoteEventRemoved: null };
  }
  if (
    record.status !== "pending" ||
    !record.visitorEmail ||
    (record.pendingOperation && record.pendingOperation !== "book")
  ) {
    throw new BookingConflictError();
  }
  const canonicalToken = await createSelfServiceToken({
    workspaceId,
    appointmentId,
    issuedAt: Temporal.Instant.from(record.createdAt),
  });
  const canonicalRecord = await findAppointmentByTokenHash(
    workspaceId,
    hashSelfServiceToken(canonicalToken),
  );
  const token =
    canonicalRecord?.id === appointmentId ? canonicalToken : legacyToken;
  if (!token) throw new BookingConflictError();
  const tokenRecord = await resolveSelfServiceAppointment(token);
  if (
    tokenRecord.id !== appointmentId ||
    tokenRecord.workspaceId !== workspaceId
  )
    throw new BookingConflictError();
  const selfServiceUrl = bookingSelfServiceUrl(
    process.env["NEXT_PUBLIC_APP_URL"],
    token,
  );
  const claimed = await claimAppointmentOperation(
    workspaceId,
    appointmentId,
    "book",
    [null, "book"],
  );
  if (!claimed || claimed.status !== "pending")
    throw new BookingConflictError();
  const settled = await settlePendingAppointment(
    claimed,
    token,
    selfServiceUrl,
  );
  if (settled.status === "confirmed") {
    queueBookingEmail(workspaceId, appointmentId, "confirmation");
  }
  return { status: settled.status, remoteEventRemoved: null };
}

/**
 * Availability for the /booking reschedule picker. The page lives outside
 * the widget and has no visitor session, so it reads the booked type through
 * the token alone; a removed or archived type fails and the page hides
 * reschedule behind honest copy.
 */
export async function getSelfServiceAvailability(token: string) {
  const record = await resolveSelfServiceAppointment(token);
  if (!record.typeId) {
    throw new AppointmentTypeNotFoundError();
  }
  return getBookingAvailability(record.workspaceId, { typeId: record.typeId });
}

/** Retries an in-flight reschedule bound to the caller's target and returns
 * the moved appointment. */
async function resumeInFlightReschedule(
  record: AppointmentRecord,
  targetStart: Temporal.Instant,
) {
  const operation = rescheduleOperationFrom(record);
  if (
    !operation ||
    !Temporal.Instant.from(operation.targetStartAt).equals(targetStart)
  ) {
    // Target-bound: an in-flight reschedule can not switch its target.
    throw new BookingConflictError();
  }
  await reconcileReschedule(record, operation);
  const updated = await getAppointment(record.workspaceId, record.id);
  if (!updated) throw new Error("The appointment disappeared while moving.");
  if (updated.status === "confirmed") {
    queueBookingEmail(record.workspaceId, record.id, "reschedule");
  }
  return toAppointment(updated);
}

export async function rescheduleAppointment(input: {
  token: string;
  start: string;
}) {
  const record = await resolveSelfServiceAppointment(input.token);
  const targetStart = Temporal.Instant.from(input.start);

  // Operation state comes first: recovery and conflicts are handled before
  // any current horizon/notice rule.
  if (
    record.pendingOperation === "cancel" ||
    record.pendingOperation === "book"
  ) {
    // A cancellation owns the appointment, or the booking is still awaiting
    // its Meet settle: both must finish before a new move can start.
    throw new BookingConflictError();
  }
  if (record.pendingOperation === "reschedule") {
    return resumeInFlightReschedule(record, targetStart);
  }
  if (record.status !== "confirmed") {
    // Only confirmed appointments can start a new move; a booking that is
    // still settling keeps its own lifecycle.
    throw new BookingConflictError();
  }

  // New target: same-start is a no-op; otherwise current rules apply.
  if (Temporal.Instant.from(record.startAt).equals(targetStart)) {
    return toAppointment(record);
  }
  const settings = await loadAvailabilitySettings(
    record.workspaceId,
    record.calendarExternalId,
  );
  const durationMinutes = record.typeDurationMinutes;
  const slotEnd = targetStart.add({ minutes: durationMinutes });
  const now = Temporal.Now.instant();

  const offered = isSlotOffered({
    settings,
    durationMinutes,
    now,
    slotStart: input.start,
  });
  if (!offered) throw new SlotUnavailableError();

  const calendar = await calendarForWorkspace(
    record.workspaceId,
    record.calendarExternalId,
  );
  // Free/busy has no event identity: any overlap with the target — the
  // appointment's own event included — rejects the move (fails safely).
  const busy = await busyOrUnavailable(
    record.workspaceId,
    calendar,
    targetStart,
    slotEnd,
  );
  if (overlapsSlot(busy, targetStart, slotEnd)) {
    throw new SlotUnavailableError({
      data: await refreshedAvailability(
        record.workspaceId,
        record.typeId ?? "",
        durationMinutes,
        settings,
        now,
        record.calendarExternalId,
      ),
    });
  }

  const operationId = randomUUID();
  const previous = {
    startAt: record.startAt,
    endAt: record.endAt,
    status: "confirmed" as const,
  };
  const operationData = rescheduleOperationData({
    id: operationId,
    targetStartAt: input.start,
    targetEndAt: slotEnd.toString(),
    previous,
  });
  const moved = await moveAppointmentSlot(
    record.workspaceId,
    record.id,
    { startAt: targetStart, endAt: slotEnd },
    operationData,
    // The claim is a CAS against the slot the caller read: a delayed
    // request whose snapshot no longer matches (an earlier request
    // completed and moved the row) writes nothing.
    {
      startAt: Temporal.Instant.from(record.startAt),
      endAt: Temporal.Instant.from(record.endAt),
    },
  );
  if (!moved) {
    throw new SlotUnavailableError({
      data: await refreshedAvailability(
        record.workspaceId,
        record.typeId ?? "",
        durationMinutes,
        settings,
        now,
        record.calendarExternalId,
      ),
    });
  }
  const { applied } = await moveAppointmentEvent(
    calendar.events,
    persistenceFor(record.workspaceId),
    lifecycleState(moved),
    {
      id: operationId,
      targetStartAt: input.start,
      targetEndAt: slotEnd.toString(),
      previous,
      data: operationData,
    },
  );
  if (!applied) {
    throw new BookingConflictError();
  }
  const updated = await getAppointment(record.workspaceId, record.id);
  if (!updated) throw new Error("The appointment disappeared while moving.");
  if (updated.status === "confirmed") {
    queueBookingEmail(record.workspaceId, record.id, "reschedule");
  }
  return toAppointment(updated);
}

/**
 * Retries the remote half of an in-flight reschedule: the Calendar event is
 * reconciled against the operation's target and the guarded completion (or
 * snapshot revert) applies only while the operation's fence still matches.
 */
async function reconcileReschedule(
  record: AppointmentRecord,
  operation: RescheduleOperation,
): Promise<void> {
  const calendar = await calendarForWorkspace(
    record.workspaceId,
    record.calendarExternalId,
  );
  const { applied } = await moveAppointmentEvent(
    calendar.events,
    persistenceFor(record.workspaceId),
    lifecycleState(record),
    operation,
  );
  if (!applied) {
    throw new BookingConflictError();
  }
}

export async function cancelAppointment(input: { token: string }) {
  const record = await resolveSelfServiceAppointment(input.token);
  // A cancellation never supersedes an in-flight booking: the settle must
  // finish first. It may supersede a reschedule — event mutations are
  // ETag-conditional, so the racing PATCH loses with 412/404 and the
  // reschedule's fenced completion loses its guard. This conflict happens
  // before any remote write.
  if (record.pendingOperation === "book") {
    throw new BookingConflictError();
  }
  // Claim first: the cancellation owns the appointment from here on, and a
  // failed remote delete leaves a retryable pending-cancel state.
  const claimed = await claimAppointmentOperation(
    record.workspaceId,
    record.id,
    "cancel",
    CANCEL_CLAIM_FROM,
  );
  if (!claimed) {
    throw new BookingConflictError();
  }
  let calendar: CalendarProvider;
  try {
    calendar = await calendarForWorkspace(
      record.workspaceId,
      record.calendarExternalId,
    );
  } catch (error) {
    // A disconnected calendar can't be touched remotely, but the event may
    // still exist: leave a blocking retryable pending-cancel state instead
    // of reporting a cancellation that didn't reach Google.
    if (!(error instanceof CalendarNotConnectedError)) throw error;
    throw new BookingConflictError();
  }
  const applied = await cancelAppointmentEvent(
    calendar.events,
    persistenceFor(record.workspaceId),
    lifecycleState(claimed),
  );
  if (!applied) {
    throw new BookingConflictError();
  }
  const updated = await getAppointment(record.workspaceId, record.id);
  if (!updated)
    throw new Error("The appointment disappeared while cancelling.");
  if (updated.status === "cancelled") {
    queueBookingEmail(record.workspaceId, record.id, "cancellation");
  }
  return toAppointment(updated);
}

// ---------------------------------------------------------------------------
// Owner operations

/**
 * The schedule a workspace uses before it has configured one, and the
 * fallback for a stored schedule the schema no longer accepts (the
 * availability engine treats the same case as not configured).
 */
const NOT_CONFIGURED_SCHEDULE: WeeklySchedule = {
  timezone: "UTC",
  intervals: [],
};

/** Raw stored JSON is validated; anything else reads as not configured. */
function bookingSettingsFromConfig(
  config: AppointmentConfigRecord,
): BookingSettings {
  const schedule = weeklyScheduleSchema.safeParse(config.schedule);
  return {
    schedule: schedule.success ? schedule.data : NOT_CONFIGURED_SCHEDULE,
    horizonDays: config.horizonDays,
    minNoticeMinutes: config.minNoticeMinutes,
  };
}

export async function getOwnerBookingSettings(
  workspaceId: string,
): Promise<BookingSettings> {
  return bookingSettingsFromConfig(
    await getOrCreateAppointmentConfig(workspaceId),
  );
}

export async function updateOwnerBookingSettings(
  workspaceId: string,
  input: BookingSettings,
): Promise<BookingSettings> {
  // The row is created lazily with defaults; the update below needs it.
  await getOrCreateAppointmentConfig(workspaceId);
  const updated = await updateAppointmentConfig(workspaceId, {
    schedule: input.schedule,
    horizonDays: input.horizonDays,
    minNoticeMinutes: input.minNoticeMinutes,
  });
  if (!updated)
    throw new Error("The workspace's booking settings row is gone.");
  return bookingSettingsFromConfig(updated);
}

function toAppointmentType(record: AppointmentTypeRecord): AppointmentType {
  return {
    id: record.id,
    title: record.title,
    durationMinutes: record.durationMinutes,
    meetingType: record.meetingType,
    location: record.location,
    calendarId: record.calendarId,
    status: record.archivedAt === null ? "active" : "archived",
    archivedAt: record.archivedAt,
    createdAt: record.createdAt,
  };
}

/** The dashboard's list: archived types included, newest first. */
export async function listOwnerAppointmentTypes(workspaceId: string): Promise<{
  types: AppointmentType[];
}> {
  // The DB helper returns oldest first; reversing keeps any ties in order.
  const types = await listAppointmentTypes(workspaceId);
  return { types: [...types].reverse().map(toAppointmentType) };
}

export async function createOwnerAppointmentType(
  workspaceId: string,
  input: SaveAppointmentTypeInput,
): Promise<AppointmentType> {
  await assertBookableCalendar(workspaceId, input.calendarId);
  return toAppointmentType(await createAppointmentType(workspaceId, input));
}

/**
 * Only a not-archived type can be edited; appointments keep the title and
 * duration they were booked with, so nothing else is touched.
 */
export async function updateOwnerAppointmentType(
  workspaceId: string,
  id: string,
  input: SaveAppointmentTypeInput,
): Promise<AppointmentType> {
  // Only a calendar the owner is picking now is validated; one saved earlier
  // may since have been removed, and must not block unrelated edits.
  const current = await getAppointmentType(workspaceId, id);
  if (input.calendarId && input.calendarId !== current?.calendarId) {
    await assertBookableCalendar(workspaceId, input.calendarId);
  }
  const updated = await updateAppointmentType(workspaceId, id, input);
  if (!updated) throw new AppointmentTypeNotFoundError();
  return toAppointmentType(updated);
}

/** Soft archive: the row stays for history; the type stops being bookable. */
export async function archiveOwnerAppointmentType(
  workspaceId: string,
  id: string,
): Promise<AppointmentType> {
  const archived = await archiveAppointmentType(
    workspaceId,
    id,
    Temporal.Now.instant(),
  );
  if (!archived) throw new AppointmentTypeNotFoundError();
  return toAppointmentType(archived);
}

export type OwnerAppointmentRange = "upcoming" | "past";

function toOwnerAppointment(record: AppointmentRecord): OwnerAppointment {
  return {
    ...toAppointment(record),
    internalNotes: record.internalNotes,
    contactId: record.contactId,
    opportunityId: record.opportunityId,
    calendarExternalId: record.calendarExternalId,
  };
}

/** The dashboard's list; both ranges show every status, cancelled too. */
export async function listOwnerAppointments(
  workspaceId: string,
  range: OwnerAppointmentRange = "upcoming",
): Promise<{ appointments: OwnerAppointment[] }> {
  const now = Temporal.Now.instant();
  const records =
    range === "past"
      ? await listPastAppointments(workspaceId, now)
      : await listUpcomingAppointments(workspaceId, now);
  return { appointments: records.map(toOwnerAppointment) };
}

export async function getOwnerAppointment(
  workspaceId: string,
  id: string,
): Promise<OwnerAppointment> {
  const record = await getAppointment(workspaceId, id);
  if (!record) throw new AppointmentNotFoundError();
  return toOwnerAppointment(record);
}

export async function getOwnerManageLink(
  workspaceId: string,
  id: string,
): Promise<{ url: string }> {
  const record = await getAppointment(workspaceId, id);
  if (!record || record.status === "cancelled") {
    throw new AppointmentNotFoundError();
  }
  const token = await regenerateSelfServiceToken(record);
  return {
    url: bookingSelfServiceUrl(process.env["NEXT_PUBLIC_APP_URL"], token),
  };
}

/**
 * The owner's cancel. Unlike the visitor's, it can force-complete a
 * pending-cancel that stalled because the calendar is disconnected —
 * otherwise one disconnect would pin the slot forever. The remote half is
 * still tried first whenever Calendar is reachable.
 */
export async function cancelOwnerAppointment(
  workspaceId: string,
  appointmentId: string,
): Promise<OwnerCancelAppointmentResult> {
  const record = await getAppointment(workspaceId, appointmentId);
  if (!record) throw new AppointmentNotFoundError();
  if (record.status === "cancelled") {
    return {
      appointment: toOwnerAppointment(record),
      remoteEventRemoved: null,
    };
  }
  // A cancellation never supersedes an in-flight booking settle.
  if (record.pendingOperation === "book") {
    throw new BookingConflictError();
  }
  const claimed = await claimAppointmentOperation(
    workspaceId,
    appointmentId,
    "cancel",
    CANCEL_CLAIM_FROM,
  );
  if (!claimed) {
    throw new BookingConflictError();
  }
  let calendar: CalendarProvider;
  try {
    calendar = await calendarForWorkspace(
      workspaceId,
      record.calendarExternalId,
    );
  } catch (error) {
    if (!(error instanceof CalendarNotConnectedError)) throw error;
    // The calendar is disconnected: force-complete the pending-cancel
    // locally. The event may remain on Google until its time passes; the
    // reported `remoteEventRemoved: false` is the owner's signal for that.
    const applied = await persistenceFor(workspaceId).cancel(
      appointmentId,
      "cancel",
    );
    if (!applied) throw new BookingConflictError();
    const completed = await getAppointment(workspaceId, appointmentId);
    if (!completed)
      throw new Error("The appointment disappeared while cancelling.");
    return {
      appointment: toOwnerAppointment(completed),
      remoteEventRemoved: false,
    };
  }
  let applied: boolean;
  try {
    applied = await cancelAppointmentEvent(
      calendar.events,
      persistenceFor(workspaceId),
      lifecycleState(claimed),
    );
  } catch {
    // The pending-cancel stays, and a retry reconciles; surface the declared
    // retryable conflict instead of a raw provider error.
    throw new BookingConflictError();
  }
  if (!applied) {
    throw new BookingConflictError();
  }
  const updated = await getAppointment(workspaceId, appointmentId);
  if (!updated)
    throw new Error("The appointment disappeared while cancelling.");
  return { appointment: toOwnerAppointment(updated), remoteEventRemoved: true };
}

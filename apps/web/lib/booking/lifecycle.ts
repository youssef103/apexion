import {
  GoogleCalendarApiError,
  type GoogleCalendarEvent,
  type GoogleCalendarEventInput,
  type GoogleCalendarEventPatch,
} from "../google-calendar/client.ts";
import { Temporal } from "temporal-polyfill";

/**
 * The remote half of the booking lifecycle: creating and settling the Google
 * Calendar event for a pending appointment. Everything here is pure
 * orchestration over an injected Calendar client and persistence, so races,
 * retries, and pending Meet conferences are testable without Google.
 *
 * Invariants:
 * - The event id and conference request id are derived from the appointment
 *   id, so a retried attempt reuses the same Calendar event and Meet
 *   conference instead of duplicating either.
 * - The guest invitation (`sendUpdates: all`) and the self-service link in
 *   the event description go out only once the Meet link exists.
 * - Every write is guarded by the appointment's in-flight operation; a
 *   reschedule is additionally fenced by its exact operation record (id,
 *   target, and snapshot) in `pendingOperationData`, so a stale attempt can
 *   never complete or revert over a newer one. No completion is decided
 *   from a status code alone — the Calendar event is reread first.
 * - Remote mutations are conditional (`If-Match` with the event's ETag,
 *   which the client requires): a 412 keeps the operation pending instead
 *   of overwriting a remote change, and an uncertain PATCH failure is never
 *   rolled back — the operation stays pending and a same-target retry
 *   converges using a fresh ETag.
 * - A remote failure never marks the booking confirmed; the appointment
 *   stays pending and blocks the slot until the outcome is known.
 */

export type AppointmentOperation = "book" | "reschedule" | "cancel";

/**
 * The operations a cancellation may claim over: a retry of an in-flight
 * cancel, an unclaimed appointment, or a reschedule in flight. Superseding
 * a reschedule is safe because every event mutation is ETag-conditional —
 * the racing PATCH loses with 412/404 and the reschedule's fenced
 * completion loses its guard. An in-flight booking settle must never be
 * superseded.
 */
export const CANCEL_CLAIM_FROM: readonly (AppointmentOperation | null)[] = [
  null,
  "cancel",
  "reschedule",
];

export type AppointmentLifecycleState = {
  id: string;
  workspaceId: string;
  /** The operation this lifecycle run performs; guards every write. */
  pendingOperation: AppointmentOperation;
  status: "pending" | "confirmed";
  typeTitle: string;
  typeDurationMinutes: number;
  visitorName: string;
  visitorEmail: string;
  /** Whether this booking needs a Meet conference; false for in-person. */
  needsMeet: boolean;
  /** Physical location for in-person meetings; null otherwise. */
  location: string | null;
  startAt: string;
  endAt: string;
  googleEventId: string | null;
  googleMeetLink: string | null;
};

export type AppointmentEventClient = {
  createEvent(event: GoogleCalendarEventInput): Promise<GoogleCalendarEvent>;
  getEvent(eventId: string): Promise<GoogleCalendarEvent>;
  patchEvent(
    eventId: string,
    patch: GoogleCalendarEventPatch,
    ifMatch?: string,
  ): Promise<GoogleCalendarEvent>;
  deleteEvent(
    eventId: string,
    ifMatch?: string,
  ): Promise<"deleted" | "notFound">;
};

/**
 * Every write returns whether it was applied: `false` means the operation
 * no longer owns the appointment (a newer operation claimed it) and the
 * caller must stop instead of overwriting newer state.
 */
export type AppointmentPersistence = {
  saveEventId(
    appointmentId: string,
    googleEventId: string,
    operation: AppointmentOperation,
  ): Promise<boolean>;
  /** The Meet link exists but the guest patch failed; retry later. */
  saveEventLink(
    appointmentId: string,
    googleEventId: string,
    meetLink: string | null,
    operation: AppointmentOperation,
  ): Promise<boolean>;
  confirm(
    appointmentId: string,
    googleEventId: string,
    meetLink: string | null,
    operation: AppointmentOperation,
  ): Promise<boolean>;
  cancel(
    appointmentId: string,
    operation: AppointmentOperation,
  ): Promise<boolean>;
  /** Finishes a reschedule: keep the new times and clear the operation. */
  completeMove(
    appointmentId: string,
    startAt: string,
    endAt: string,
    status: "pending" | "confirmed",
    operation: AppointmentOperation,
    expectedData: string,
  ): Promise<boolean>;
};

export type MeetWait = {
  attempts: number;
  delayMs: number;
  delay?: (ms: number) => Promise<void>;
};

export type ProceedOptions = {
  /** Absolute self-service link put in the event description, when known. */
  selfServiceUrl?: string;
  meet: MeetWait;
};

export type ProceedOutcome =
  | { outcome: "confirmed" }
  | { outcome: "pending" }
  | { outcome: "cancelled" }
  | { outcome: "superseded" };

/** The pre-move snapshot plus the target an in-flight reschedule carries. */
export type MovePrevious = {
  startAt: string;
  endAt: string;
  status: "pending" | "confirmed";
};

export type RescheduleOperation = {
  /** The operation's fence: every completion/revert must match it. */
  id: string;
  targetStartAt: string;
  targetEndAt: string;
  previous: MovePrevious;
  /** The exact `pendingOperationData` string stored with the claim. */
  data: string;
};

/**
 * Google Calendar event ids allow base32hex characters (lowercase `a`–`v`
 * and digits), 5–1024 characters. A uuid without hyphens is 32 lowercase
 * hexadecimal characters, which qualifies.
 */
export function googleEventIdForAppointment(appointmentId: string): string {
  return appointmentId.replaceAll("-", "");
}

/**
 * The Meet conference request id. It stays identical across retries of the
 * same appointment so Google resolves the same conference instead of
 * creating a second one.
 */
export function conferenceRequestIdForAppointment(
  appointmentId: string,
): string {
  return appointmentId.replaceAll("-", "");
}

function eventDescription(
  state: AppointmentLifecycleState,
  selfServiceUrl: string | undefined,
): string {
  const summary = `${state.typeTitle} booked through the website chat.`;
  return selfServiceUrl
    ? `${summary}\n\nReschedule or cancel any time: ${selfServiceUrl}`
    : summary;
}

// ---------------------------------------------------------------------------
// Event slot classification (reconcile before complete/revert)

export type EventSlotState = "target" | "previous" | "divergent" | "unknown";

/**
 * Where the Calendar event currently sits, compared by instants (offsets
 * and fractional seconds name the same moment). `divergent` means a third
 * time: a remote change this operation must not overwrite. `unknown` means
 * the response carried no times.
 */
export function classifyEventSlot(
  event: { start: string | null; end: string | null },
  target: { startAt: string; endAt: string },
  previous: { startAt: string; endAt: string },
): EventSlotState {
  if (!event.start || !event.end) return "unknown";
  let start: Temporal.Instant;
  let end: Temporal.Instant;
  try {
    start = Temporal.Instant.from(event.start);
    end = Temporal.Instant.from(event.end);
  } catch {
    return "unknown";
  }
  const sameAs = (slot: { startAt: string; endAt: string }): boolean =>
    Temporal.Instant.from(slot.startAt).equals(start) &&
    Temporal.Instant.from(slot.endAt).equals(end);
  if (sameAs(target)) return "target";
  if (sameAs(previous)) return "previous";
  return "divergent";
}

// ---------------------------------------------------------------------------
// Pending recovery planning

export type RecoveryPlan = "reconcile" | "recheck-availability" | "conflict";

/**
 * What a pending booking's recovery must do before touching Calendar again.
 * A known or stored event id means the deterministic event exists (or may):
 * reconcile it instead of creating another. With no event anywhere, free/busy
 * must be honored again before any creation — an external event may have
 * taken the slot since. A cancellation that owns the appointment conflicts:
 * settlement must never resume (or re-confirm) over it.
 */
export function planPendingRecovery(input: {
  googleEventId: string | null;
  /** Whether the deterministic Calendar event exists; `null` = unknown. */
  deterministicEventExists: boolean | null;
  /** The in-flight operation on the appointment, if any. */
  pendingOperation: AppointmentOperation | null;
}): RecoveryPlan {
  if (input.pendingOperation === "cancel") return "conflict";
  return input.googleEventId !== null || input.deterministicEventExists === true
    ? "reconcile"
    : "recheck-availability";
}

// ---------------------------------------------------------------------------
// Settling a pending booking

/** Gets or creates the remote event and stores its id. `null` means a newer
 * operation claimed the appointment mid-settle. */
async function ensureCalendarEvent(
  client: AppointmentEventClient,
  persistence: AppointmentPersistence,
  state: AppointmentLifecycleState,
  operation: AppointmentOperation,
): Promise<{
  event: GoogleCalendarEvent;
  state: AppointmentLifecycleState;
} | null> {
  if (state.googleEventId) {
    return { event: await client.getEvent(state.googleEventId), state };
  }
  const eventId = googleEventIdForAppointment(state.id);
  let event: GoogleCalendarEvent;
  try {
    event = await client.createEvent({
      id: eventId,
      summary: state.typeTitle,
      description: `${state.typeTitle} booked through the website chat.`,
      location: state.location,
      start: { dateTime: state.startAt },
      end: { dateTime: state.endAt },
      conferenceRequestId: state.needsMeet
        ? conferenceRequestIdForAppointment(state.id)
        : null,
    });
  } catch (error) {
    if (!(error instanceof GoogleCalendarApiError) || error.status !== 409) {
      throw error;
    }
    // A previous attempt created the event but its result was lost:
    // reconcile the existing event instead of making a second one.
    event = await client.getEvent(eventId);
  }
  if (!(await persistence.saveEventId(state.id, event.id, operation))) {
    return null;
  }
  return { event, state: { ...state, googleEventId: event.id } };
}

/** Polls for a Meet conference when one is needed; in-person meetings have no
 * conference and return immediately. */
async function waitForMeetConference(
  client: AppointmentEventClient,
  state: AppointmentLifecycleState,
  event: GoogleCalendarEvent,
  options: ProceedOptions,
): Promise<{
  event: GoogleCalendarEvent;
  meetLink: string | null;
  conferenceFailed: boolean;
}> {
  let meetLink = event.meetLink;
  let conferenceFailed = event.conferenceStatus === "failure";
  if (!state.needsMeet) return { event, meetLink, conferenceFailed };
  for (
    let attempt = 0;
    !meetLink && !conferenceFailed && attempt < options.meet.attempts;
    attempt += 1
  ) {
    await options.meet.delay?.(options.meet.delayMs);
    event = await client.getEvent(state.googleEventId!);
    meetLink = event.meetLink;
    conferenceFailed = event.conferenceStatus === "failure";
  }
  return { event, meetLink, conferenceFailed };
}

/** The Meet conference never settled: clean up and give the slot back when it
 * failed for good, otherwise keep the reservation pending while it builds. */
async function handleUnsettledMeet(
  client: AppointmentEventClient,
  persistence: AppointmentPersistence,
  state: AppointmentLifecycleState,
  operation: AppointmentOperation,
  event: GoogleCalendarEvent,
  conferenceFailed: boolean,
): Promise<ProceedOutcome> {
  if (!conferenceFailed) return { outcome: "pending" };
  // The conference failed for good: clean the event up, and only once
  // that is confirmed give the slot up by cancelling the reservation.
  await client.deleteEvent(event.id, event.etag);
  const applied = await persistence.cancel(state.id, operation);
  return applied ? { outcome: "cancelled" } : { outcome: "superseded" };
}

/** Invites the visitor and confirms. A real Meet link is recorded before a
 * failed guest patch rethrows so a retry can't lose it. */
async function inviteAndConfirm(
  client: AppointmentEventClient,
  persistence: AppointmentPersistence,
  state: AppointmentLifecycleState,
  operation: AppointmentOperation,
  event: GoogleCalendarEvent,
  meetLink: string | null,
  options: ProceedOptions,
): Promise<ProceedOutcome> {
  try {
    await client.patchEvent(
      event.id,
      {
        attendees: [
          { email: state.visitorEmail, displayName: state.visitorName },
        ],
        description: eventDescription(state, options.selfServiceUrl),
      },
      event.etag,
    );
  } catch (error) {
    // The Meet link is real; record it so a retry doesn't lose it, and
    // leave the appointment pending.
    await persistence.saveEventLink(state.id, event.id, meetLink, operation);
    throw error;
  }
  const applied = await persistence.confirm(
    state.id,
    event.id,
    meetLink,
    operation,
  );
  return applied ? { outcome: "confirmed" } : { outcome: "superseded" };
}

export async function proceedPendingAppointment(
  client: AppointmentEventClient,
  persistence: AppointmentPersistence,
  state: AppointmentLifecycleState,
  options: ProceedOptions,
): Promise<ProceedOutcome> {
  const operation = state.pendingOperation;
  const ensured = await ensureCalendarEvent(
    client,
    persistence,
    state,
    operation,
  );
  if (!ensured) {
    // A newer operation claimed the appointment mid-settle.
    return { outcome: "superseded" };
  }
  state = ensured.state;
  // Meet creation is asynchronous; poll a bounded number of times.
  const settled = await waitForMeetConference(
    client,
    state,
    ensured.event,
    options,
  );
  if (state.needsMeet && !settled.meetLink) {
    return handleUnsettledMeet(
      client,
      persistence,
      state,
      operation,
      settled.event,
      settled.conferenceFailed,
    );
  }
  return inviteAndConfirm(
    client,
    persistence,
    state,
    operation,
    settled.event,
    settled.meetLink,
    options,
  );
}

// ---------------------------------------------------------------------------
// Cancel with a conditional delete

/**
 * Cancels the remote event first — by the stored event id, or by the
 * deterministic id when the creation result was lost — and only a confirmed
 * delete or a confirmed missing event lets the reservation go. Remote reads
 * and deletes are conditional: a stale ETag (412) or an uncertain outcome
 * keeps `pendingOperation: cancel` and rethrows; nothing marks the
 * appointment cancelled while a Google event may remain. Returns whether
 * the guarded cancel was applied.
 */
export async function cancelAppointmentEvent(
  client: AppointmentEventClient,
  persistence: AppointmentPersistence,
  state: AppointmentLifecycleState,
): Promise<boolean> {
  const eventId = state.googleEventId ?? googleEventIdForAppointment(state.id);
  let event: GoogleCalendarEvent;
  try {
    event = await client.getEvent(eventId);
  } catch (error) {
    if (error instanceof GoogleCalendarApiError && error.status === 404) {
      // The event is gone (or never existed): the missing event is confirmed.
      return persistence.cancel(state.id, state.pendingOperation);
    }
    throw error;
  }
  try {
    await client.deleteEvent(eventId, event.etag);
  } catch (error) {
    if (
      error instanceof GoogleCalendarApiError &&
      (error.status === 404 || error.status === 410)
    ) {
      // Gone despite the stale ETag or a race: confirmed.
      return persistence.cancel(state.id, state.pendingOperation);
    }
    // Stale ETag (412) and everything else: the delete didn't confirm.
    // The pending-cancel state stays; a retry reconciles.
    throw error;
  }
  return persistence.cancel(state.id, state.pendingOperation);
}

// ---------------------------------------------------------------------------
// Reschedule with conditional, target-fenced moves

export type MoveOutcome = { remote: "moved" | "skipped"; applied: boolean };

/**
 * Moves the remote event to the operation's target and completes guarded.
 * The Calendar event is read first and classified against the target and
 * the pre-move snapshot:
 * - already at the target → complete (a prior attempt's PATCH may have
 *   landed despite an error response);
 * - divergent (a third time) → the operation stays pending and writes
 *   nothing: a remote change must not be overwritten;
 * - at the previous slot → `PATCH` with `If-Match`; on any failure the
 *   event is reread and only a target state completes — anything else keeps
 *   the operation pending and blocking (a timed-out request may still
 *   commit after the reread, so there is no rollback; a same-target retry
 *   converges with a fresh ETag, and a divergent third-party time is never
 *   overwritten).
 * `applied` is `false` when a newer operation claimed the appointment
 * mid-move (the fence in `pendingOperationData` no longer matches).
 */
export async function moveAppointmentEvent(
  client: AppointmentEventClient,
  persistence: AppointmentPersistence,
  state: AppointmentLifecycleState,
  operation: RescheduleOperation,
): Promise<MoveOutcome> {
  const complete = (): Promise<boolean> =>
    persistence.completeMove(
      state.id,
      operation.targetStartAt,
      operation.targetEndAt,
      state.status,
      state.pendingOperation,
      operation.data,
    );
  if (!state.googleEventId) {
    // The event never existed remotely; the move is local only.
    const applied = await complete();
    return { remote: "skipped", applied };
  }
  const event = await client.getEvent(state.googleEventId);
  const slotState = classifyEventSlot(
    event,
    { startAt: operation.targetStartAt, endAt: operation.targetEndAt },
    operation.previous,
  );
  if (slotState === "target") {
    const applied = await complete();
    return { remote: "moved", applied };
  }
  if (slotState !== "previous") {
    // Divergent or unknown: the remote change wins; the operation stays
    // pending and retryable.
    throw new Error(
      "The Calendar event changed outside this booking. The move stays pending — try again.",
    );
  }
  try {
    await client.patchEvent(
      state.googleEventId,
      {
        start: { dateTime: operation.targetStartAt },
        end: { dateTime: operation.targetEndAt },
      },
      event.etag,
    );
  } catch (error) {
    // Reconcile before completing: reread the event. A timed-out request
    // may still commit after this read, so anything other than the target
    // — the old slot included — keeps the operation pending and blocking.
    // No rollback: a same-target retry fetches a fresh ETag and converges,
    // and a divergent third-party time is never overwritten.
    let reread: GoogleCalendarEvent;
    try {
      reread = await client.getEvent(state.googleEventId);
    } catch {
      // Uncertain: keep the operation pending.
      throw error;
    }
    const rereadState = classifyEventSlot(
      reread,
      {
        startAt: operation.targetStartAt,
        endAt: operation.targetEndAt,
      },
      operation.previous,
    );
    if (rereadState === "target") {
      const applied = await complete();
      return { remote: "moved", applied };
    }
    throw error;
  }
  const applied = await complete();
  return { remote: "moved", applied };
}

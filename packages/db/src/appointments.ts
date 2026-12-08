import { and } from "@prisma/orm-postgres/orm-client";
import { Temporal } from "temporal-polyfill";
import { getDb, type Db } from "./client";
import { getOrCreateAppointmentConfig } from "./appointment-config";

type Instant = Temporal.Instant;

export type AppointmentStatusValue = "pending" | "confirmed" | "cancelled";
export type AppointmentOperationValue = "book" | "reschedule" | "cancel";

/**
 * An appointment as stored. The type title and duration are snapshots taken
 * at booking time, so they survive type edits and removal. Never expose
 * `selfServiceTokenHash` through an API projection.
 */
export type AppointmentRecord = {
  id: string;
  workspaceId: string;
  conversationId: string | null;
  typeId: string | null;
  typeTitle: string;
  typeDurationMinutes: number;
  visitorName: string;
  visitorEmail: string;
  notes: string | null;
  internalNotes: string | null;
  contactId: string | null;
  opportunityId: string | null;
  meetingType: "remote" | "in-place";
  location: string | null;
  startAt: string;
  endAt: string;
  status: AppointmentStatusValue;
  googleEventId: string | null;
  googleMeetLink: string | null;
  /** Provider calendar holding the event; `null` is the legacy primary calendar. */
  calendarExternalId: string | null;
  /** The one in-flight lifecycle operation, or `null`. */
  pendingOperation: AppointmentOperationValue | null;
  /** JSON snapshot of the pre-operation state; only a reschedule uses it. */
  pendingOperationData: string | null;
  createdAt: string;
};

const appointmentFields = [
  "id",
  "workspaceId",
  "conversationId",
  "typeId",
  "typeTitle",
  "typeDurationMinutes",
  "visitorName",
  "visitorEmail",
  "notes",
  "internalNotes",
  "contactId",
  "opportunityId",
  "meetingType",
  "location",
  "startAt",
  "endAt",
  "status",
  "googleEventId",
  "googleMeetLink",
  "calendarExternalId",
  "pendingOperation",
  "pendingOperationData",
  "createdAt",
] as const;

type AppointmentRow = {
  id: string;
  workspaceId: string;
  conversationId: string | null;
  typeId: string | null;
  typeTitle: string;
  typeDurationMinutes: number;
  visitorName: string;
  visitorEmail: string;
  notes: string | null;
  internalNotes: string | null;
  contactId: string | null;
  opportunityId: string | null;
  meetingType: string;
  location: string | null;
  startAt: { toString(): string };
  endAt: { toString(): string };
  status: AppointmentStatusValue;
  googleEventId: string | null;
  googleMeetLink: string | null;
  calendarExternalId: string | null;
  pendingOperation: AppointmentOperationValue | null;
  pendingOperationData: string | null;
  createdAt: { toString(): string };
};

function toRecord(row: AppointmentRow): AppointmentRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    conversationId: row.conversationId,
    typeId: row.typeId,
    typeTitle: row.typeTitle,
    typeDurationMinutes: row.typeDurationMinutes,
    visitorName: row.visitorName,
    visitorEmail: row.visitorEmail,
    notes: row.notes,
    internalNotes: row.internalNotes,
    contactId: row.contactId,
    opportunityId: row.opportunityId,
    meetingType: row.meetingType === "in-place" ? "in-place" : "remote",
    location: row.location,
    startAt: row.startAt.toString(),
    endAt: row.endAt.toString(),
    status: row.status,
    googleEventId: row.googleEventId,
    googleMeetLink: row.googleMeetLink,
    calendarExternalId: row.calendarExternalId,
    pendingOperation: row.pendingOperation,
    pendingOperationData: row.pendingOperationData,
    createdAt: row.createdAt.toString(),
  };
}

/** `null` when the workspace has no such appointment. */
export async function getAppointment(
  workspaceId: string,
  id: string,
): Promise<AppointmentRecord | null> {
  const row = await getDb()
    .orm.public.Appointment.select(...appointmentFields)
    .where({ id, workspaceId })
    .first();
  return row ? toRecord(row) : null;
}

export async function getAppointmentForBookingRetry(
  workspaceId: string,
  id: string,
) {
  const row = await getDb()
    .orm.public.Appointment.select(...appointmentFields, "selfServiceTokenHash")
    .where({ id, workspaceId })
    .first();
  return row
    ? { ...toRecord(row), selfServiceTokenHash: row.selfServiceTokenHash }
    : null;
}

/**
 * Appointments between the two instants (inclusive), oldest first. Used by
 * the dashboard's list and by availability, which filters cancelled ones out.
 */
export async function listAppointmentsBetween(
  workspaceId: string,
  from: Temporal.Instant,
  to: Temporal.Instant,
): Promise<AppointmentRecord[]> {
  const rows = await getDb()
    .orm.public.Appointment.select(...appointmentFields)
    .where((a) =>
      and(
        a.workspaceId.eq(workspaceId),
        a.startAt.gte(from),
        a.startAt.lte(to),
      ),
    )
    .orderBy((a) => a.startAt.asc())
    .all();
  return rows.map(toRecord);
}

/**
 * Every appointment starting at or after `from`, oldest first: the
 * dashboard's upcoming list. All statuses are included so a cancelled or
 * still-settling booking stays visible to the owner.
 */
export async function listUpcomingAppointments(
  workspaceId: string,
  from: Instant,
): Promise<AppointmentRecord[]> {
  const rows = await getDb()
    .orm.public.Appointment.select(...appointmentFields)
    .where((a) => and(a.workspaceId.eq(workspaceId), a.startAt.gte(from)))
    .orderBy((a) => a.startAt.asc())
    .all();
  return rows.map(toRecord);
}

/**
 * Every appointment starting before `before`, newest first: the dashboard's
 * past list. All statuses are included, cancelled ones too.
 */
export async function listPastAppointments(
  workspaceId: string,
  before: Instant,
): Promise<AppointmentRecord[]> {
  const rows = await getDb()
    .orm.public.Appointment.select(...appointmentFields)
    .where((a) => and(a.workspaceId.eq(workspaceId), a.startAt.lt(before)))
    .orderBy((a) => a.startAt.desc())
    .all();
  return rows.map(toRecord);
}

/**
 * Non-cancelled appointments that overlap `[from, to)`, the ones a new
 * booking would collide with. The booking lifecycle reserves slots in a
 * transaction on top of this query (Task 3).
 */
export async function listBlockingAppointments(
  workspaceId: string,
  from: Temporal.Instant,
  to: Temporal.Instant,
): Promise<AppointmentRecord[]> {
  const rows = await getDb()
    .orm.public.Appointment.select(...appointmentFields)
    .where((a) =>
      and(
        a.workspaceId.eq(workspaceId),
        a.status.neq("cancelled"),
        a.endAt.gt(from),
        a.startAt.lt(to),
      ),
    )
    .orderBy((a) => a.startAt.asc())
    .all();
  return rows.map(toRecord);
}

/**
 * Finds an appointment by the SHA-256 of its self-service token, scoped to
 * the workspace the verified token claims (`selfServiceTokenClaimsSchema`:
 * `wid`), so a token for another workspace can never match. Callers verify
 * the token's signature and audience first, then must also confirm the row's
 * `id` equals the claims' `sub` before serving it. `null` for an unknown
 * hash, a foreign workspace, or an invalid token.
 */
export async function findAppointmentByTokenHash(
  workspaceId: string,
  tokenHash: string,
): Promise<(AppointmentRecord & { selfServiceTokenHash: string }) | null> {
  const row = await getDb()
    .orm.public.Appointment.select(...appointmentFields, "selfServiceTokenHash")
    .where({ selfServiceTokenHash: tokenHash, workspaceId })
    .first();
  return row ? { ...toRecord(row), selfServiceTokenHash: tokenHash } : null;
}

// ---------------------------------------------------------------------------
// Reservation (the booking lifecycle's atomic slot check)

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type AppointmentInsert = {
  /** Explicit id when the caller derives other identifiers from it first. */
  id?: string;
  workspaceId: string;
  conversationId: string | null;
  /** Provider calendar the event is created on; omit for the legacy primary. */
  calendarExternalId?: string | null;
  typeId: string | null;
  typeTitle: string;
  typeDurationMinutes: number;
  visitorName: string;
  visitorEmail: string;
  notes?: string | null;
  internalNotes?: string | null;
  contactId?: string | null;
  opportunityId?: string | null;
  meetingType?: "remote" | "in-place";
  location?: string | null;
  startAt: Instant;
  endAt: Instant;
  selfServiceTokenHash: string;
  /** Pinned creation time: the self-service token's `iat` derives from it. */
  createdAt?: Instant;
};

export type AppointmentUpdate = {
  status?: AppointmentStatusValue;
  googleEventId?: string | null;
  googleMeetLink?: string | null;
  selfServiceTokenHash?: string;
  startAt?: Instant;
  endAt?: Instant;
  pendingOperation?: AppointmentOperationValue | null;
  pendingOperationData?: string | null;
};

/**
 * Locks the workspace's single appointment-config row for the transaction's
 * duration, so every concurrent reservation of this workspace serializes
 * here. The row is created (with defaults) beforehand; it is never deleted.
 */
async function lockAppointmentConfig(
  tx: Tx,
  workspaceId: string,
): Promise<void> {
  const plan = getDb().raw
    .sql`SELECT workspace_id FROM appointment_configs WHERE workspace_id = ${workspaceId}::uuid FOR UPDATE`
    .returnsRow({ workspace_id: "pg/uuid@1" })
    .build();
  const [row] = await tx.query(plan);
  if (!row) throw new Error("The workspace's appointment config row is gone.");
}

/**
 * Counts non-cancelled appointments overlapping the half-open `[startAt,
 * endAt)` window, optionally ignoring one appointment (a reschedule moving
 * itself). Runs on the locked transaction.
 */
async function countOverlappingAppointments(
  tx: Tx,
  workspaceId: string,
  slot: { startAt: Instant; endAt: Instant },
  excludeId?: string,
): Promise<number> {
  const ignoreId = excludeId ?? "00000000-0000-0000-0000-000000000000";
  const plan = getDb().raw
    .sql`SELECT count(*)::int AS n FROM appointments WHERE workspace_id = ${workspaceId}::uuid AND status <> 'cancelled' AND id <> ${ignoreId}::uuid AND end_at > ${slot.startAt.toString()}::timestamptz AND start_at < ${slot.endAt.toString()}::timestamptz`
    .returnsRow({ n: "pg/int4@1" })
    .build();
  const [row] = await tx.query(plan);
  return row ? row.n : 0;
}

/**
 * Atomically reserves a slot for a new pending appointment: inside one short
 * transaction the workspace's config row is locked, overlapping bookings are
 * re-checked, and the pending appointment is inserted. Returns `null` when
 * an overlapping booking holds the slot. No network calls happen inside.
 */
export async function reserveAppointment(
  input: AppointmentInsert,
): Promise<AppointmentRecord | null> {
  const db = getDb();
  // The lock targets the config row; make sure it exists before the
  // transaction opens (it is created lazily with defaults).
  await getOrCreateAppointmentConfig(input.workspaceId);
  return db.transaction(async (tx) => {
    await lockAppointmentConfig(tx, input.workspaceId);
    if (
      input.id &&
      (await tx.orm.public.Appointment.select("id")
        .where({ id: input.id, workspaceId: input.workspaceId })
        .first())
    )
      return null;
    const conflicts = await countOverlappingAppointments(
      tx,
      input.workspaceId,
      {
        startAt: input.startAt,
        endAt: input.endAt,
      },
    );
    if (conflicts > 0) return null;
    const row = await tx.orm.public.Appointment.select(
      ...appointmentFields,
    ).create({
      ...(input.id ? { id: input.id } : {}),
      workspaceId: input.workspaceId,
      conversationId: input.conversationId,
      typeId: input.typeId,
      typeTitle: input.typeTitle,
      typeDurationMinutes: input.typeDurationMinutes,
      visitorName: input.visitorName,
      visitorEmail: input.visitorEmail,
      notes: input.notes ?? null,
      internalNotes: input.internalNotes ?? null,
      contactId: input.contactId ?? null,
      opportunityId: input.opportunityId ?? null,
      meetingType: input.meetingType ?? "remote",
      location: input.location ?? null,
      startAt: input.startAt,
      endAt: input.endAt,
      status: "pending",
      selfServiceTokenHash: input.selfServiceTokenHash,
      calendarExternalId: input.calendarExternalId ?? null,
      pendingOperation: "book",
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    });
    return toRecord(row);
  });
}

/**
 * Moves a confirmed, unclaimed appointment to a new slot under the same
 * lock: overlapping bookings are re-checked (the appointment itself
 * excluded) before the row is updated, and the reschedule operation's fence
 * (id, target, snapshot JSON) is written verbatim in the same transaction,
 * so a remote failure can revert from it. Requires `status = 'confirmed'`
 * and `pendingOperation IS NULL`: a cancelled row is never mutated, and a
 * booking still settling can not transition into a reschedule. Returns
 * `null` when another booking holds the new slot or the row doesn't
 * qualify (nothing is written).
 */
/**
 * Moves a confirmed, unclaimed appointment to a new slot under the same
 * lock: overlapping bookings are re-checked (the appointment itself
 * excluded) before the row is updated, and the reschedule operation's fence
 * (id, target, snapshot JSON) is written verbatim in the same transaction.
 * Requires `status = 'confirmed'` and `pendingOperation IS NULL`, and is a
 * compare-and-set against the previous slot the caller read: a delayed
 * request whose snapshot no longer matches (an earlier request completed
 * and moved the row) writes nothing. Returns `null` on any mismatch
 * (nothing is written).
 */
export async function moveAppointmentSlot(
  workspaceId: string,
  id: string,
  slot: { startAt: Instant; endAt: Instant },
  operationData: string,
  expectedPrevious: { startAt: Instant; endAt: Instant },
): Promise<AppointmentRecord | null> {
  const db = getDb();
  await getOrCreateAppointmentConfig(workspaceId);
  return db.transaction(async (tx) => {
    await lockAppointmentConfig(tx, workspaceId);
    const conflicts = await countOverlappingAppointments(
      tx,
      workspaceId,
      { startAt: slot.startAt, endAt: slot.endAt },
      id,
    );
    if (conflicts > 0) return null;
    const row = await tx.orm.public.Appointment.select(...appointmentFields)
      .where((a) =>
        and(
          a.id.eq(id),
          a.workspaceId.eq(workspaceId),
          a.status.eq("confirmed"),
          a.pendingOperation.isNull(),
          a.startAt.eq(expectedPrevious.startAt),
          a.endAt.eq(expectedPrevious.endAt),
        ),
      )
      .update({
        startAt: slot.startAt,
        endAt: slot.endAt,
        pendingOperation: "reschedule",
        pendingOperationData: operationData,
      });
    return row ? toRecord(row) : null;
  });
}

/**
 * A guarded patch of one appointment: status, Google event fields, the
 * self-service token hash, the times, or the pending operation. Only
 * provided fields change. With a `guard`, the update applies only while the
 * given operation still owns the appointment — a stale completion (a newer
 * cancel or reschedule claimed it) writes nothing and returns `null`. The
 * guard can additionally pin the row's current `startAt` (so a racing move
 * of the same appointment can't be completed over) and the exact operation
 * record in `pendingOperationData` (the operation-id fence).
 */
export async function updateAppointment(
  workspaceId: string,
  id: string,
  update: AppointmentUpdate,
  guard?: {
    pendingOperation: AppointmentOperationValue;
    startAt?: Instant;
    pendingOperationData?: string;
  },
): Promise<AppointmentRecord | null> {
  const row = await getDb()
    .orm.public.Appointment.select(...appointmentFields)
    .where({
      id,
      workspaceId,
      ...(guard ? { pendingOperation: guard.pendingOperation } : {}),
      ...(guard?.startAt ? { startAt: guard.startAt } : {}),
      ...(guard?.pendingOperationData !== undefined
        ? { pendingOperationData: guard.pendingOperationData }
        : {}),
    })
    .update(update);
  return row ? toRecord(row) : null;
}

/**
 * Claims the appointment for one lifecycle operation: a conditional update
 * that succeeds only when no disallowed operation is already in flight and
 * the appointment isn't cancelled. `null` when the claim is lost.
 */
export async function claimAppointmentOperation(
  workspaceId: string,
  id: string,
  operation: AppointmentOperationValue,
  from: readonly (AppointmentOperationValue | null)[],
): Promise<AppointmentRecord | null> {
  const db = getDb();
  const allowedFrom = from.filter(Boolean).join(",");
  const plan = db.raw
    .sql`UPDATE appointments SET pending_operation = ${operation}, pending_operation_data = NULL WHERE id = ${id}::uuid AND workspace_id = ${workspaceId}::uuid AND status <> 'cancelled' AND (${operation} <> 'book' OR status = 'pending') AND (pending_operation IS NULL OR pending_operation = ANY(string_to_array(${allowedFrom}, ','))) RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const [claimed] = await db.runtime().query(plan);
  if (!claimed) return null;
  const row = await db.orm.public.Appointment.select(...appointmentFields)
    .where({ id, workspaceId })
    .first();
  return row ? toRecord(row) : null;
}

/**
 * A non-cancelled appointment (pending or confirmed) that is the same
 * visitor's duplicate booking attempt: same conversation, type, slot, and
 * contact details. The token hash comes back so the caller can verify a
 * regenerated token matches what was issued.
 */
export async function findDuplicateBookingAppointment(
  workspaceId: string,
  conversationId: string,
  typeId: string,
  startAt: Instant,
  visitorName: string,
  visitorEmail: string,
): Promise<(AppointmentRecord & { selfServiceTokenHash: string }) | null> {
  const row = await getDb()
    .orm.public.Appointment.select(...appointmentFields, "selfServiceTokenHash")
    .where((a) =>
      and(
        a.workspaceId.eq(workspaceId),
        a.conversationId.eq(conversationId),
        a.typeId.eq(typeId),
        a.startAt.eq(startAt),
        a.status.neq("cancelled"),
        a.status.in(["pending", "confirmed"]),
        a.visitorName.eq(visitorName),
        a.visitorEmail.eq(visitorEmail),
      ),
    )
    .first();
  return row
    ? { ...toRecord(row), selfServiceTokenHash: row.selfServiceTokenHash }
    : null;
}

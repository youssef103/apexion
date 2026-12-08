import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";

/** An appointment type as stored; archived types keep their row. */
export type AppointmentTypeRecord = {
  id: string;
  workspaceId: string;
  title: string;
  durationMinutes: number;
  meetingType: "remote" | "in-place";
  location: string | null;
  /** The workspace calendar this type books into; null uses the default. */
  calendarId: string | null;
  archivedAt: string | null;
  createdAt: string;
};

export type AppointmentTypeSave = {
  title: string;
  durationMinutes: number;
  meetingType?: "remote" | "in-place";
  location?: string | null;
  /** Omit to leave unchanged; null goes back to the default calendar. */
  calendarId?: string | null;
};

const typeFields = [
  "id",
  "workspaceId",
  "title",
  "durationMinutes",
  "meetingType",
  "location",
  "calendarId",
  "archivedAt",
  "createdAt",
] as const;

type TypeRow = {
  id: string;
  workspaceId: string;
  title: string;
  durationMinutes: number;
  meetingType: string;
  location: string | null;
  calendarId: string | null;
  archivedAt: { toString(): string } | null;
  createdAt: { toString(): string };
};

function toRecord(row: TypeRow): AppointmentTypeRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    title: row.title,
    durationMinutes: row.durationMinutes,
    meetingType: row.meetingType === "in-place" ? "in-place" : "remote",
    location: row.location,
    calendarId: row.calendarId,
    archivedAt: row.archivedAt ? row.archivedAt.toString() : null,
    createdAt: row.createdAt.toString(),
  };
}

/** Every type, archived ones included, oldest first. */
export async function listAppointmentTypes(
  workspaceId: string,
): Promise<AppointmentTypeRecord[]> {
  const rows = await getDb()
    .orm.public.AppointmentType.select(...typeFields)
    .where({ workspaceId })
    .orderBy((t) => t.createdAt.asc())
    .all();
  return rows.map(toRecord);
}

/** `null` when the workspace has no such type. */
export async function getAppointmentType(
  workspaceId: string,
  id: string,
): Promise<AppointmentTypeRecord | null> {
  const row = await getDb()
    .orm.public.AppointmentType.select(...typeFields)
    .where({ id, workspaceId })
    .first();
  return row ? toRecord(row) : null;
}

/**
 * Only bookable (not archived) types may be edited; editing never touches
 * appointments, which keep the title and duration they were booked with.
 */
export async function updateAppointmentType(
  workspaceId: string,
  id: string,
  input: AppointmentTypeSave,
): Promise<AppointmentTypeRecord | null> {
  const row = await getDb()
    .orm.public.AppointmentType.select(...typeFields)
    .where({ id, workspaceId, archivedAt: null })
    .update({
      title: input.title,
      durationMinutes: input.durationMinutes,
      meetingType: input.meetingType ?? undefined,
      location: input.location ?? undefined,
      calendarId: input.calendarId,
    });
  return row ? toRecord(row) : null;
}

/** `null` when the type doesn't exist or was archived already. */
export async function archiveAppointmentType(
  workspaceId: string,
  id: string,
  at: Temporal.Instant,
): Promise<AppointmentTypeRecord | null> {
  const row = await getDb()
    .orm.public.AppointmentType.select(...typeFields)
    .where({ id, workspaceId, archivedAt: null })
    .update({ archivedAt: at });
  return row ? toRecord(row) : null;
}

export async function createAppointmentType(
  workspaceId: string,
  input: AppointmentTypeSave,
): Promise<AppointmentTypeRecord> {
  const row = await getDb()
    .orm.public.AppointmentType.select(...typeFields)
    .create({
      workspaceId,
      title: input.title,
      durationMinutes: input.durationMinutes,
      meetingType: input.meetingType ?? "remote",
      location: input.location ?? null,
      calendarId: input.calendarId ?? null,
    });
  return toRecord(row);
}

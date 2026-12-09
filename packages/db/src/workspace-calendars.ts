import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

export type WorkspaceCalendarProviderValue =
  "google" | "microsoft" | "icloud" | "ics";

export type WorkspaceCalendarRecord = {
  id: string;
  workspaceId: string;
  provider: WorkspaceCalendarProviderValue;
  /** The provider's own calendar id. */
  externalId: string;
  name: string;
  color: string;
  timezone: string | null;
  readOnly: boolean;
  showInSchedule: boolean;
  blocksBusy: boolean;
  /** The Microsoft, iCloud or link account this belongs to; null is Google. */
  connectionId: string | null;
  /** Mailbox that sends this calendar's booking emails; null is the workspace default. */
  mailboxId: string | null;
  /** Raw JSON; validate before use. Null uses the shared workspace schedule. */
  bookingSettings: unknown;
  isDefault: boolean;
};

export type WorkspaceCalendarInput = {
  provider: WorkspaceCalendarProviderValue;
  externalId: string;
  name: string;
  color: string;
  timezone: string | null;
  readOnly: boolean;
  showInSchedule: boolean;
  blocksBusy: boolean;
  connectionId?: string | null;
};

export type WorkspaceCalendarPatch = Partial<
  Pick<
    WorkspaceCalendarInput,
    "name" | "color" | "timezone" | "showInSchedule" | "blocksBusy"
  >
> & {
  /** A validated settings value, or null to go back to the shared schedule. */
  bookingSettings?: JsonValue | null;
  /** A mailbox of this workspace (checked by the caller), or null for the default. */
  mailboxId?: string | null;
};

const fields = [
  "id",
  "workspaceId",
  "provider",
  "externalId",
  "name",
  "color",
  "timezone",
  "readOnly",
  "showInSchedule",
  "blocksBusy",
  "connectionId",
  "mailboxId",
  "bookingSettings",
  "isDefault",
] as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listWorkspaceCalendars(
  workspaceId: string,
): Promise<WorkspaceCalendarRecord[]> {
  return getDb()
    .orm.public.WorkspaceCalendar.select(...fields)
    .where({ workspaceId })
    .orderBy([(c) => c.createdAt.asc(), (c) => c.id.asc()])
    .all();
}

export async function getWorkspaceCalendar(
  workspaceId: string,
  calendarId: string,
): Promise<WorkspaceCalendarRecord | null> {
  if (!UUID_PATTERN.test(calendarId)) return null;
  const row = await getDb()
    .orm.public.WorkspaceCalendar.select(...fields)
    .where({ id: calendarId, workspaceId })
    .first();
  return row ?? null;
}

/**
 * Adds a calendar. The first calendar of a workspace becomes the default.
 * Returns null when this provider calendar is already added.
 */
export async function addWorkspaceCalendar(
  workspaceId: string,
  input: WorkspaceCalendarInput,
): Promise<WorkspaceCalendarRecord | null> {
  const db = getDb();
  // The first calendar that can hold bookings becomes the default; a
  // read-only calendar never does.
  const existingDefault = await db.orm.public.WorkspaceCalendar.select("id")
    .where({ workspaceId, isDefault: true })
    .first();
  const create = (isDefault: boolean) =>
    db.orm.public.WorkspaceCalendar.select(...fields).create({
      workspaceId,
      ...input,
      isDefault,
    });
  try {
    return await create(existingDefault === null && !input.readOnly);
  } catch (error) {
    if (
      isUniqueViolation(
        error,
        "workspace_calendars_workspace_id_provider_external_id_key",
      )
    )
      return null;
    // A concurrent add took the default first: this one is a normal calendar.
    if (isUniqueViolation(error, "workspace_calendars_one_default_e7a02d0f")) {
      try {
        return await create(false);
      } catch (retry) {
        if (
          isUniqueViolation(
            retry,
            "workspace_calendars_workspace_id_provider_external_id_key",
          )
        )
          return null;
        throw retry;
      }
    }
    throw error;
  }
}

export async function updateWorkspaceCalendar(
  workspaceId: string,
  calendarId: string,
  patch: WorkspaceCalendarPatch,
): Promise<WorkspaceCalendarRecord | null> {
  if (!UUID_PATTERN.test(calendarId)) return null;
  const row = await getDb()
    .orm.public.WorkspaceCalendar.select(...fields)
    .where({ id: calendarId, workspaceId })
    .update(patch);
  return row ?? null;
}

/** Makes one calendar the default; every other calendar stops being it. */
export async function setDefaultWorkspaceCalendar(
  workspaceId: string,
  calendarId: string,
): Promise<boolean> {
  if (!UUID_PATTERN.test(calendarId)) return false;
  const db = getDb();
  const target = await getWorkspaceCalendar(workspaceId, calendarId);
  if (!target) return false;
  // One transaction: the partial unique index allows a single default per
  // workspace, so the old one is cleared before the new one is set.
  await db.transaction(async (tx) => {
    for (const calendar of await listWorkspaceCalendars(workspaceId)) {
      if (calendar.id !== calendarId && calendar.isDefault) {
        await tx.orm.public.WorkspaceCalendar.select("id")
          .where({ id: calendar.id, workspaceId })
          .update({ isDefault: false });
      }
    }
    await tx.orm.public.WorkspaceCalendar.select("id")
      .where({ id: calendarId, workspaceId })
      .update({ isDefault: true });
  });
  return true;
}

/**
 * Removes a calendar from the workspace (never from the provider). When it
 * was the default, the oldest remaining calendar takes over. Returns false
 * when the calendar isn't in this workspace.
 */
export async function removeWorkspaceCalendar(
  workspaceId: string,
  calendarId: string,
): Promise<boolean> {
  if (!UUID_PATTERN.test(calendarId)) return false;
  const target = await getWorkspaceCalendar(workspaceId, calendarId);
  if (!target) return false;
  const db = getDb();
  await db.orm.public.WorkspaceCalendar.select("id")
    .where({ id: calendarId, workspaceId })
    .delete();
  if (target.isDefault) {
    // Only a calendar that can take bookings may become the default.
    const next = await db.orm.public.WorkspaceCalendar.select("id")
      .where({ workspaceId, readOnly: false })
      .orderBy([(c) => c.createdAt.asc(), (c) => c.id.asc()])
      .first();
    if (next) {
      await db.orm.public.WorkspaceCalendar.select("id")
        .where({ id: next.id, workspaceId })
        .update({ isDefault: true });
    }
  }
  return true;
}

/**
 * Forgets every calendar of the workspace. Used when the provider account is
 * disconnected: the saved provider ids belong to that account and would make
 * free/busy lookups fail for whatever account is connected next.
 */
export async function clearWorkspaceCalendars(
  workspaceId: string,
  provider: WorkspaceCalendarProviderValue = "google",
): Promise<void> {
  await getDb()
    .orm.public.WorkspaceCalendar.select("id")
    .where({ workspaceId, provider })
    .delete();
  await ensureDefaultWorkspaceCalendar(workspaceId);
}

/**
 * After calendars disappear in bulk, the oldest calendar that can hold
 * bookings becomes the default again when none is left.
 */
export async function ensureDefaultWorkspaceCalendar(
  workspaceId: string,
): Promise<void> {
  const db = getDb();
  const defaults = (await listWorkspaceCalendars(workspaceId)).filter(
    (calendar) => calendar.isDefault,
  );
  if (defaults.length > 1) {
    // Keep the oldest default; a racing switch can briefly leave two.
    for (const extra of defaults.slice(1)) {
      await db.orm.public.WorkspaceCalendar.select("id")
        .where({ id: extra.id, workspaceId })
        .update({ isDefault: false });
    }
  }
  if (defaults.length > 0) return;
  const next = await db.orm.public.WorkspaceCalendar.select("id")
    .where({ workspaceId, readOnly: false })
    .orderBy([(c) => c.createdAt.asc(), (c) => c.id.asc()])
    .first();
  if (next) {
    await db.orm.public.WorkspaceCalendar.select("id")
      .where({ id: next.id, workspaceId })
      .update({ isDefault: true });
  }
}

/**
 * Upcoming appointments that still live on these provider calendars. A
 * calendar with any can't be removed: its events would be orphaned.
 */
export async function countUpcomingAppointmentsOnCalendars(
  workspaceId: string,
  externalIds: string[],
): Promise<number> {
  if (externalIds.length === 0) return 0;
  const now = Date.now();
  let count = 0;
  for (const externalId of externalIds) {
    const rows = await getDb()
      .orm.public.Appointment.select("id", "status", "startAt")
      .where({ workspaceId, calendarExternalId: externalId })
      .all();
    count += rows.filter(
      (row) =>
        row.status !== "cancelled" && Date.parse(row.startAt.toString()) > now,
    ).length;
  }
  return count;
}

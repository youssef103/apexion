import { and } from "@prisma/orm-postgres/orm-client";
import { Temporal } from "temporal-polyfill";
import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { getDb } from "./client";

export type CalendarWidgetModeValue = "floating" | "inline";
export type CalendarWidgetPositionValue = "bottom-left" | "bottom-right";
export type CalendarWidgetProviderValue = "google";

export type CalendarWidgetRecord = {
  id: string;
  workspaceId: string;
  name: string;
  mode: CalendarWidgetModeValue;
  position: CalendarWidgetPositionValue;
  color: string;
  provider: CalendarWidgetProviderValue;
  /** Null serves the workspace's own calendar. */
  calendarId: string | null;
  title: string | null;
  buttonLabel: string | null;
  confirmationMessage: string | null;
  /** Raw JSON; callers validate it against the shared features schema. */
  features: unknown;
  allowedDomains: string[];
  snippetInstalledAt: string | null;
};

export type CalendarWidgetUpdate = {
  mode: CalendarWidgetModeValue;
  position: CalendarWidgetPositionValue;
  color: string;
  provider: CalendarWidgetProviderValue;
  calendarId: string | null;
  title: string | null;
  buttonLabel: string | null;
  confirmationMessage: string | null;
  features: JsonValue;
  allowedDomains: string[];
};

const calendarWidgetFields = [
  "id",
  "workspaceId",
  "name",
  "mode",
  "position",
  "color",
  "provider",
  "calendarId",
  "title",
  "buttonLabel",
  "confirmationMessage",
  "features",
  "allowedDomains",
  "snippetInstalledAt",
] as const;

type CalendarWidgetRow = {
  id: string;
  workspaceId: string;
  name: string;
  mode: CalendarWidgetModeValue;
  position: CalendarWidgetPositionValue;
  color: string;
  provider: CalendarWidgetProviderValue;
  calendarId: string | null;
  title: string | null;
  buttonLabel: string | null;
  confirmationMessage: string | null;
  features: unknown;
  allowedDomains: readonly string[];
  snippetInstalledAt: { toString(): string } | null;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toRecord(row: CalendarWidgetRow): CalendarWidgetRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    mode: row.mode,
    position: row.position,
    color: row.color,
    provider: row.provider,
    calendarId: row.calendarId,
    title: row.title,
    buttonLabel: row.buttonLabel,
    confirmationMessage: row.confirmationMessage,
    features: row.features,
    allowedDomains: [...row.allowedDomains],
    snippetInstalledAt: row.snippetInstalledAt?.toString() ?? null,
  };
}

/** Starts with every feature on, matching the shared defaults. */
const DEFAULT_FEATURES: JsonValue = {
  typeStep: true,
  notes: true,
  meetingDetails: true,
  manageLink: true,
};

export async function listCalendarWidgets(
  workspaceId: string,
): Promise<CalendarWidgetRecord[]> {
  const rows = await getDb()
    .orm.public.CalendarWidget.select(...calendarWidgetFields)
    .where({ workspaceId })
    .orderBy([(w) => w.createdAt.asc(), (w) => w.id.asc()])
    .all();
  return rows.map(toRecord);
}

/** A widget always belongs to the workspace passed in; client ids are never trusted alone. */
export async function getCalendarWidget(
  workspaceId: string,
  widgetId: string,
): Promise<CalendarWidgetRecord | null> {
  if (!UUID_PATTERN.test(widgetId)) return null;
  const row = await getDb()
    .orm.public.CalendarWidget.select(...calendarWidgetFields)
    .where({ id: widgetId, workspaceId })
    .first();
  return row ? toRecord(row) : null;
}

/** Looks up a widget by its public id, for the unauthenticated embed. */
export async function getPublicCalendarWidget(
  widgetId: string,
): Promise<CalendarWidgetRecord | null> {
  if (!UUID_PATTERN.test(widgetId)) return null;
  const row = await getDb()
    .orm.public.CalendarWidget.select(...calendarWidgetFields)
    .where({ id: widgetId })
    .first();
  return row ? toRecord(row) : null;
}

export async function createCalendarWidget(
  workspaceId: string,
  name: string,
): Promise<CalendarWidgetRecord> {
  const row = await getDb()
    .orm.public.CalendarWidget.select(...calendarWidgetFields)
    .create({ workspaceId, name, features: DEFAULT_FEATURES });
  return toRecord(row);
}

export async function renameCalendarWidget(
  workspaceId: string,
  widgetId: string,
  name: string,
): Promise<CalendarWidgetRecord | null> {
  if (!UUID_PATTERN.test(widgetId)) return null;
  const row = await getDb()
    .orm.public.CalendarWidget.select(...calendarWidgetFields)
    .where({ id: widgetId, workspaceId })
    .update({ name });
  return row ? toRecord(row) : null;
}

export async function updateCalendarWidget(
  workspaceId: string,
  widgetId: string,
  settings: CalendarWidgetUpdate,
): Promise<CalendarWidgetRecord | null> {
  if (!UUID_PATTERN.test(widgetId)) return null;
  const row = await getDb()
    .orm.public.CalendarWidget.select(...calendarWidgetFields)
    .where({ id: widgetId, workspaceId })
    .update({
      mode: settings.mode,
      position: settings.position,
      color: settings.color,
      provider: settings.provider,
      calendarId: settings.calendarId,
      title: settings.title,
      buttonLabel: settings.buttonLabel,
      confirmationMessage: settings.confirmationMessage,
      features: settings.features,
      allowedDomains: settings.allowedDomains,
    });
  return row ? toRecord(row) : null;
}

/** Returns false when the widget isn't in this workspace. */
export async function deleteCalendarWidget(
  workspaceId: string,
  widgetId: string,
): Promise<boolean> {
  if (!UUID_PATTERN.test(widgetId)) return false;
  const db = getDb();
  const existing = await db.orm.public.CalendarWidget.select("id")
    .where({ id: widgetId, workspaceId })
    .first();
  if (!existing) return false;
  await db.orm.public.CalendarWidget.select("id")
    .where({ id: widgetId, workspaceId })
    .delete();
  return true;
}

/** Records the first time the embed loaded; a no-op once set, so it is race-safe. */
export async function markCalendarWidgetInstalled(
  widgetId: string,
): Promise<void> {
  if (!UUID_PATTERN.test(widgetId)) return;
  await getDb()
    .orm.public.CalendarWidget.select("id")
    .where((w) => and(w.id.eq(widgetId), w.snippetInstalledAt.isNull()))
    .update({ snippetInstalledAt: Temporal.Now.instant() });
}

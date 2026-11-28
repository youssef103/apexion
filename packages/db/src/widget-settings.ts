import { and } from "@prisma/orm-postgres/orm-client";
import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";

export type WidgetColorValue = string;
export type WidgetPositionValue = "bottom-left" | "bottom-right";

/** A widget's own settings, plus the workspace context the settings UI needs. */
export type WidgetSettingsRecord = {
  workspaceName: string;
  agentEnabled: boolean;
  agentAuto: boolean;
  /** Raw JSON; callers validate it against the shared business-hours schema. */
  businessHours: unknown;
  widgetId: string;
  widgetName: string;
  agentName: string | null;
  agentAvatarKey: string | null;
  color: WidgetColorValue;
  position: WidgetPositionValue;
  greeting: string | null;
  allowedDomains: string[];
  /** Empty means all workspace sources; otherwise the agent answers from these. */
  knowledgeSourceIds: string[];
  /** Empty means all knowledge bases in the workspace. */
  knowledgeBaseIds: string[];
  /** Raw JSON; callers validate it against the shared lead-capture schema. */
  leadCapture: unknown;
  snippetInstalledAt: string | null;
};

export type WidgetRecord = {
  id: string;
  workspaceId: string;
  name: string;
  agentName: string | null;
  agentAvatarKey: string | null;
  color: WidgetColorValue;
  position: WidgetPositionValue;
  greeting: string | null;
  allowedDomains: string[];
  /** Empty means all workspace sources; otherwise the agent answers from these. */
  knowledgeSourceIds: string[];
  knowledgeBaseIds: string[];
  /** Raw JSON; callers validate it against the shared lead-capture schema. */
  leadCapture: unknown;
  snippetInstalledAt: string | null;
};

export type WidgetSettingsUpdate = {
  agentName: string;
  color: WidgetColorValue;
  position: WidgetPositionValue;
  greeting: string;
  allowedDomains: string[];
  knowledgeSourceIds: string[];
  knowledgeBaseIds: string[];
  leadCapture: JsonValue;
};

/** Agent take-over settings; omitted fields keep their current value. */
/** Workspace-level agent settings, independent of any single widget. */
export type AgentContext = {
  workspaceName: string;
  agentEnabled: boolean;
  agentAuto: boolean;
  businessHours: unknown;
};

export async function getAgentContext(
  workspaceId: string,
): Promise<AgentContext | null> {
  const row = await getDb()
    .orm.public.Workspace.select(
      "name",
      "agentEnabled",
      "agentAuto",
      "businessHours",
    )
    .where({ id: workspaceId })
    .first();
  return row
    ? {
        workspaceName: row.name,
        agentEnabled: row.agentEnabled,
        agentAuto: row.agentAuto,
        businessHours: row.businessHours,
      }
    : null;
}

export type AgentActivationUpdate = {
  agentEnabled?: boolean;
  agentAuto?: boolean;
  /** Must be a validated business-hours value; `null` clears the schedule. */
  businessHours?: JsonValue | null;
};

const widgetFields = [
  "id",
  "workspaceId",
  "name",
  "agentName",
  "agentAvatarKey",
  "color",
  "position",
  "greeting",
  "allowedDomains",
  "knowledgeSourceIds",
  "knowledgeBaseIds",
  "leadCapture",
  "snippetInstalledAt",
] as const;

type WidgetRow = {
  id: string;
  workspaceId: string;
  name: string;
  agentName: string | null;
  agentAvatarKey: string | null;
  color: WidgetColorValue;
  position: WidgetPositionValue;
  greeting: string | null;
  allowedDomains: readonly string[];
  knowledgeSourceIds: readonly string[];
  knowledgeBaseIds: readonly string[];
  leadCapture: unknown;
  snippetInstalledAt: { toString(): string } | null;
};

function toWidgetRecord(row: WidgetRow): WidgetRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    agentName: row.agentName,
    agentAvatarKey: row.agentAvatarKey,
    color: row.color,
    position: row.position,
    greeting: row.greeting,
    allowedDomains: [...row.allowedDomains],
    knowledgeSourceIds: [...row.knowledgeSourceIds],
    knowledgeBaseIds: [...row.knowledgeBaseIds],
    leadCapture: row.leadCapture,
    snippetInstalledAt: row.snippetInstalledAt?.toString() ?? null,
  };
}

type SettingsRow = WidgetRow & {
  workspaceName: string;
  agentEnabled: boolean;
  agentAuto: boolean;
  businessHours: unknown;
};

function toSettingsRecord(row: SettingsRow): WidgetSettingsRecord {
  return {
    workspaceName: row.workspaceName,
    agentEnabled: row.agentEnabled,
    agentAuto: row.agentAuto,
    businessHours: row.businessHours,
    widgetId: row.id,
    widgetName: row.name,
    agentName: row.agentName,
    agentAvatarKey: row.agentAvatarKey,
    color: row.color,
    position: row.position,
    greeting: row.greeting,
    allowedDomains: [...row.allowedDomains],
    knowledgeSourceIds: [...row.knowledgeSourceIds],
    knowledgeBaseIds: [...row.knowledgeBaseIds],
    leadCapture: row.leadCapture,
    snippetInstalledAt: row.snippetInstalledAt?.toString() ?? null,
  };
}

/** A widget always belongs to the workspace passed in; ids from clients are never trusted alone. */
export async function getWidget(
  workspaceId: string,
  widgetId: string,
): Promise<WidgetRecord | null> {
  if (!UUID_PATTERN.test(widgetId)) return null;
  const row = await getDb()
    .orm.public.Widget.select(...widgetFields)
    .where({ id: widgetId, workspaceId })
    .first();
  return row ? toWidgetRecord(row) : null;
}

export async function listWidgets(
  workspaceId: string,
): Promise<WidgetRecord[]> {
  const rows = await getDb()
    .orm.public.Widget.select(...widgetFields)
    .where({ workspaceId })
    .orderBy([(w) => w.createdAt.asc(), (w) => w.id.asc()])
    .all();
  return rows.map(toWidgetRecord);
}

export async function createWidget(
  workspaceId: string,
  name: string,
): Promise<WidgetRecord> {
  const row = await getDb()
    .orm.public.Widget.select(...widgetFields)
    .create({ workspaceId, name });
  return toWidgetRecord(row);
}

export async function renameWidget(
  workspaceId: string,
  widgetId: string,
  name: string,
): Promise<WidgetRecord | null> {
  const row = await getDb()
    .orm.public.Widget.select(...widgetFields)
    .where({ id: widgetId, workspaceId })
    .update({ name });
  return row ? toWidgetRecord(row) : null;
}

/** Returns false for the last widget, which can't be removed. */
export async function deleteWidget(
  workspaceId: string,
  widgetId: string,
): Promise<boolean> {
  const db = getDb();
  const remaining = await db.orm.public.Widget.select("id")
    .where({ workspaceId })
    .all();
  if (remaining.length < 2) return false;
  if (!remaining.some((widget) => widget.id === widgetId)) return false;
  await db.orm.public.Widget.select("id")
    .where({ id: widgetId, workspaceId })
    .delete();
  return true;
}

export async function getWidgetSettings(
  workspaceId: string,
  widgetId: string,
): Promise<WidgetSettingsRecord | null> {
  if (!UUID_PATTERN.test(widgetId)) return null;
  const row = await getDb()
    .orm.public.Widget.select(...widgetFields)
    .include("workspace", (workspace) =>
      workspace.select("name", "agentEnabled", "agentAuto", "businessHours"),
    )
    .where({ id: widgetId, workspaceId })
    .first();
  if (!row?.workspace) return null;
  return toSettingsRecord({
    ...row,
    workspaceName: row.workspace.name,
    agentEnabled: row.workspace.agentEnabled,
    agentAuto: row.workspace.agentAuto,
    businessHours: row.workspace.businessHours,
  });
}

/** Saves the agent take-over settings in one update. */
export async function updateAgentActivation(
  workspaceId: string,
  update: AgentActivationUpdate,
): Promise<void> {
  await getDb()
    .orm.public.Workspace.select("id")
    .where({ id: workspaceId })
    .update(update);
}

export async function updateWidgetSettings(
  workspaceId: string,
  widgetId: string,
  settings: WidgetSettingsUpdate,
): Promise<WidgetSettingsRecord | null> {
  const row = await getDb()
    .orm.public.Widget.select(...widgetFields)
    .include("workspace", (workspace) =>
      workspace.select("name", "agentEnabled", "agentAuto", "businessHours"),
    )
    .where({ id: widgetId, workspaceId })
    .update({
      agentName: settings.agentName,
      color: settings.color,
      position: settings.position,
      greeting: settings.greeting,
      allowedDomains: settings.allowedDomains,
      knowledgeSourceIds: settings.knowledgeSourceIds,
      knowledgeBaseIds: settings.knowledgeBaseIds,
      leadCapture: settings.leadCapture,
    });
  if (!row?.workspace) return null;
  return toSettingsRecord({
    ...row,
    workspaceName: row.workspace.name,
    agentEnabled: row.workspace.agentEnabled,
    agentAuto: row.workspace.agentAuto,
    businessHours: row.workspace.businessHours,
  });
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Looks up a widget by its public id, for the unauthenticated iframe load. */
export async function getPublicWidget(
  widgetId: string,
): Promise<WidgetRecord | null> {
  if (!UUID_PATTERN.test(widgetId)) return null;
  const row = await getDb()
    .orm.public.Widget.select(...widgetFields)
    .where({ id: widgetId })
    .first();
  return row ? toWidgetRecord(row) : null;
}

/** `null` for an unknown widget, including ids that aren't UUIDs. */
export async function getWidgetAllowedDomains(
  workspaceId: string,
  widgetId: string,
): Promise<string[] | null> {
  if (!UUID_PATTERN.test(widgetId)) return null;
  const row = await getDb()
    .orm.public.Widget.select("allowedDomains")
    .where({ id: widgetId, workspaceId })
    .first();
  return row ? [...row.allowedDomains] : null;
}

/** The allowed domains for a public widget id, used by the public iframe gate. */
export async function getPublicWidgetAllowedDomains(
  widgetId: string,
): Promise<{ workspaceId: string; domains: string[] } | null> {
  if (!UUID_PATTERN.test(widgetId)) return null;
  const row = await getDb()
    .orm.public.Widget.select("workspaceId", "allowedDomains")
    .where({ id: widgetId })
    .first();
  return row
    ? { workspaceId: row.workspaceId, domains: [...row.allowedDomains] }
    : null;
}

/** Records the first time a widget started on an allowed domain. */
export async function markSnippetInstalled(widgetId: string): Promise<void> {
  await getDb()
    .orm.public.Widget.select("id")
    .where((w) => and(w.id.eq(widgetId), w.snippetInstalledAt.isNull()))
    .update({ snippetInstalledAt: Temporal.Now.instant() });
}

/**
 * Swaps the agent avatar key and returns the one it replaced, so the caller
 * can delete the old object only after the new key is saved.
 */
export async function replaceAgentAvatarKey(
  workspaceId: string,
  widgetId: string,
  agentAvatarKey: string | null,
): Promise<{ previousKey: string | null } | null> {
  const db = getDb();
  const plan = db.raw.sql`
    UPDATE widgets AS w
    SET agent_avatar_key = NULLIF(${agentAvatarKey ?? ""}, ''), updated_at = now()
    FROM (
      SELECT id, agent_avatar_key FROM widgets WHERE id = ${widgetId}::uuid AND workspace_id = ${workspaceId}::uuid FOR UPDATE
    ) AS previous
    WHERE w.id = previous.id
    RETURNING previous.agent_avatar_key AS previous_key`
    .returnsRow({ previous_key: { codecId: "pg/text@1", nullable: true } })
    .build();
  const [row] = await db.runtime().query(plan);
  return row ? { previousKey: row.previous_key ?? null } : null;
}

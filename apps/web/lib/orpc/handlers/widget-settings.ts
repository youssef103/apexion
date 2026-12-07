import "server-only";
import {
  createWidget,
  getWidgetSettings,
  listWidgets,
  updateWidgetSettings,
  type WidgetSettingsRecord,
} from "@systemcraft/db";
import {
  DEFAULT_GREETING,
  defaultAgentName,
  normalizeLeadCaptureSettings,
  type SavedWidgetSettings,
  WidgetNotFoundError,
} from "@systemcraft/shared";
import { getKnowledgeBase } from "@systemcraft/db";
import { profileImageUrl } from "@/platform/storage/public-url";
import { ownerProcedure } from "../procedures";

function toSavedWidgetSettings(
  record: WidgetSettingsRecord,
): SavedWidgetSettings {
  return {
    widget: { id: record.widgetId, name: record.widgetName },
    settings: {
      agentName: record.agentName ?? defaultAgentName(record.workspaceName),
      color: record.color,
      position: record.position,
      greeting: record.greeting ?? DEFAULT_GREETING,
      allowedDomains: record.allowedDomains,
      knowledgeSourceIds: record.knowledgeSourceIds,
      knowledgeBaseIds: record.knowledgeBaseIds,
      leadCapture: normalizeLeadCaptureSettings(record.leadCapture),
    },
    agentAvatarUrl: record.agentAvatarKey
      ? profileImageUrl(record.agentAvatarKey)
      : null,
    snippetInstalledAt: record.snippetInstalledAt,
  };
}

export async function loadSavedWidgetSettings(
  workspaceId: string,
  widgetId: string,
): Promise<SavedWidgetSettings> {
  const record = await getWidgetSettings(workspaceId, widgetId);
  if (!record) {
    throw new WidgetNotFoundError();
  }
  return toSavedWidgetSettings(record);
}

async function resolveWidgetId(
  workspaceId: string,
  requested: string | undefined,
): Promise<string> {
  if (requested) return requested;
  const widgets = await listWidgets(workspaceId);
  const first = widgets[0];
  if (!first) {
    // Workspaces created before the agency "add location" flow did not get a
    // widget; heal them so their dashboard can load.
    return (await createWidget(workspaceId, "Default widget")).id;
  }
  return first.id;
}

export const getSettings = ownerProcedure.widgetSettings.get.handler(
  async ({ context, input }) =>
    loadSavedWidgetSettings(
      context.workspaceId,
      await resolveWidgetId(context.workspaceId, input.widgetId),
    ),
);

export const updateSettings = ownerProcedure.widgetSettings.update.handler(
  async ({ context, input, errors }) => {
    const { widgetId, ...settings } = input;
    if (settings.knowledgeBaseIds.length > 0) {
      const current = await getWidgetSettings(context.workspaceId, widgetId);
      if (!current) throw new WidgetNotFoundError();
      // Deleted bases remain in the saved selection until the owner changes it.
      const added = settings.knowledgeBaseIds.filter(
        (id) => !current.knowledgeBaseIds.includes(id),
      );
      const owned = await Promise.all(
        added.map((id) => getKnowledgeBase(context.workspaceId, id)),
      );
      if (owned.some((base) => base === null)) throw errors.NOT_FOUND();
    }
    const record = await updateWidgetSettings(context.workspaceId, widgetId, {
      ...settings,
      allowedDomains: [...new Set(settings.allowedDomains)],
    });
    if (!record) {
      throw new WidgetNotFoundError();
    }
    return toSavedWidgetSettings(record);
  },
);

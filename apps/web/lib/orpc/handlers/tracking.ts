import "server-only";
import {
  ensureWorkspaceTracking,
  listTrackingEvents,
  recordSettingsAudit,
  saveWorkspaceTracking,
} from "@systemcraft/db";
import { ForbiddenError } from "@systemcraft/shared";
import { managerProcedure, ownerProcedure } from "../procedures";

function toSettings(settings: {
  token: string;
  enabled: boolean;
  headerCode: string | null;
  footerCode: string | null;
}) {
  return {
    token: settings.token,
    enabled: settings.enabled,
    headerCode: settings.headerCode,
    footerCode: settings.footerCode,
  };
}

export const get = ownerProcedure.externalTracking.get.handler(
  async ({ context }) => {
    if (context.impersonating) throw new ForbiddenError();
    const settings = await ensureWorkspaceTracking(context.workspaceId);
    return {
      settings: toSettings(settings),
      events: (await listTrackingEvents(context.workspaceId)).map((event) => ({
        id: event.id,
        path: event.path,
        referrer: event.referrer,
        createdAt: new Date(String(event.createdAt)),
      })),
    };
  },
);

export const update = managerProcedure.externalTracking.update.handler(
  async ({ context, input }) => {
    if (context.impersonating) throw new ForbiddenError();
    const saved = await saveWorkspaceTracking(context.workspaceId, input);
    await recordSettingsAudit(context.workspaceId, {
      name: "External tracking",
      module: "settings",
      action: "updated",
      actor: { id: context.member.id, name: context.member.name },
    });
    return toSettings(saved);
  },
);

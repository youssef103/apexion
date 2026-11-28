import { randomBytes } from "node:crypto";
import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

export type WorkspaceTrackingRecord = {
  id: string;
  workspaceId: string;
  token: string;
  enabled: boolean;
  headerCode: string | null;
  footerCode: string | null;
};

export async function getWorkspaceTracking(
  workspaceId: string,
): Promise<WorkspaceTrackingRecord | null> {
  return getDb()
    .orm.public.WorkspaceTracking.select(
      "id",
      "workspaceId",
      "token",
      "enabled",
      "headerCode",
      "footerCode",
    )
    .where({ workspaceId })
    .first();
}

export async function getTrackingByToken(
  token: string,
): Promise<WorkspaceTrackingRecord | null> {
  return getDb()
    .orm.public.WorkspaceTracking.select(
      "id",
      "workspaceId",
      "token",
      "enabled",
      "headerCode",
      "footerCode",
    )
    .where({ token })
    .first();
}

export async function ensureWorkspaceTracking(
  workspaceId: string,
): Promise<WorkspaceTrackingRecord> {
  const existing = await getWorkspaceTracking(workspaceId);
  if (existing) return existing;
  try {
    await getDb()
      .orm.public.WorkspaceTracking.select("id")
      .create({
        workspaceId,
        token: `tk_${randomBytes(12).toString("hex")}`,
        enabled: false,
        headerCode: null,
        footerCode: null,
      });
  } catch (error) {
    if (!isUniqueViolation(error, "workspace_tracking_workspace_id_key")) {
      throw error;
    }
  }
  const created = await getWorkspaceTracking(workspaceId);
  if (!created) throw new Error("The tracking settings are gone.");
  return created;
}

export async function saveWorkspaceTracking(
  workspaceId: string,
  input: {
    enabled: boolean;
    headerCode: string | null;
    footerCode: string | null;
  },
): Promise<WorkspaceTrackingRecord> {
  const existing = await getWorkspaceTracking(workspaceId);
  if (existing) {
    await getDb()
      .orm.public.WorkspaceTracking.select("id")
      .where({ workspaceId })
      .update(input);
  } else {
    try {
      await getDb()
        .orm.public.WorkspaceTracking.select("id")
        .create({
          workspaceId,
          token: `tk_${randomBytes(12).toString("hex")}`,
          ...input,
        });
    } catch (error) {
      if (!isUniqueViolation(error, "workspace_tracking_workspace_id_key")) {
        throw error;
      }
      await getDb()
        .orm.public.WorkspaceTracking.select("id")
        .where({ workspaceId })
        .update(input);
    }
  }
  const saved = await getWorkspaceTracking(workspaceId);
  if (!saved) throw new Error("The tracking settings are gone.");
  return saved;
}

export async function recordTrackingEvent(input: {
  workspaceId: string;
  token: string;
  path: string | null;
  referrer: string | null;
}): Promise<void> {
  await getDb().orm.public.ExternalTrackingEvent.select("id").create(input);
}

export async function listTrackingEvents(workspaceId: string) {
  return getDb()
    .orm.public.ExternalTrackingEvent.select(
      "id",
      "path",
      "referrer",
      "createdAt",
    )
    .where({ workspaceId })
    .orderBy((event) => event.createdAt.desc())
    .limit(50)
    .all();
}

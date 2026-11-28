import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

/** The workspace's booking settings as stored. */
export type AppointmentConfigRecord = {
  /** Raw JSON; validate against `weeklyScheduleSchema` before use. */
  schedule: unknown;
  horizonDays: number;
  minNoticeMinutes: number;
};

export type AppointmentConfigUpdate = {
  /** Must be a validated `weeklyScheduleSchema` value. */
  schedule: JsonValue;
  horizonDays: number;
  minNoticeMinutes: number;
};

const configFields = ["schedule", "horizonDays", "minNoticeMinutes"] as const;

type ConfigRow = {
  schedule: unknown;
  horizonDays: number;
  minNoticeMinutes: number;
};

function toRecord(row: ConfigRow): AppointmentConfigRecord {
  return {
    schedule: row.schedule,
    horizonDays: row.horizonDays,
    minNoticeMinutes: row.minNoticeMinutes,
  };
}

/**
 * The workspace's config, creating it with defaults when missing. The
 * defaults match the shared schema's: 30-day horizon, 24-hour minimum notice.
 * Concurrent first access converges on one row: a losing create hits the
 * workspace-id unique constraint and rereads the winner's row.
 */
export async function getOrCreateAppointmentConfig(
  workspaceId: string,
): Promise<AppointmentConfigRecord> {
  const readConfig = async (): Promise<AppointmentConfigRecord | null> => {
    const row = await getDb()
      .orm.public.AppointmentConfig.select(...configFields)
      .where({ workspaceId })
      .first();
    return row ? toRecord(row) : null;
  };
  const existing = await readConfig();
  if (existing) return existing;
  try {
    const created = await getDb()
      .orm.public.AppointmentConfig.select(...configFields)
      .create({ workspaceId, schedule: { timezone: "UTC", intervals: [] } });
    return toRecord(created);
  } catch (error) {
    if (!isUniqueViolation(error, "appointment_configs_workspace_id_key"))
      throw error;
    const winner = await readConfig();
    if (!winner) throw error;
    return winner;
  }
}

/** Saves all settings in one update. `null` when the workspace has no row. */
export async function updateAppointmentConfig(
  workspaceId: string,
  update: AppointmentConfigUpdate,
): Promise<AppointmentConfigRecord | null> {
  const row = await getDb()
    .orm.public.AppointmentConfig.select(...configFields)
    .where({ workspaceId })
    .update({
      schedule: update.schedule,
      horizonDays: update.horizonDays,
      minNoticeMinutes: update.minNoticeMinutes,
    });
  return row ? toRecord(row) : null;
}

import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

export type DashboardLayoutRecord = { widgets: unknown; note: string };
const fields = ["widgets", "note"] as const;
const personalFields = ["preferences", "revision"] as const;

export async function getPersonalDashboardLayouts(
  workspaceId: string,
  memberId: string,
) {
  return getDb()
    .orm.public.PersonalDashboardLayouts.select(...personalFields)
    .where({ workspaceId, memberId })
    .first();
}

export async function savePersonalDashboardLayouts(
  workspaceId: string,
  memberId: string,
  revision: number,
  preferences: JsonValue,
) {
  const layouts = getDb().orm.public.PersonalDashboardLayouts.select(
    ...personalFields,
  );
  if (revision !== 0) {
    return layouts
      .where({ workspaceId, memberId, revision })
      .update({ preferences, revision: revision + 1 });
  }
  try {
    return await layouts.create({ workspaceId, memberId, preferences });
  } catch (error) {
    if (
      isUniqueViolation(
        error,
        "personal_dashboard_layouts_workspace_id_member_id_key",
      )
    )
      return null;
    throw error;
  }
}

export async function getDashboardAppointmentActivity(workspaceId: string) {
  const db = getDb();
  const query = db.raw.sql`
    SELECT count(*) FILTER (WHERE start_at < now() + interval '24 hours')::int AS next_day,
      count(*)::int AS next_week
    FROM appointments
    WHERE workspace_id = ${workspaceId}::uuid AND status IN ('pending', 'confirmed')
      AND start_at >= now() AND start_at < now() + interval '168 hours'
  `
    .returnsRow({ next_day: "pg/int4@1", next_week: "pg/int4@1" })
    .build();
  const [row] = await db.runtime().query(query);
  return { nextDay: row?.next_day ?? 0, nextWeek: row?.next_week ?? 0 };
}

export async function getDashboardInboxActivity(workspaceId: string) {
  const db = getDb();
  const query = db.raw.sql`
    SELECT count(*) FILTER (WHERE state = 'waiting')::int AS waiting,
      count(*) FILTER (WHERE state = 'human')::int AS human,
      count(*) FILTER (WHERE state = 'ai')::int AS ai
    FROM conversations
    WHERE workspace_id = ${workspaceId}::uuid AND state IN ('waiting', 'human', 'ai')
  `
    .returnsRow({ waiting: "pg/int4@1", human: "pg/int4@1", ai: "pg/int4@1" })
    .build();
  const [row] = await db.runtime().query(query);
  return {
    waiting: row?.waiting ?? 0,
    human: row?.human ?? 0,
    ai: row?.ai ?? 0,
  };
}

export async function getDashboardLayout(
  workspaceId: string,
): Promise<DashboardLayoutRecord | null> {
  const row = await getDb()
    .orm.public.DashboardLayout.select(...fields)
    .where({ workspaceId })
    .first();
  return row ? { widgets: row.widgets, note: row.note } : null;
}

export async function upsertDashboardLayout(
  workspaceId: string,
  input: { widgets: JsonValue; note: string },
): Promise<DashboardLayoutRecord> {
  const db = getDb();
  const existing = await getDashboardLayout(workspaceId);
  if (existing) {
    const row = await db.orm.public.DashboardLayout.select(...fields)
      .where({ workspaceId })
      .update(input);
    if (!row) throw new Error("The dashboard layout row is gone.");
    return { widgets: row.widgets, note: row.note };
  }
  try {
    const row = await db.orm.public.DashboardLayout.select(...fields).create({
      workspaceId,
      ...input,
    });
    return { widgets: row.widgets, note: row.note };
  } catch {
    const row = await db.orm.public.DashboardLayout.select(...fields)
      .where({ workspaceId })
      .update(input);
    if (!row) throw new Error("The dashboard layout row is gone.");
    return { widgets: row.widgets, note: row.note };
  }
}

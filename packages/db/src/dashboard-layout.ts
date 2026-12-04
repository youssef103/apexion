import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { getDb } from "./client";

export type DashboardLayoutRecord = { widgets: unknown; note: string };
const fields = ["widgets", "note"] as const;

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

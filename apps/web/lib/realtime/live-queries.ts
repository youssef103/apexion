import "server-only";
import { createRealtime, pgParam, rawSql } from "@neon/realtime/server";
import type { DemoEventRow } from "@systemcraft/shared";
import { env } from "@/platform/config/env";

/**
 * Neon Realtime seals live SQL queries over `demo_events` for the dashboard.
 * The secret seals any query, so it must never leave the server.
 */
export const realtime = createRealtime({
  secret: env.NEON_REALTIME_SECRET ?? "",
  db: "neondb",
  debugMode: process.env.NODE_ENV !== "production",
});

/** The newest demo events of one workspace, newest first. */
export function demoEventsQuery(workspaceId: string) {
  return rawSql<DemoEventRow>(
    `SELECT id, label, created_at FROM demo_events
     WHERE workspace_id = $1
     ORDER BY created_at DESC
     LIMIT 20`,
    [pgParam.text("uuid", workspaceId)],
  );
}

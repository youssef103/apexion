import { purgeExpiredAuditEvents } from "@systemcraft/db";
import { isFunctionsRequest } from "@/platform/security/functions-auth";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Drops audit events older than each workspace's retention (all workspaces). */
export async function POST(request: Request): Promise<Response> {
  if (!isFunctionsRequest(request)) return new Response(null, { status: 401 });
  try {
    return Response.json(await purgeExpiredAuditEvents());
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message.slice(0, 200) : "failed" },
      { status: 500 },
    );
  }
}

import { approveDueAffiliateConversions } from "@systemcraft/db";
import { isFunctionsRequest } from "@/platform/security/functions-auth";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Approves affiliate conversions whose hold period has elapsed (all workspaces). */
export async function POST(request: Request): Promise<Response> {
  if (!isFunctionsRequest(request)) return new Response(null, { status: 401 });
  try {
    return Response.json({ approved: await approveDueAffiliateConversions() });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message.slice(0, 200) : "failed" },
      { status: 500 },
    );
  }
}

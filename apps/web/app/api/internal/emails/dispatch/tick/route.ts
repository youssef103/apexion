import { runEmailDispatch } from "@/features/emails/server";
import { isFunctionsRequest } from "@/platform/security/functions-auth";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Called by the Neon `email-dispatch` schedule (every 5 minutes) via the jobs
 * function (FUNCTIONS_SECRET). Sends only campaigns an owner activated.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isFunctionsRequest(request)) {
    return new Response(null, { status: 401 });
  }
  try {
    return Response.json(await runEmailDispatch());
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message.slice(0, 200) : "failed" },
      { status: 500 },
    );
  }
}

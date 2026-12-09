import { timingSafeEqual } from "node:crypto";
import { sendDueBookingReminders } from "@/features/appointments/server";
import { processMailboxCampaigns } from "@/features/emails/server";
import { runMailboxTick } from "@/features/mailboxes/server";
import { env } from "@/platform/config/env";

export const runtime = "nodejs";
export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = env.FUNCTIONS_SECRET;
  const header = request.headers.get("authorization") ?? "";
  if (!secret || !header.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice(7));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * The once-a-minute email pass, called by the jobs function's `mailboxes`
 * schedule: new mail in, campaign batches out, booking reminders. Each part
 * is independent, so one failing doesn't stop the others.
 */
export async function POST(request: Request): Promise<Response> {
  if (!authorized(request)) return new Response(null, { status: 401 });
  const [sync, campaigns, reminders] = await Promise.allSettled([
    runMailboxTick(),
    processMailboxCampaigns(),
    sendDueBookingReminders(),
  ]);
  const report = (result: PromiseSettledResult<unknown>) =>
    result.status === "fulfilled"
      ? result.value
      : {
          error:
            result.reason instanceof Error ? result.reason.message : "failed",
        };
  return Response.json({
    sync: report(sync),
    campaigns: report(campaigns),
    reminders: report(reminders),
  });
}

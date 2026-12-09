import { after } from "next/server";
import {
  handleOutlookNotification,
  syncNotifiedMailboxes,
} from "@/features/mailboxes/server";

export const runtime = "nodejs";

/**
 * Microsoft Graph change notifications for connected Outlook mailboxes.
 * Graph first validates the URL by sending a token it expects echoed back.
 */
export async function POST(request: Request): Promise<Response> {
  const validationToken = new URL(request.url).searchParams.get(
    "validationToken",
  );
  if (validationToken) {
    return new Response(validationToken.slice(0, 1024), {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 202 });
  }
  const mailboxes = await handleOutlookNotification(body);
  // Graph expects an answer within a few seconds; the sync runs afterwards.
  if (mailboxes.length) after(syncNotifiedMailboxes(mailboxes));
  return new Response(null, { status: 202 });
}

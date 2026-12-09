import { after } from "next/server";
import {
  handleGmailPush,
  syncNotifiedMailboxes,
} from "@/features/mailboxes/server";

export const runtime = "nodejs";

/** Gmail changes, pushed by the Pub/Sub subscription to `?token=<verification token>`. */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 204 });
  }
  const result = await handleGmailPush(
    new URL(request.url).searchParams.get("token"),
    body,
  );
  if (result === "unauthorized") return new Response(null, { status: 401 });
  if (result.length) after(syncNotifiedMailboxes(result));
  return new Response(null, { status: 204 });
}

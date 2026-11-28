import { findChannelAccountByIdentifier } from "@systemcraft/db";
import { decryptChannelCredentials } from "@/lib/channels/credentials";
import { handleInboundMessage } from "@/lib/channels/inbound";
import { secretsEqual, twilioSignature } from "@/lib/channels/providers";

export const runtime = "nodejs";

/** Twilio sends application/x-www-form-urlencoded and signs with the auth token. */
export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  const params: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(raw)) {
    params[key] = value;
  }

  // `To` is our Twilio number; it routes the webhook to the right workspace.
  const identifier = params["To"];
  if (!identifier) return new Response(null, { status: 200 });
  const account = await findChannelAccountByIdentifier("sms", identifier);
  if (!account) return new Response(null, { status: 200 });
  let credentials: ReturnType<typeof decryptChannelCredentials>;
  try {
    credentials = decryptChannelCredentials(account.credentials);
  } catch {
    return new Response(null, { status: 200 });
  }
  if (credentials.channel !== "sms") return new Response(null, { status: 200 });

  const expected = twilioSignature(credentials.authToken, request.url, params);
  const signature = request.headers.get("x-twilio-signature") ?? "";
  if (!secretsEqual(signature, expected)) {
    return new Response("Invalid signature", { status: 401 });
  }

  const from = params["From"];
  const body = params["Body"];
  const sid = params["MessageSid"];
  if (!from || !sid) return new Response(null, { status: 200 });
  const mediaRefs = Object.entries(params)
    .filter(([key]) => /^MediaUrl\d+$/.test(key))
    .map(([, value]) => value);
  await handleInboundMessage({
    workspaceId: account.workspaceId,
    channel: "sms",
    externalId: from,
    providerMessageId: `sms:${sid}`,
    text: body ?? "",
    credentials,
    attachmentRefs: mediaRefs,
  });
  return new Response(null, { status: 200 });
}

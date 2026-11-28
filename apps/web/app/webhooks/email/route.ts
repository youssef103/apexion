import {
  findChannelAccountByIdentifier,
  setConversationThread,
} from "@systemcraft/db";
import { z } from "zod";
import { decryptChannelCredentials } from "@/lib/channels/credentials";
import { handleInboundMessage } from "@/lib/channels/inbound";
import { verifySvixSignature } from "@/lib/channels/providers";

export const runtime = "nodejs";

const receivedSchema = z.object({
  type: z.literal("email.received"),
  data: z.object({
    email_id: z.string(),
    from: z.string(),
    to: z.array(z.string()).min(1),
    subject: z.string().nullable().optional(),
    message_id: z.string().nullable().optional(),
    attachments: z
      .array(
        z.object({
          id: z.string(),
          filename: z.string().nullable().optional(),
        }),
      )
      .optional(),
  }),
});
const envelopeSchema = z.object({ type: z.string() });

export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 200 });
  }
  const envelope = envelopeSchema.safeParse(json);
  if (!envelope.success || envelope.data.type !== "email.received") {
    return new Response(null, { status: 200 });
  }
  const parsed = receivedSchema.safeParse(json);
  if (!parsed.success) return new Response(null, { status: 200 });
  const event = parsed.data;

  // Route by recipient address, then verify with that workspace's secret.
  const identifier = event.data.to[0]!.toLowerCase();
  const account = await findChannelAccountByIdentifier("email", identifier);
  if (!account) return new Response(null, { status: 200 });
  let credentials: ReturnType<typeof decryptChannelCredentials>;
  try {
    credentials = decryptChannelCredentials(account.credentials);
  } catch {
    return new Response(null, { status: 200 });
  }
  if (credentials.channel !== "email")
    return new Response(null, { status: 200 });

  const verified = verifySvixSignature({
    secret: credentials.webhookSecret,
    id: request.headers.get("svix-id") ?? "",
    timestamp: request.headers.get("svix-timestamp") ?? "",
    signatureHeader: request.headers.get("svix-signature") ?? "",
    rawBody: raw,
  });
  if (!verified) return new Response("Invalid signature", { status: 401 });

  try {
    const full = await fetch(
      `https://api.resend.com/emails/${encodeURIComponent(event.data.email_id)}`,
      {
        headers: { Authorization: `Bearer ${credentials.apiKey}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!full.ok) return new Response(null, { status: 200 });
    const email = (await full.json()) as {
      text?: string | null;
      html?: string | null;
    };
    const text = email.text ?? stripHtml(email.html ?? "") ?? "";

    const sender = event.data.from.toLowerCase();
    const written = await handleInboundMessage({
      workspaceId: account.workspaceId,
      channel: "email",
      externalId: sender,
      providerMessageId: `email:${event.data.email_id}`,
      text,
      credentials,
      attachmentRefs: (event.data.attachments ?? []).map(
        (attachment) => `${event.data.email_id}:${attachment.id}`,
      ),
    });
    if (written) {
      await setConversationThread(
        account.workspaceId,
        written.conversationId,
        event.data.subject ?? "Your conversation with us",
        event.data.message_id ?? `email:${event.data.email_id}`,
      );
    }
    return new Response(null, { status: 200 });
  } catch {
    return new Response(null, { status: 200 });
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

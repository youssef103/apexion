import {
  findChannelAccountByIdentifier,
  listChannelAccountsByChannel,
} from "@systemcraft/db";
import * as z from "zod";
import { decryptChannelCredentials } from "@/lib/channels/credentials";
import { handleInboundMessage } from "@/lib/channels/inbound";
import { metaSignature, secretsEqual } from "@/lib/channels/providers";

export const runtime = "nodejs";

const webhookSchema = z.object({
  object: z.literal("page"),
  entry: z.array(
    z.object({
      id: z.string(),
      messaging: z
        .array(
          z.object({
            sender: z.object({ id: z.string() }),
            message: z
              .object({
                mid: z.string(),
                text: z.string().optional(),
                attachments: z
                  .array(
                    z.object({
                      payload: z.object({ url: z.string() }),
                    }),
                  )
                  .max(5)
                  .optional(),
              })
              .optional(),
          }),
        )
        .optional(),
    }),
  ),
});

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode !== "subscribe" || !token || challenge === null) {
    return new Response("Invalid verification", { status: 403 });
  }
  const accounts = await listChannelAccountsByChannel("messenger");
  for (const account of accounts) {
    let credentials: ReturnType<typeof decryptChannelCredentials>;
    try {
      credentials = decryptChannelCredentials(account.credentials);
    } catch {
      continue;
    }
    if (
      credentials.channel === "messenger" &&
      secretsEqual(credentials.verifyToken, token)
    ) {
      return new Response(challenge, {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
  }
  return new Response("Invalid verification", { status: 403 });
}

export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 200 });
  }
  const parsed = webhookSchema.safeParse(json);
  if (!parsed.success) return new Response(null, { status: 200 });

  for (const entry of parsed.data.entry) {
    const account = await findChannelAccountByIdentifier("messenger", entry.id);
    if (!account) continue;
    let credentials: ReturnType<typeof decryptChannelCredentials>;
    try {
      credentials = decryptChannelCredentials(account.credentials);
    } catch {
      continue;
    }
    if (credentials.channel !== "messenger") continue;
    const signature = request.headers.get("x-hub-signature-256") ?? "";
    if (!secretsEqual(signature, metaSignature(credentials.appSecret, raw))) {
      return new Response("Invalid signature", { status: 401 });
    }
    for (const event of entry.messaging ?? []) {
      if (!event.message) continue;
      const refs = (event.message.attachments ?? []).map(
        (attachment) => attachment.payload.url,
      );
      await handleInboundMessage({
        workspaceId: account.workspaceId,
        channel: "messenger",
        externalId: event.sender.id,
        providerMessageId: `messenger:${event.message.mid}`,
        text:
          event.message.text ??
          (refs.length ? "(attachment)" : "(empty message)"),
        credentials,
        attachmentRefs: refs,
      });
    }
  }
  return new Response(null, { status: 200 });
}

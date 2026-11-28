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
  object: z.literal("whatsapp_business_account"),
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          value: z.object({
            metadata: z.object({ phone_number_id: z.string() }),
            contacts: z.array(z.object({ wa_id: z.string() })).optional(),
            messages: z
              .array(
                z.object({
                  id: z.string(),
                  from: z.string(),
                  type: z.string(),
                  text: z.object({ body: z.string() }).optional(),
                  image: z
                    .object({ id: z.string(), caption: z.string().optional() })
                    .optional(),
                  document: z
                    .object({ id: z.string(), caption: z.string().optional() })
                    .optional(),
                }),
              )
              .optional(),
          }),
        }),
      ),
    }),
  ),
});

type Webhook = z.infer<typeof webhookSchema>;

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode !== "subscribe" || !token || challenge === null) {
    return new Response("Invalid verification", { status: 403 });
  }
  const accounts = await listChannelAccountsByChannel("whatsapp");
  for (const account of accounts) {
    let credentials: ReturnType<typeof decryptChannelCredentials>;
    try {
      credentials = decryptChannelCredentials(account.credentials);
    } catch {
      continue;
    }
    if (
      credentials.channel === "whatsapp" &&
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
    for (const change of entry.changes) {
      const identifier = change.value.metadata.phone_number_id;
      const account = await findChannelAccountByIdentifier(
        "whatsapp",
        identifier,
      );
      if (!account) continue;
      let credentials: ReturnType<typeof decryptChannelCredentials>;
      try {
        credentials = decryptChannelCredentials(account.credentials);
      } catch {
        continue;
      }
      if (credentials.channel !== "whatsapp") continue;
      const signature = request.headers.get("x-hub-signature-256") ?? "";
      if (!secretsEqual(signature, metaSignature(credentials.appSecret, raw))) {
        return new Response("Invalid signature", { status: 401 });
      }
      await processMessages(account.workspaceId, credentials, change.value);
    }
  }
  return new Response(null, { status: 200 });
}

type ChangeValue = Webhook["entry"][number]["changes"][number]["value"];

async function processMessages(
  workspaceId: string,
  credentials: Extract<
    ReturnType<typeof decryptChannelCredentials>,
    { channel: "whatsapp" }
  >,
  value: ChangeValue,
): Promise<void> {
  for (const message of value.messages ?? []) {
    const refs: string[] = [];
    if (message.image) refs.push(message.image.id);
    if (message.document) refs.push(message.document.id);
    await handleInboundMessage({
      workspaceId,
      channel: "whatsapp",
      externalId: message.from,
      providerMessageId: `whatsapp:${message.id}`,
      text:
        message.text?.body ??
        message.image?.caption ??
        message.document?.caption ??
        (refs.length ? "(attachment)" : "(empty message)"),
      credentials,
      attachmentRefs: refs,
    });
  }
}

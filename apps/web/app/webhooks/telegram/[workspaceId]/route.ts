import { getChannelAccount } from "@systemcraft/db";
import * as z from "zod";
import { decryptChannelCredentials } from "@/lib/channels/credentials";
import { handleInboundMessage } from "@/lib/channels/inbound";
import { secretsEqual } from "@/lib/channels/providers";

export const runtime = "nodejs";

const updateSchema = z.object({
  message: z
    .object({
      message_id: z.number(),
      chat: z.object({ id: z.number() }),
      text: z.string().optional(),
      caption: z.string().optional(),
      photo: z
        .array(z.object({ file_id: z.string() }))
        .max(10)
        .optional(),
      document: z.object({ file_id: z.string() }).optional(),
    })
    .nullable()
    .optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
): Promise<Response> {
  const { workspaceId } = await params;
  const raw = await request.text();
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 200 });
  }
  const parsed = updateSchema.safeParse(json);
  if (!parsed.success || !parsed.data.message) {
    return new Response(null, { status: 200 });
  }

  const account = await getChannelAccount(workspaceId, "telegram");
  if (!account || !account.enabled) {
    return new Response(null, { status: 200 });
  }
  let credentials: ReturnType<typeof decryptChannelCredentials>;
  try {
    credentials = decryptChannelCredentials(account.credentials);
  } catch {
    return new Response(null, { status: 200 });
  }
  if (credentials.channel !== "telegram" || !credentials.webhookSecret) {
    return new Response(null, { status: 200 });
  }
  const header = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secretsEqual(header, credentials.webhookSecret)) {
    return new Response("Invalid secret", { status: 401 });
  }

  const message = parsed.data.message;
  const mediaRefs = [
    ...(message.photo?.length ? [message.photo.at(-1)!.file_id] : []),
    ...(message.document ? [message.document.file_id] : []),
  ];
  await handleInboundMessage({
    workspaceId,
    channel: "telegram",
    externalId: String(message.chat.id),
    providerMessageId: `telegram:${message.message_id}`,
    text:
      message.text ??
      message.caption ??
      (mediaRefs.length ? "(attachment)" : "(empty message)"),
    credentials,
    attachmentRefs: mediaRefs,
  });
  return new Response(null, { status: 200 });
}

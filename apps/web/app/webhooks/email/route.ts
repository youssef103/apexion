import {
  findChannelAccountByIdentifier,
  findMailboxByAddress,
  setConversationThread,
} from "@systemcraft/db";
import type { ChannelCredentials } from "@systemcraft/shared";
import { z } from "zod";
import {
  isAutomatedEmail,
  routeResendInbound,
} from "@/features/mailboxes/server";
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

type Route = {
  workspaceId: string;
  credentials: Extract<ChannelCredentials, { channel: "email" }>;
  /** Set when the address is a connected mailbox (every account after the mailboxes migration). */
  mailboxId: string | null;
  agentAllowed: boolean;
};

/** Pulls the bare address out of `Name <address>`. */
function bareAddress(value: string): string {
  const match = /<([^>]+)>/.exec(value);
  return (match?.[1] ?? value).trim().toLowerCase();
}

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

  const verify = (secret: string) =>
    verifySvixSignature({
      secret,
      id: request.headers.get("svix-id") ?? "",
      timestamp: request.headers.get("svix-timestamp") ?? "",
      signatureHeader: request.headers.get("svix-signature") ?? "",
      rawBody: raw,
    });

  // Route by recipient address, then verify with that mailbox's own secret.
  const identifier = bareAddress(event.data.to[0]!);
  let route: Route | null = null;
  const mailboxRoute = await routeResendInbound(identifier, verify);
  if (mailboxRoute) {
    route = {
      workspaceId: mailboxRoute.mailbox.workspaceId,
      credentials: {
        channel: "email",
        apiKey: mailboxRoute.apiKey,
        fromEmail: mailboxRoute.mailbox.address,
        webhookSecret: mailboxRoute.webhookSecret,
      },
      mailboxId: mailboxRoute.mailbox.id,
      agentAllowed: mailboxRoute.mailbox.agentAutoReply,
    };
  } else {
    // Before the mailboxes migration runs, the channel account still routes.
    const account = await findChannelAccountByIdentifier("email", identifier);
    if (!account) return new Response(null, { status: 200 });
    // Once the address is a mailbox, the mailbox decides: a disconnected one
    // receives nothing, even though the old channel row may still exist.
    if (await findMailboxByAddress(account.workspaceId, identifier)) {
      return new Response(null, { status: 200 });
    }
    let credentials: ChannelCredentials;
    try {
      credentials = decryptChannelCredentials(account.credentials);
    } catch {
      return new Response(null, { status: 200 });
    }
    if (credentials.channel !== "email")
      return new Response(null, { status: 200 });
    if (!verify(credentials.webhookSecret))
      return new Response("Invalid signature", { status: 401 });
    route = {
      workspaceId: account.workspaceId,
      credentials,
      mailboxId: null,
      agentAllowed: true,
    };
  }

  try {
    const full = await fetch(
      `https://api.resend.com/emails/${encodeURIComponent(event.data.email_id)}`,
      {
        headers: { Authorization: `Bearer ${route.credentials.apiKey}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!full.ok) return new Response(null, { status: 200 });
    const email = (await full.json()) as {
      text?: string | null;
      html?: string | null;
      headers?: Record<string, unknown> | null;
    };
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(email.headers ?? {})) {
      if (typeof value === "string") headers[name.toLowerCase()] = value;
    }
    // Bounces, auto-replies and newsletters never open a conversation, so the
    // agent can't answer another auto-responder.
    if (
      isAutomatedEmail(
        { from: bareAddress(event.data.from), headers },
        route.credentials.fromEmail,
      )
    ) {
      return new Response(null, { status: 200 });
    }
    const text = email.text ?? stripHtml(email.html ?? "") ?? "";

    // Kept as Resend sends it, so existing email conversations keep their visitor.
    const sender = event.data.from.toLowerCase();
    const written = await handleInboundMessage({
      workspaceId: route.workspaceId,
      channel: "email",
      externalId: sender,
      providerMessageId: `email:${event.data.email_id}`,
      text,
      credentials: route.credentials,
      attachmentRefs: (event.data.attachments ?? []).map(
        (attachment) => `${event.data.email_id}:${attachment.id}`,
      ),
      ...(route.mailboxId ? { mailboxId: route.mailboxId } : {}),
      agentAllowed: route.agentAllowed,
      subject: event.data.subject ?? "",
    });
    if (written) {
      await setConversationThread(
        route.workspaceId,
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

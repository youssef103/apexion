import "server-only";
import { timingSafeEqual } from "node:crypto";
import {
  findMailboxByWebhookToken,
  listConnectedMailboxesByAddress,
  type MailboxRecord,
} from "@systemcraft/db";
import * as z from "zod";
import { env } from "@/platform/config/env";
import { syncMailbox } from "./ingest";
import { stringState } from "./providers/types";
import { syncStateOf } from "./runtime";

function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

const graphNotificationSchema = z.object({
  value: z
    .array(
      z.object({
        subscriptionId: z.string(),
        clientState: z.string().nullable().optional(),
      }),
    )
    .max(100),
});

/**
 * Microsoft Graph "new message" notifications. A notification only says that
 * something changed: it is matched to a mailbox by the secret clientState and
 * its subscription id, then that mailbox is synced. Its payload is never
 * trusted as mail content.
 */
export async function handleOutlookNotification(
  body: unknown,
): Promise<MailboxRecord[]> {
  const parsed = graphNotificationSchema.safeParse(body);
  if (!parsed.success) return [];
  const toSync = new Map<string, MailboxRecord>();
  for (const notification of parsed.data.value) {
    const token = notification.clientState ?? "";
    if (!token) continue;
    const mailbox = await findMailboxByWebhookToken(token);
    if (
      !mailbox ||
      mailbox.provider !== "outlook" ||
      mailbox.status !== "connected" ||
      !sameSecret(mailbox.webhookToken, token) ||
      stringState(syncStateOf(mailbox), "subscriptionId") !==
        notification.subscriptionId
    ) {
      continue;
    }
    toSync.set(mailbox.id, mailbox);
  }
  return [...toSync.values()];
}

const pubSubSchema = z.object({
  message: z.object({ data: z.string().max(10_000) }),
});
const gmailEventSchema = z.object({
  emailAddress: z.string().max(254),
  historyId: z.union([z.string(), z.number()]),
});

/**
 * Gmail's Pub/Sub push. The push endpoint carries a shared verification token
 * in its URL; the message names only the address, so every connected Gmail
 * mailbox with that address is synced (each reads its own history).
 */
export async function handleGmailPush(
  token: string | null,
  body: unknown,
): Promise<MailboxRecord[] | "unauthorized"> {
  const expected = env.GOOGLE_PUBSUB_VERIFICATION_TOKEN;
  if (!expected || !token || !sameSecret(token, expected))
    return "unauthorized";
  const envelope = pubSubSchema.safeParse(body);
  if (!envelope.success) return [];
  let event: z.infer<typeof gmailEventSchema>;
  try {
    event = gmailEventSchema.parse(
      JSON.parse(Buffer.from(envelope.data.message.data, "base64").toString()),
    );
  } catch {
    return [];
  }
  return listConnectedMailboxesByAddress("google", event.emailAddress);
}

export async function syncNotifiedMailboxes(
  mailboxes: readonly MailboxRecord[],
): Promise<void> {
  for (const mailbox of mailboxes) {
    await syncMailbox(mailbox, { renewPush: false });
  }
}

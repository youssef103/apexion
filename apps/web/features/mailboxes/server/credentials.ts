import "server-only";
import type { StoredCredentials } from "@systemcraft/db";
import {
  mailboxCredentialsSchema,
  type MailboxCredentials,
} from "@systemcraft/shared";
import * as z from "zod";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secrets";

/**
 * Resend channel accounts saved before mailboxes existed carry the old channel
 * shape; the migration copied that sealed blob as-is.
 */
const legacyResendSchema = z.object({
  channel: z.literal("email"),
  apiKey: z.string().min(1),
  fromEmail: z.string().min(1),
  webhookSecret: z.string().min(1),
});

export function sealMailboxCredentials(
  credentials: MailboxCredentials,
): StoredCredentials {
  const sealed = encryptSecret(JSON.stringify(credentials));
  return { ciphertext: sealed.ciphertext, iv: sealed.iv, tag: sealed.tag };
}

/** Throws when the blob is missing (a disconnected mailbox) or unreadable. */
export function openMailboxCredentials(
  stored: StoredCredentials | null,
): MailboxCredentials {
  if (!stored) throw new Error("This mailbox has no saved credentials.");
  const json: unknown = JSON.parse(
    decryptSecret(stored.ciphertext, stored.iv, stored.tag),
  );
  const current = mailboxCredentialsSchema.safeParse(json);
  if (current.success) return current.data;
  const legacy = legacyResendSchema.parse(json);
  return {
    provider: "resend",
    apiKey: legacy.apiKey,
    webhookSecret: legacy.webhookSecret,
  };
}

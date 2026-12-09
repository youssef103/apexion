import "server-only";
import {
  listConnectedMailboxesByAddress,
  type MailboxRecord,
} from "@systemcraft/db";
import { openMailboxCredentials } from "./credentials";

export type ResendRoute = {
  mailbox: MailboxRecord;
  apiKey: string;
  webhookSecret: string;
};

/**
 * Finds the Resend mailbox a webhook is for. The recipient address alone isn't
 * proof, so each candidate is tried with its own webhook secret and only the
 * one whose signature verifies is returned.
 */
export async function routeResendInbound(
  recipient: string,
  verify: (webhookSecret: string) => boolean,
): Promise<ResendRoute | null> {
  const candidates = await listConnectedMailboxesByAddress("resend", recipient);
  for (const mailbox of candidates) {
    let credentials;
    try {
      credentials = openMailboxCredentials(mailbox.credentials);
    } catch {
      continue;
    }
    if (credentials.provider !== "resend") continue;
    if (verify(credentials.webhookSecret)) {
      return {
        mailbox,
        apiKey: credentials.apiKey,
        webhookSecret: credentials.webhookSecret,
      };
    }
  }
  return null;
}

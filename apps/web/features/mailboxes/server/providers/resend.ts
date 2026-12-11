import "server-only";
import { newMessageId } from "../mime";
import {
  failFromResponse,
  MailboxProviderError,
  type MailboxAdapter,
} from "./types";

const TIMEOUT_MS = 15_000;

/** Resend sends by API; incoming mail arrives through its webhook, not a sync. */
export const resendAdapter: MailboxAdapter = {
  async listFolders() {
    return [];
  },

  async send(context, email) {
    const credentials = context.credentials;
    if (credentials.provider !== "resend")
      throw new MailboxProviderError("permanent", "Not a Resend mailbox.");
    const messageId = newMessageId(email.from.address);
    const from = email.from.name
      ? `${email.from.name.replace(/["<>]/g, "")} <${email.from.address}>`
      : email.from.address;
    let response: Response;
    try {
      response = await context.fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${credentials.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [...email.to],
          ...(email.cc?.length ? { cc: [...email.cc] } : {}),
          ...(email.bcc?.length ? { bcc: [...email.bcc] } : {}),
          subject: email.subject,
          text: email.text,
          ...(email.html ? { html: email.html } : {}),
          headers: {
            "Message-ID": messageId,
            ...(email.inReplyTo
              ? {
                  "In-Reply-To": email.inReplyTo,
                  References: (email.references?.length
                    ? email.references
                    : [email.inReplyTo]
                  ).join(" "),
                }
              : {}),
            ...(email.headers ?? {}),
          },
          ...(email.attachments?.length
            ? {
                attachments: email.attachments.map((attachment) => ({
                  filename: attachment.filename,
                  content: attachment.content.toString("base64"),
                  content_type: attachment.contentType,
                })),
              }
            : {}),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new MailboxProviderError(
        "temporary",
        error instanceof Error ? error.message : "Resend is unreachable.",
      );
    }
    if (!response.ok)
      await failFromResponse(response, "Sending through Resend");
    return messageId;
  },

  async sync(_context, state) {
    return { messages: [], syncState: state ?? {} };
  },
};

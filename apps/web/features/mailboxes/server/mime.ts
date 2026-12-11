import { randomUUID } from "node:crypto";
import MailComposer from "nodemailer/lib/mail-composer";
import PostalMime, { type Email } from "postal-mime";

/** One outgoing message, independent of the provider that sends it. */
export type OutgoingEmail = {
  from: { address: string; name: string | null };
  to: readonly string[];
  cc?: readonly string[];
  /** Never written to the headers a recipient sees; see `composeRawEmail`. */
  bcc?: readonly string[];
  subject: string;
  text: string;
  html?: string;
  /** Message-ID of the message this replies to, angle brackets included. */
  inReplyTo?: string;
  references?: readonly string[];
  attachments?: readonly {
    filename: string;
    content: Buffer;
    contentType: string;
  }[];
  /** Extra headers, e.g. List-Unsubscribe on campaign mail. */
  headers?: Readonly<Record<string, string>>;
};

/** An incoming message reduced to what the Inbox needs. */
export type InboundEmail = {
  from: string;
  fromName: string | null;
  to: string[];
  subject: string;
  /** RFC Message-ID with angle brackets, or null when the sender omitted it. */
  messageId: string | null;
  inReplyTo: string | null;
  text: string;
  /** Lowercased header names to their first value. */
  headers: Record<string, string>;
  attachments: { name: string; mime: string; bytes: Buffer }[];
};

function domainOf(address: string): string {
  return address.split("@")[1] || "localhost";
}

export function newMessageId(fromAddress: string): string {
  return `<${randomUUID()}@${domainOf(fromAddress)}>`;
}

/** Every address the message is delivered to: To, Cc and Bcc. */
export function envelopeRecipients(email: OutgoingEmail): string[] {
  return [...email.to, ...(email.cc ?? []), ...(email.bcc ?? [])];
}

/**
 * Builds the RFC 5322 bytes Gmail's API, Graph and IMAP APPEND take. The Bcc
 * header is left out unless `keepBcc` is set, for providers (Gmail, Graph) that
 * read it to address the message and remove it before delivery; a raw SMTP
 * send passes the Bcc addresses in the envelope instead, so no recipient can
 * see them.
 */
export async function composeRawEmail(
  email: OutgoingEmail,
  messageId: string = newMessageId(email.from.address),
  options: { keepBcc?: boolean } = {},
): Promise<Buffer> {
  const composer = new MailComposer({
    from: email.from.name
      ? { name: email.from.name, address: email.from.address }
      : email.from.address,
    to: [...email.to],
    ...(email.cc?.length ? { cc: [...email.cc] } : {}),
    ...(email.bcc?.length ? { bcc: [...email.bcc] } : {}),
    subject: email.subject,
    text: email.text,
    ...(email.html ? { html: email.html } : {}),
    messageId,
    ...(email.inReplyTo ? { inReplyTo: email.inReplyTo } : {}),
    ...(email.references?.length
      ? { references: [...email.references] }
      : email.inReplyTo
        ? { references: [email.inReplyTo] }
        : {}),
    ...(email.headers ? { headers: { ...email.headers } } : {}),
    attachments: (email.attachments ?? []).map((attachment) => ({
      filename: attachment.filename,
      content: attachment.content,
      contentType: attachment.contentType,
    })),
  });
  const message = composer.compile();
  message.keepBcc = options.keepBcc === true;
  return message.build();
}

function firstAddress(email: Email): { address: string; name: string | null } {
  const from = email.from;
  if (from && "address" in from && from.address) {
    return { address: from.address.toLowerCase(), name: from.name || null };
  }
  return { address: "", name: null };
}

function addresses(list: Email["to"]): string[] {
  const out: string[] = [];
  for (const entry of list ?? []) {
    if (entry.address) out.push(entry.address.toLowerCase());
    for (const member of entry.group ?? []) {
      if (member.address) out.push(member.address.toLowerCase());
    }
  }
  return out;
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

const REPLY_SEPARATORS = [
  /^On .{1,200} wrote:$/m,
  /^-{2,}\s*Original Message\s*-{2,}$/im,
  /^_{10,}$/m,
  /^From: .+$\n^(Sent|Date): .+$/m,
];

/**
 * Keeps the new part of a reply: the quoted history below the usual
 * separators is already in the conversation.
 */
export function stripQuotedReply(text: string): string {
  let cut = text.length;
  for (const pattern of REPLY_SEPARATORS) {
    const match = pattern.exec(text);
    if (match && match.index > 0 && match.index < cut) cut = match.index;
  }
  const kept = text
    .slice(0, cut)
    .split("\n")
    .filter((line) => !line.startsWith(">"))
    .join("\n")
    .trim();
  return kept || text.trim();
}

function toBuffer(content: ArrayBuffer | Uint8Array | string): Buffer {
  if (typeof content === "string") return Buffer.from(content, "utf8");
  if (content instanceof Uint8Array) return Buffer.from(content);
  return Buffer.from(new Uint8Array(content));
}

/** Parses raw message bytes from Gmail, IMAP or a Graph MIME download. */
export async function parseRawEmail(
  raw: Buffer | string,
): Promise<InboundEmail> {
  const email = await PostalMime.parse(
    typeof raw === "string" ? raw : new Uint8Array(raw),
  );
  const headers: Record<string, string> = {};
  for (const header of email.headers) {
    if (!(header.key in headers)) headers[header.key] = header.value;
  }
  const from = firstAddress(email);
  const body = email.text?.trim()
    ? email.text
    : htmlToPlainText(email.html ?? "");
  return {
    from: from.address,
    fromName: from.name,
    to: [...addresses(email.to), ...addresses(email.cc)],
    subject: (email.subject ?? "").trim(),
    messageId: email.messageId ?? null,
    inReplyTo: email.inReplyTo ?? null,
    text: stripQuotedReply(body),
    headers,
    attachments: email.attachments
      .filter((attachment) => attachment.disposition !== "inline")
      .map((attachment) => ({
        name: attachment.filename ?? "attachment",
        mime: attachment.mimeType,
        bytes: toBuffer(attachment.content),
      })),
  };
}

const AUTOMATED_SENDER =
  /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?|notifications?)([+._-].*)?@/i;

/**
 * Mail no person wrote: auto-replies, bounces, newsletters and our own sends.
 * It is never answered automatically and never opens a conversation, so two
 * auto-responders can't loop.
 */
export function isAutomatedEmail(
  email: Pick<InboundEmail, "from" | "headers">,
  mailboxAddress: string,
): boolean {
  const from = email.from.toLowerCase();
  if (!from) return true;
  if (from === mailboxAddress.toLowerCase()) return true;
  if (AUTOMATED_SENDER.test(from)) return true;
  const header = (name: string) => (email.headers[name] ?? "").toLowerCase();
  const autoSubmitted = header("auto-submitted");
  if (autoSubmitted && autoSubmitted !== "no") return true;
  if (["bulk", "list", "junk", "auto_reply"].includes(header("precedence")))
    return true;
  if (header("list-id") || header("list-unsubscribe")) return true;
  if (header("x-auto-response-suppress").includes("all")) return true;
  if (header("x-autoreply") || header("x-autorespond")) return true;
  return false;
}

/**
 * The dedupe key of an incoming email. Its RFC Message-ID is the same in every
 * mailbox, so one email cc'd to two connected mailboxes is stored once; the
 * provider's own id is the fallback for mail without one.
 */
export function inboxMessageKey(email: {
  messageId: string | null;
  providerMessageId: string;
}): string {
  const messageId = email.messageId?.trim().replace(/^<|>$/g, "");
  return messageId && messageId.length <= 900
    ? `msgid:${messageId.toLowerCase()}`
    : email.providerMessageId;
}

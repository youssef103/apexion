import { ORPCError } from "@orpc/server";
import type { StoredEmailDetails } from "@systemcraft/db";
import {
  EMAIL_HTML_MAX_LENGTH,
  emailFromNameSchema,
  emailRecipientsSchema,
  resolveMergeTokensInHtml,
  type MergeContext,
} from "@systemcraft/shared";
import {
  emailHtmlToText,
  isEmailHtmlEmpty,
  sanitizeEmailHtml,
} from "@/lib/email/email-html";
import { resolveOutgoingEmail } from "./outgoing-email-merge";

export type ComposeEmailInput = {
  subject?: string;
  /** Plain text; used when there is no HTML or the HTML holds nothing. */
  body: string;
  bodyHtml?: string | undefined;
  cc?: readonly string[] | undefined;
  bcc?: readonly string[] | undefined;
  fromName?: string | undefined;
};

export type ComposedEmail = {
  subject?: string;
  /** The text alternative; the whole message when `bodyHtml` is null. */
  body: string;
  /** Sanitized, merge fields filled in; null for a plain-text email. */
  bodyHtml: string | null;
  cc: string[];
  bcc: string[];
  fromName: string | null;
};

const HEADER_BREAKS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g;

/**
 * Cc or Bcc as it is stored and sent: every address validated again with the
 * shared schema (which refuses line breaks), lowercased, listed once, and
 * without the addresses already in To or, for Bcc, in Cc.
 */
export function normalizeRecipients(
  list: readonly string[] | undefined,
  exclude: readonly string[],
): string[] {
  const taken = new Set(exclude.map((address) => address.toLowerCase()));
  const kept: string[] = [];
  for (const address of emailRecipientsSchema.parse([...(list ?? [])])) {
    if (taken.has(address)) continue;
    taken.add(address);
    kept.push(address);
  }
  return kept;
}

/**
 * Turns what the composer sent into what is stored and delivered, entirely on
 * the server. Merge fields are filled for this one contact (inserted values
 * are HTML-escaped; a value in a link is percent-encoded), the HTML is then
 * sanitized (so a value can never add markup), and the plain-text alternative
 * is written from the sanitized HTML. The subject is one line; the sender name
 * and every address are validated again, so no field can carry a header break.
 * Cc and Bcc go to the people typed there and are not Do Not Disturb checked:
 * only the contact the email is for is.
 */
export function composeOutgoingEmail(
  input: ComposeEmailInput,
  merge: MergeContext,
  to: string,
): ComposedEmail {
  const plain = resolveOutgoingEmail(
    {
      body: input.body,
      ...(input.subject === undefined ? {} : { subject: input.subject }),
    },
    merge,
  );
  const subject = plain.subject?.replace(HEADER_BREAKS, " ").trim();
  const cc = normalizeRecipients(input.cc, [to]);
  const common = {
    ...(subject === undefined ? {} : { subject }),
    cc,
    bcc: normalizeRecipients(input.bcc, [to, ...cc]),
    fromName: input.fromName ? emailFromNameSchema.parse(input.fromName) : null,
  };

  if (input.bodyHtml?.trim()) {
    const html = sanitizeEmailHtml(
      resolveMergeTokensInHtml(input.bodyHtml, {
        ...merge,
        onMissing: "fallback",
      }),
    );
    if (html.length > EMAIL_HTML_MAX_LENGTH) {
      throw new ORPCError("BAD_REQUEST", {
        message: "The email is too long once merge fields are filled in.",
      });
    }
    if (!isEmailHtmlEmpty(html)) {
      return { ...common, body: emailHtmlToText(html), bodyHtml: html };
    }
  }
  return { ...common, body: plain.body, bodyHtml: null };
}

/** What is saved with the message, or undefined for a plain email without extras. */
export function storedEmailDetails(
  composed: ComposedEmail,
): StoredEmailDetails | undefined {
  if (
    !composed.bodyHtml &&
    !composed.cc.length &&
    !composed.bcc.length &&
    !composed.fromName
  ) {
    return undefined;
  }
  return {
    bodyHtml: composed.bodyHtml,
    cc: composed.cc,
    bcc: composed.bcc,
    fromName: composed.fromName,
  };
}

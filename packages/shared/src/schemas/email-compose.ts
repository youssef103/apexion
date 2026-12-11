import * as z from "zod";
import { emailSchema } from "./auth.ts";

/** Most addresses one of the Cc and Bcc fields may hold. */
export const EMAIL_RECIPIENT_LIMIT = 10;
export const EMAIL_FROM_NAME_MAX_LENGTH = 100;
/** The sanitized HTML body, before and after merge fields are filled in. */
export const EMAIL_HTML_MAX_LENGTH = 100_000;
export const EMAIL_ADDRESS_MAX_LENGTH = 254;

// CR, LF and the other control characters are how a header gets injected.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/** True when the text holds a line break or another control character. */
export function hasHeaderBreak(value: string): boolean {
  return CONTROL_CHARACTERS.test(value);
}

export const headerSafeMessage = "Remove line breaks and control characters.";

/** One line of text that is safe to put in a mail header (a subject). */
export function headerSafeText(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .refine((value) => !hasHeaderBreak(value), { error: headerSafeMessage });
}

export const emailAddressSchema = emailSchema
  .refine((value) => value.length <= EMAIL_ADDRESS_MAX_LENGTH, {
    error: "Enter a valid email address.",
  })
  .refine((value) => !hasHeaderBreak(value), { error: headerSafeMessage });

export const emailRecipientsSchema = z
  .array(emailAddressSchema)
  .max(EMAIL_RECIPIENT_LIMIT, {
    error: `Use at most ${EMAIL_RECIPIENT_LIMIT} addresses.`,
  });

export const emailFromNameSchema = headerSafeText(EMAIL_FROM_NAME_MAX_LENGTH)
  .min(1)
  .refine((value) => !/[<>"]/.test(value), {
    error: "Remove the characters < > and quotes.",
  });

/** What an owner's email may carry beyond a plain body. All optional. */
export const outgoingEmailFields = {
  /** Editor HTML. The server sanitizes it and writes the plain-text version. */
  bodyHtml: z.string().max(EMAIL_HTML_MAX_LENGTH).optional(),
  cc: emailRecipientsSchema.optional(),
  bcc: emailRecipientsSchema.optional(),
  /** Overrides the mailbox's display name for this email only. */
  fromName: emailFromNameSchema.optional(),
};

/** The email-only details stored and returned with a sent message. */
export const messageEmailSchema = z.object({
  bodyHtml: z.string().nullable(),
  cc: z.array(z.string()),
  bcc: z.array(z.string()),
  fromName: z.string().nullable(),
});
export type MessageEmail = z.infer<typeof messageEmailSchema>;

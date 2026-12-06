import * as z from "zod";
import { marketingEmailProviderSchema } from "./marketing.ts";

/** Same ceilings as a stored email template, so any saved design can be tested. */
export const EMAIL_TEST_SEND_MAX_HTML = 200_000;
export const EMAIL_TEST_SEND_MAX_TEXT = 100_000;

/**
 * One-off test of an email design. The recipient is never a CRM contact; merge
 * fields are filled from a sample contact only, and the server decides which
 * addresses are allowed.
 */
export const sendMarketingTestEmailSchema = z.object({
  provider: marketingEmailProviderSchema,
  to: z.email().max(254),
  subject: z.string().trim().min(1).max(300),
  html: z.string().min(1).max(EMAIL_TEST_SEND_MAX_HTML),
  text: z.string().max(EMAIL_TEST_SEND_MAX_TEXT).nullable().default(null),
  /**
   * The CRM contact whose data fills merge fields (`{{contact.first_name}}`)
   * in the test copy. Omitted: a generic sample contact. The copy still goes
   * only to the signed-in user's own address.
   */
  sampleContactId: z.string().uuid().optional(),
});
export type SendMarketingTestEmailInput = z.input<
  typeof sendMarketingTestEmailSchema
>;

/**
 * Outcomes are returned, not thrown, so the UI can map each to a translated
 * message: `simulated` means no provider credentials are stored, `unsupported`
 * means the provider has no single-address send for custom HTML.
 */
export const marketingTestEmailStatusSchema = z.enum([
  "sent",
  "simulated",
  "unsupported",
  "rate_limited",
  "recipient_not_allowed",
  "failed",
]);
export type MarketingTestEmailStatus = z.infer<
  typeof marketingTestEmailStatusSchema
>;

export const marketingTestEmailResultSchema = z.object({
  status: marketingTestEmailStatusSchema,
  retryAfterSeconds: z.number().int().nonnegative().optional(),
  /** Provider explanation for `failed` and `unsupported`. Never contains tokens. */
  message: z.string().max(500).optional(),
});
export type MarketingTestEmailResult = z.infer<
  typeof marketingTestEmailResultSchema
>;

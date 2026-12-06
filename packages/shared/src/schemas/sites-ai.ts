import * as z from "zod";
import { siteTemplateSectionSchema } from "./sites-templates.ts";

// ---------------------------------------------------------------------------
// Limits and quota

/** Requests per workspace per calendar month (UTC) unless the env overrides it. */
export const SITE_AI_DEFAULT_MONTHLY_LIMIT = 200;
export const SITE_AI_MAX_MONTHLY_LIMIT = 100_000;

/** Bursts per workspace, enforced with the shared fixed-window limiter. */
export const SITE_AI_BURST_LIMIT = { limit: 10, windowMs: 60_000 } as const;

export const SITE_AI_LIMITS = {
  prompt: 1_000,
  instruction: 300,
  contextField: 200,
  contextText: 2_000,
  rewriteText: 5_000,
  seoContent: 6_000,
  translateItems: 60,
  translateItemChars: 5_000,
  translateTotalChars: 8_000,
  seoTitle: 60,
  seoDescription: 160,
  sectionBlocks: 12,
  sectionColumns: 3,
  blockText: 2_000,
  headingText: 200,
  buttonText: 60,
  sectionName: 120,
} as const;

/**
 * Parses the optional env override. Anything that is not a whole number in
 * 0..SITE_AI_MAX_MONTHLY_LIMIT falls back to the default; 0 disables AI.
 */
export function resolveSiteAiMonthlyLimit(
  raw: string | undefined | null,
): number {
  if (typeof raw !== "string" || !/^\d{1,6}$/.test(raw.trim())) {
    return SITE_AI_DEFAULT_MONTHLY_LIMIT;
  }
  const value = Number(raw.trim());
  return value <= SITE_AI_MAX_MONTHLY_LIMIT
    ? value
    : SITE_AI_DEFAULT_MONTHLY_LIMIT;
}

/** The quota period, a UTC calendar month as `YYYY-MM`. */
export function siteAiPeriod(now: Date): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** When the quota period containing `now` resets (UTC, ISO 8601). */
export function siteAiResetsAt(now: Date): string {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
  ).toISOString();
}

export const siteAiUsageSchema = z
  .object({
    used: z.number().int().min(0),
    limit: z.number().int().min(0),
    resetsAt: z.string(),
  })
  .strict();
export type SiteAiUsage = z.infer<typeof siteAiUsageSchema>;

// ---------------------------------------------------------------------------
// Shared input pieces

/** Client-generated idempotency key: a retried request is never charged twice. */
export const siteAiRequestIdSchema = z
  .string()
  .min(8)
  .max(80)
  .regex(/^[A-Za-z0-9_-]+$/);

/** BCP 47 style tag such as `en`, `ar`, `pt-BR`. */
export const siteAiLocaleSchema = z
  .string()
  .trim()
  .regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/);

export const SITE_AI_TONES = [
  "professional",
  "friendly",
  "persuasive",
  "concise",
  "playful",
  "formal",
] as const;
export const siteAiToneSchema = z.enum(SITE_AI_TONES);
export type SiteAiTone = z.infer<typeof siteAiToneSchema>;

/** Block types whose `content` the AI may write or rewrite. */
export const SITE_AI_TEXT_BLOCK_TYPES = [
  "heading",
  "text",
  "button",
  "testimonial",
  "faq",
] as const;
export const siteAiTextBlockTypeSchema = z.enum(SITE_AI_TEXT_BLOCK_TYPES);
export type SiteAiTextBlockType = z.infer<typeof siteAiTextBlockTypeSchema>;

const contextField = z.string().trim().max(SITE_AI_LIMITS.contextField);

// ---------------------------------------------------------------------------
// aiGenerateSection

export const aiGenerateSectionInputSchema = z
  .object({
    requestId: siteAiRequestIdSchema,
    prompt: z.string().trim().min(3).max(SITE_AI_LIMITS.prompt),
    locale: siteAiLocaleSchema.default("en"),
    tone: siteAiToneSchema.optional(),
    /**
     * Merge fields the section may use, as ids (`custom_fields.tier`) or
     * tokens (`{{custom_fields.tier}}`). The standard contact fields are
     * always allowed; any other token the model writes is removed.
     */
    mergeTokens: z.array(z.string().max(160)).max(60).optional(),
    context: z
      .object({
        siteName: contextField.optional(),
        pageName: contextField.optional(),
        siteKind: contextField.optional(),
        /** Existing page copy the new section should stay consistent with. */
        pageText: z.string().max(SITE_AI_LIMITS.contextText).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type AiGenerateSectionInput = z.input<
  typeof aiGenerateSectionInputSchema
>;

export const aiGenerateSectionResultSchema = z
  .object({
    /** A schema-valid section with fresh ids; style values already sanitized. */
    section: siteTemplateSectionSchema,
    usage: siteAiUsageSchema,
  })
  .strict();
export type AiGenerateSectionResult = z.infer<
  typeof aiGenerateSectionResultSchema
>;

// ---------------------------------------------------------------------------
// aiRewrite

export const aiRewriteInputSchema = z
  .object({
    requestId: siteAiRequestIdSchema,
    blockType: siteAiTextBlockTypeSchema,
    text: z.string().min(1).max(SITE_AI_LIMITS.rewriteText),
    instruction: z.string().trim().max(SITE_AI_LIMITS.instruction).optional(),
    tone: siteAiToneSchema.optional(),
    locale: siteAiLocaleSchema.default("en"),
  })
  .strict();
export type AiRewriteInput = z.input<typeof aiRewriteInputSchema>;

export const aiRewriteResultSchema = z
  .object({
    /** Plain text for the same block type, ready to store as block content. */
    text: z.string(),
    usage: siteAiUsageSchema,
  })
  .strict();
export type AiRewriteResult = z.infer<typeof aiRewriteResultSchema>;

// ---------------------------------------------------------------------------
// aiSeo

export const aiSeoInputSchema = z
  .object({
    requestId: siteAiRequestIdSchema,
    pageName: contextField.optional(),
    siteName: contextField.optional(),
    content: z.string().min(1).max(SITE_AI_LIMITS.seoContent),
    locale: siteAiLocaleSchema.default("en"),
  })
  .strict();
export type AiSeoInput = z.input<typeof aiSeoInputSchema>;

export const aiSeoResultSchema = z
  .object({
    title: z.string().max(SITE_AI_LIMITS.seoTitle),
    description: z.string().max(SITE_AI_LIMITS.seoDescription),
    usage: siteAiUsageSchema,
  })
  .strict();
export type AiSeoResult = z.infer<typeof aiSeoResultSchema>;

// ---------------------------------------------------------------------------
// aiTranslate

export const aiTranslateInputSchema = z
  .object({
    requestId: siteAiRequestIdSchema,
    texts: z
      .array(z.string().max(SITE_AI_LIMITS.translateItemChars))
      .min(1)
      .max(SITE_AI_LIMITS.translateItems)
      .refine(
        (texts) =>
          texts.reduce((sum, text) => sum + text.length, 0) <=
          SITE_AI_LIMITS.translateTotalChars,
        { error: "There is too much text to translate at once." },
      ),
    targetLocale: siteAiLocaleSchema,
    sourceLocale: siteAiLocaleSchema.optional(),
  })
  .strict();
export type AiTranslateInput = z.input<typeof aiTranslateInputSchema>;

export const aiTranslateResultSchema = z
  .object({
    /** Same length and order as the input `texts`. */
    texts: z.array(z.string()),
    usage: siteAiUsageSchema,
  })
  .strict();
export type AiTranslateResult = z.infer<typeof aiTranslateResultSchema>;

// ---------------------------------------------------------------------------
// Failures the UI can render

export const SITE_AI_FAILURE_REASONS = [
  "invalid_output",
  "provider_error",
  "timeout",
  "unavailable",
  "duplicate_request",
] as const;
export const siteAiFailureReasonSchema = z.enum(SITE_AI_FAILURE_REASONS);
export type SiteAiFailureReason = z.infer<typeof siteAiFailureReasonSchema>;

import { z } from "zod";
import { parseRecurrence } from "../social-recurrence";
import { marketingListInputSchema, marketingSocialPlatformSchema } from "./marketing";

const idSchema = z.string().uuid();

/** How a network connects: OAuth redirect, app password form, or pasted token. */
export const socialConnectModeSchema = z.enum([
  "oauth",
  "app_password",
  "internal",
  "manual",
]);
export type SocialConnectMode = z.infer<typeof socialConnectModeSchema>;

export const socialProviderStatusSchema = z.object({
  platform: marketingSocialPlatformSchema,
  mode: socialConnectModeSchema,
  /** False when the developer-app env vars for this network are missing. */
  configured: z.boolean(),
  /** What an admin must set when `configured` is false. */
  missingEnv: z.array(z.string()),
  supportsSchedule: z.boolean(),
  supportsMedia: z.boolean(),
  supportsInsights: z.boolean(),
  /** Hard content limit used for composer validation and previews. */
  maxContentLength: z.number().int(),
  maxMedia: z.number().int(),
  requiresMedia: z.boolean(),
});
export type SocialProviderStatus = z.infer<typeof socialProviderStatusSchema>;

export const startSocialOAuthSchema = z.object({
  platform: marketingSocialPlatformSchema,
  /** Reconnecting an existing account keeps its id. */
  accountId: idSchema.optional(),
});
export const startSocialOAuthResultSchema = z.object({ url: z.url() });

export const connectBlueskySchema = z.object({
  identifier: z.string().trim().min(1).max(255),
  appPassword: z.string().min(1).max(255),
});

export const socialApprovalStateSchema = z.enum([
  "none",
  "pending",
  "approved",
  "rejected",
]);

export const rruleSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .superRefine((value, ctx) => {
    const parsed = parseRecurrence(value);
    if (!parsed.ok) ctx.addIssue({ code: "custom", message: parsed.error });
  });

/**
 * Partial post update. Deliberately not `create.partial()`: zod keeps `.default()`
 * values on partials, which would silently reset status/media/schedule on every edit.
 */
export const updateMarketingSocialPostSchema = z.object({
  accountId: idSchema.optional(),
  content: z.string().trim().min(1).max(10_000).optional(),
  mediaUrls: z.array(z.url().max(2000)).max(10).optional(),
  status: z.enum(["draft", "scheduled"]).optional(),
  scheduledAt: z.iso.datetime({ offset: true }).nullable().optional(),
  categoryId: idSchema.nullable().optional(),
  firstComment: z.string().trim().max(2000).nullable().optional(),
  timezone: z.string().max(80).nullable().optional(),
  recurrenceRule: rruleSchema.nullable().optional(),
});

/** Post list filters; the date range applies to `scheduledAt`. */
export const listMarketingSocialPostsInputSchema = marketingListInputSchema.extend({
  status: z.enum(["draft", "scheduled", "publishing", "published", "failed"]).optional(),
  accountId: idSchema.optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});

/** Create one post per account; posts created together share a `groupId`. */
export const createMarketingSocialPostsSchema = z.object({
  accountIds: z.array(idSchema).min(1).max(20),
  content: z.string().trim().min(1).max(10_000),
  mediaUrls: z.array(z.url().max(2000)).max(10).default([]),
  status: z.enum(["draft", "scheduled"]).default("draft"),
  scheduledAt: z.iso.datetime({ offset: true }).nullable().default(null),
  timezone: z.string().max(80).nullable().default(null),
  firstComment: z.string().trim().max(2000).nullable().default(null),
  categoryId: idSchema.nullable().default(null),
  recurrenceRule: rruleSchema.nullable().default(null),
  requireApproval: z.boolean().default(false),
  /** Network-specific text, keyed by account id. */
  overrides: z
    .record(idSchema, z.object({ content: z.string().trim().min(1).max(10_000) }))
    .default({}),
});

export const decideSocialPostSchema = z.object({
  id: idSchema,
  decision: z.enum(["approve", "reject", "request"]),
});

// Categories and queue ------------------------------------------------------

export const marketingSocialCategorySchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: z.string(),
  color: z.string().nullable(),
  createdAt: z.string(),
});
export const createSocialCategorySchema = z.object({
  name: z.string().trim().min(1).max(80),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .nullable()
    .default(null),
});

export const marketingSocialQueueSlotSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  categoryId: idSchema,
  accountId: idSchema.nullable(),
  weekday: z.number().int().min(0).max(6),
  minuteOfDay: z.number().int().min(0).max(1439),
});
export type MarketingSocialQueueSlot = z.infer<typeof marketingSocialQueueSlotSchema>;
export const setSocialQueueSlotsSchema = z.object({
  categoryId: idSchema,
  slots: z
    .array(
      z.object({
        accountId: idSchema.nullable().default(null),
        weekday: z.number().int().min(0).max(6),
        minuteOfDay: z.number().int().min(0).max(1439),
      }),
    )
    .max(100),
});
/** Adds a post to a category's queue; the tick assigns the next free slot. */
export const enqueueSocialPostSchema = z.object({
  categoryId: idSchema,
  accountIds: z.array(idSchema).min(1).max(20),
  content: z.string().trim().min(1).max(10_000),
  mediaUrls: z.array(z.url().max(2000)).max(10).default([]),
});

// RSS -----------------------------------------------------------------------

export const marketingSocialRssFeedSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  url: z.string(),
  accountIds: z.array(idSchema),
  template: z.string(),
  active: z.boolean(),
  lastCheckedAt: z.string().nullable(),
  lastItemGuid: z.string().nullable(),
  lastError: z.string().nullable(),
  createdAt: z.string(),
});
export const createSocialRssFeedSchema = z.object({
  url: z.url().max(2000),
  accountIds: z.array(idSchema).min(1).max(20),
  template: z.string().trim().min(1).max(1000).default("{{title}} {{link}}"),
});
export const setSocialRssFeedActiveSchema = z.object({
  id: idSchema,
  active: z.boolean(),
});

// Invites -------------------------------------------------------------------

export const marketingSocialInviteSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  email: z.string(),
  status: z.enum(["pending", "used", "expired", "revoked"]),
  expiresAt: z.string(),
  usedAt: z.string().nullable(),
  createdAt: z.string(),
});
export const createSocialInviteSchema = z.object({
  email: z.email().max(255),
});
export const createSocialInviteResultSchema = z.object({
  invite: marketingSocialInviteSchema,
  /** One-time link; shown once and never stored in clear text. */
  link: z.url(),
  emailed: z.boolean(),
});

// Bulk CSV ------------------------------------------------------------------

/**
 * CSV columns: content, scheduled_at (ISO 8601), platform, account (name or
 * external id, optional), media_urls (space or pipe separated, optional),
 * category (optional).
 */
export const bulkImportSocialPostsSchema = z.object({
  csv: z.string().min(1).max(1_000_000),
  /** Validate and return per-row results without creating anything. */
  dryRun: z.boolean().default(true),
});
export const bulkImportRowResultSchema = z.object({
  row: z.number().int(),
  ok: z.boolean(),
  error: z.string().nullable(),
  preview: z
    .object({
      platform: z.string(),
      scheduledAt: z.string().nullable(),
      content: z.string(),
    })
    .nullable(),
});
export const bulkImportSocialPostsResultSchema = z.object({
  dryRun: z.boolean(),
  total: z.number().int(),
  created: z.number().int(),
  rows: z.array(bulkImportRowResultSchema),
});
export type BulkImportSocialPostsResult = z.infer<typeof bulkImportSocialPostsResultSchema>;

// Analytics -----------------------------------------------------------------

export const marketingSocialMetricSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  postId: idSchema,
  impressions: z.number().int(),
  clicks: z.number().int(),
  likes: z.number().int(),
  comments: z.number().int(),
  shares: z.number().int(),
  fetchedAt: z.string(),
});
export const socialAnalyticsOverviewSchema = z.object({
  totals: z.object({
    posts: z.number().int(),
    published: z.number().int(),
    failed: z.number().int(),
    impressions: z.number().int(),
    clicks: z.number().int(),
    engagements: z.number().int(),
  }),
  /** Latest snapshot per post. */
  metrics: z.array(marketingSocialMetricSchema),
  byPlatform: z.array(
    z.object({
      platform: z.string(),
      published: z.number().int(),
      impressions: z.number().int(),
      clicks: z.number().int(),
      engagements: z.number().int(),
    }),
  ),
});

/** The once-a-minute social publish pass, called by the jobs function. */
export const SOCIAL_TICK_PATH = "/api/internal/social/tick";

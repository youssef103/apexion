import * as z from "zod";
import { featureFlagSchema } from "./features.ts";

// ---------------------------------------------------------------------------
// Area registry

/**
 * One entry per Marketing tab. `flag` guards the tab's pages and procedures;
 * `slug` is the dashboard URL segment. The order matches GHL's tab bar.
 */
export const MARKETING_AREAS = [
  { slug: "social-planner", label: "Social Planner", flag: "socialPlanner" },
  { slug: "emails", label: "Emails", flag: "marketingEmails" },
  { slug: "snippets", label: "Snippets", flag: "snippets" },
  {
    slug: "countdown-timers",
    label: "Countdown Timers",
    flag: "countdownTimers",
  },
  { slug: "trigger-links", label: "Trigger Links", flag: "triggerLinks" },
  { slug: "brand-boards", label: "Brand Boards", flag: "brandBoards" },
  { slug: "ad-manager", label: "Ad Manager", flag: "adManager" },
] as const satisfies readonly {
  slug: string;
  label: string;
  flag: z.infer<typeof featureFlagSchema>;
}[];

export type MarketingArea = (typeof MARKETING_AREAS)[number];
export type MarketingAreaSlug = MarketingArea["slug"];

export const marketingAreaSchema = z.enum([
  "social-planner",
  "emails",
  "snippets",
  "countdown-timers",
  "trigger-links",
  "brand-boards",
  "ad-manager",
]);

export function marketingFlagForArea(slug: MarketingAreaSlug) {
  return MARKETING_AREAS.find((area) => area.slug === slug)!.flag;
}

// ---------------------------------------------------------------------------
// Shared pieces

const idSchema = z.string().uuid();
// Matches the narrowest name column (varchar(120)) across Marketing tables.
const nameSchema = z.string().trim().min(1).max(120);
const urlSchema = z.url().max(2000);
const htmlSchema = z.string().max(200_000);

/** Per-area list inputs; each area owns its own sort keys. */
export const marketingListInputSchema = z.object({
  page: z.number().int().min(1).max(10_000).default(1),
  pageSize: z.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(200).optional(),
});

export function marketingPageResultSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
  });
}

export const marketingEmailProviderSchema = z.enum([
  "loops",
  "brevo",
  "customerio",
  "mailchimp",
]);
export type MarketingEmailProvider = z.infer<
  typeof marketingEmailProviderSchema
>;

export const marketingSocialPlatformSchema = z.enum([
  "facebook",
  "instagram",
  "linkedin",
  "tiktok",
  "youtube",
  "pinterest",
  "threads",
  "bluesky",
  "gbp",
  "community",
]);
export const marketingAdPlatformSchema = z.enum(["meta", "google", "linkedin"]);

// ---------------------------------------------------------------------------
// Snippets

export const marketingSnippetTypeSchema = z.enum(["text", "email"]);

export const marketingSnippetSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  folderId: idSchema.nullable(),
  name: z.string(),
  subject: z.string().nullable(),
  body: z.string(),
  type: marketingSnippetTypeSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingSnippet = z.infer<typeof marketingSnippetSchema>;

export const createMarketingSnippetSchema = z.object({
  name: nameSchema,
  subject: z.string().max(160).nullable().default(null),
  body: z.string().max(20_000),
  type: marketingSnippetTypeSchema.default("text"),
  folderId: idSchema.nullable().default(null),
});

export const updateMarketingSnippetSchema = z.object({
  name: nameSchema.optional(),
  subject: z.string().max(160).nullable().optional(),
  body: z.string().max(20_000).optional(),
  type: marketingSnippetTypeSchema.optional(),
  folderId: idSchema.nullable().optional(),
});

export const marketingSnippetFolderSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: z.string(),
  createdAt: z.string(),
});

export const createMarketingSnippetFolderSchema = z.object({
  name: nameSchema,
});

// ---------------------------------------------------------------------------
// Trigger links

export const marketingTriggerLinkSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: z.string(),
  url: z.string(),
  clicks: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingTriggerLink = z.infer<typeof marketingTriggerLinkSchema>;

const triggerLinkFields = {
  name: nameSchema,
  url: urlSchema,
};

export const createMarketingTriggerLinkSchema = z.object(triggerLinkFields);
export const updateMarketingTriggerLinkSchema = z
  .object(triggerLinkFields)
  .partial();

// ---------------------------------------------------------------------------
// Countdown timers

export const COUNTDOWN_TEMPLATES = [
  { id: "minimalist", label: "Minimalist" },
  { id: "simple", label: "Simple Timer" },
  { id: "progress", label: "Progress Timer" },
  { id: "ring", label: "Timer Ring" },
] as const;

export const marketingCountdownTimerSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: z.string(),
  template: z.string(),
  endsAt: z.string(),
  settings: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingCountdownTimer = z.infer<
  typeof marketingCountdownTimerSchema
>;

export const createMarketingCountdownTimerSchema = z.object({
  name: nameSchema,
  template: z.enum(["minimalist", "simple", "progress", "ring"]),
  endsAt: z.iso.datetime({ offset: true }),
  settings: z.record(z.string(), z.unknown()).default({}),
});
export const updateMarketingCountdownTimerSchema =
  createMarketingCountdownTimerSchema.partial();

// ---------------------------------------------------------------------------
// Brand boards

export const BRAND_BOARD_PRESETS = [
  "blank",
  "earth",
  "lagoon",
  "elements",
  "tender",
  "desert",
  "dusk",
  "coffee",
] as const;

export const brandBoardTokensSchema = z.object({
  colors: z.array(z.object({ name: z.string(), hex: z.string() })).max(10),
  fontFamily: z.string().default("Arial"),
  styles: z
    .array(
      z.object({
        label: z.string(),
        fontFamily: z.string(),
        fontSize: z.number().int().positive(),
        fontWeight: z.number().int().positive(),
      }),
    )
    .default([]),
  logoUrl: z.string().nullable().default(null),
});
export type BrandBoardTokens = z.infer<typeof brandBoardTokensSchema>;

export const marketingBrandBoardSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: z.string(),
  tokens: brandBoardTokensSchema,
  sourceUrl: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingBrandBoard = z.infer<typeof marketingBrandBoardSchema>;

export const createMarketingBrandBoardSchema = z.object({
  name: nameSchema,
  preset: z.enum(BRAND_BOARD_PRESETS).default("blank"),
  sourceUrl: urlSchema.optional(),
});

export const updateMarketingBrandBoardSchema = z.object({
  name: nameSchema.optional(),
  tokens: brandBoardTokensSchema.optional(),
  sourceUrl: urlSchema.nullable().optional(),
});

// ---------------------------------------------------------------------------
// Email templates and campaigns

export const marketingEmailTemplateSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: z.string(),
  subject: z.string(),
  html: z.string(),
  text: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingEmailTemplate = z.infer<
  typeof marketingEmailTemplateSchema
>;

const emailTemplateFields = {
  name: nameSchema,
  subject: z.string().trim().min(1).max(300),
  html: htmlSchema,
  text: z.string().max(100_000).nullable().default(null),
};

export const createMarketingEmailTemplateSchema = z.object(emailTemplateFields);
export const updateMarketingEmailTemplateSchema = z
  .object(emailTemplateFields)
  .partial();

export const marketingEmailKindSchema = z.enum(["campaign", "sequence"]);
export const marketingEmailStatusSchema = z.enum([
  "draft",
  "scheduled",
  "sending",
  "sent",
  "failed",
]);

export const emailStatsSchema = z.object({
  sent: z.number().int().nonnegative().default(0),
  delivered: z.number().int().nonnegative().optional(),
  opens: z.number().int().nonnegative().default(0),
  clicks: z.number().int().nonnegative().default(0),
  bounces: z.number().int().nonnegative().optional(),
  unsubscribes: z.number().int().nonnegative().optional(),
  series: z.record(z.string(), z.array(z.number())).optional(),
});

export const marketingEmailCampaignSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: z.string(),
  subject: z.string(),
  html: z.string(),
  text: z.string().nullable(),
  previewText: z.string().nullable(),
  senderName: z.string().nullable(),
  senderEmail: z.string().nullable(),
  kind: marketingEmailKindSchema,
  status: marketingEmailStatusSchema,
  provider: z.string().nullable(),
  providerCampaignId: z.string().nullable(),
  scheduledAt: z.string().nullable(),
  sentAt: z.string().nullable(),
  stats: emailStatsSchema.nullable(),
  lastError: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingEmailCampaign = z.infer<
  typeof marketingEmailCampaignSchema
>;

const emailCampaignFields = {
  name: nameSchema,
  subject: z.string().trim().min(1).max(300),
  html: htmlSchema,
  text: z.string().max(100_000).nullable().default(null),
  previewText: z.string().max(300).nullable().default(null),
  senderName: z.string().trim().max(120).nullable().default(null),
  senderEmail: z.email().nullable().default(null),
  kind: marketingEmailKindSchema.default("campaign"),
};

export const createMarketingEmailCampaignSchema = z.object(emailCampaignFields);
export const updateMarketingEmailCampaignSchema = z
  .object(emailCampaignFields)
  .partial();

export const sendMarketingEmailSchema = z
  .object({
    id: idSchema,
    mode: z.enum(["now", "schedule"]),
    scheduledAt: z.iso.datetime({ offset: true }).optional(),
    provider: marketingEmailProviderSchema,
    audience: z.object({
      contactIds: z.array(idSchema).max(10_000).default([]),
      listOrSegmentId: z.string().max(200).optional(),
    }),
  })
  .refine((v) => v.mode !== "schedule" || !!v.scheduledAt, {
    error: "Choose when to send the scheduled campaign.",
  });

// ---------------------------------------------------------------------------
// Social planner

export const marketingSocialAccountSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  platform: z.string(),
  externalId: z.string(),
  name: z.string(),
  status: z.enum(["connected", "disconnected", "error"]),
  capabilities: z.object({
    supportsSchedule: z.boolean(),
    supportsMedia: z.boolean(),
    supportsInsights: z.boolean(),
  }),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingSocialAccount = z.infer<
  typeof marketingSocialAccountSchema
>;

export const connectSocialAccountSchema = z.object({
  platform: marketingSocialPlatformSchema,
  externalId: z.string().trim().min(1).max(200),
  name: nameSchema,
  accessToken: z.string().min(1).max(10_000),
  refreshToken: z.string().max(10_000).optional(),
});

export const marketingSocialPostSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  accountId: idSchema,
  content: z.string(),
  mediaUrls: z.array(urlSchema),
  status: z.enum(["draft", "scheduled", "published", "failed"]),
  scheduledAt: z.string().nullable(),
  publishedAt: z.string().nullable(),
  providerPostId: z.string().nullable(),
  lastError: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingSocialPost = z.infer<typeof marketingSocialPostSchema>;

export const createMarketingSocialPostSchema = z.object({
  accountId: idSchema,
  content: z.string().trim().min(1).max(10_000),
  mediaUrls: z.array(urlSchema).max(10).default([]),
  status: z.enum(["draft", "scheduled"]).default("draft"),
  scheduledAt: z.iso.datetime({ offset: true }).nullable().default(null),
});
export const updateMarketingSocialPostSchema =
  createMarketingSocialPostSchema.partial();

// ---------------------------------------------------------------------------
// Ad manager

export const marketingAdAccountSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  platform: z.string(),
  externalId: z.string(),
  name: z.string(),
  status: z.enum(["connected", "disconnected", "error"]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingAdAccount = z.infer<typeof marketingAdAccountSchema>;

export const connectAdAccountSchema = z.object({
  platform: marketingAdPlatformSchema,
  externalId: z.string().trim().min(1).max(200),
  name: nameSchema,
  accessToken: z.string().min(1).max(10_000),
  refreshToken: z.string().max(10_000).optional(),
});

export const marketingAdCampaignSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  accountId: idSchema,
  name: z.string(),
  objective: z.string(),
  status: z.enum(["draft", "active", "paused", "removed"]),
  budget: z.number().nullable(),
  currency: z.string(),
  providerCampaignId: z.string().nullable(),
  stats: z
    .object({
      impressions: z.number().int().nonnegative().default(0),
      clicks: z.number().int().nonnegative().default(0),
      spend: z.number().nonnegative().default(0),
    })
    .nullable(),
  lastError: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingAdCampaign = z.infer<typeof marketingAdCampaignSchema>;

export const createMarketingAdCampaignSchema = z.object({
  accountId: idSchema,
  name: nameSchema,
  objective: z.string().trim().min(1).max(60),
  status: z.enum(["draft", "active", "paused"]).default("draft"),
  budget: z.number().nonnegative().max(100_000_000).nullable().default(null),
  currency: z.string().trim().min(3).max(8).default("USD"),
});
export const updateMarketingAdCampaignSchema =
  createMarketingAdCampaignSchema.partial();

// ---------------------------------------------------------------------------
// Connector metadata

export const marketingCredentialSchema = z.object({
  id: idSchema,
  provider: z.string(),
  kind: z.string(),
  accountLabel: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingCredential = z.infer<typeof marketingCredentialSchema>;

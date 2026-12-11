import * as z from "zod";
import { featureFlagSchema } from "./features.ts";
import {
  findMergeTokensInUrlOrigin,
  parseMergeTokens,
} from "../merge-fields.ts";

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
  { slug: "affiliates", label: "Affiliate Manager", flag: "affiliates" },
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
  "affiliates",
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

export const emailProviderFieldSchema = z.strictObject({
  id: z.string().min(1).max(255),
  label: z.string().min(1).max(255),
  type: z.string().min(1).max(255).optional(),
});
export type EmailProviderField = z.infer<typeof emailProviderFieldSchema>;

export const emailProviderFieldSourceSchema = z.discriminatedUnion("mode", [
  z.strictObject({
    mode: z.literal("catalog"),
    fields: z.array(emailProviderFieldSchema),
  }),
  z.strictObject({ mode: z.literal("manualKey") }),
]);
export type EmailProviderFieldSource = z.infer<
  typeof emailProviderFieldSourceSchema
>;

export const emailFieldMappingSchema = z.strictObject({
  customFieldId: idSchema,
  providerFieldId: z.string().min(1).max(255),
});
export type EmailFieldMapping = z.infer<typeof emailFieldMappingSchema>;
export const emailFieldMappingsSchema = z
  .array(emailFieldMappingSchema)
  .max(100)
  .refine(
    (mappings) =>
      new Set(mappings.map((mapping) => mapping.customFieldId)).size ===
      mappings.length,
    "Custom field IDs must be unique",
  );
export const storedEmailFieldMappingsSchema = z.strictObject({
  version: z.literal(1),
  byAudience: z.record(z.string().min(1).max(255), emailFieldMappingsSchema),
});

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
  linkKey: z.string().nullable(),
  clicks: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingTriggerLink = z.infer<typeof marketingTriggerLinkSchema>;

const triggerLinkFields = {
  name: nameSchema,
  url: urlSchema,
};

export const marketingTriggerLinkAnalyticsSchema = z.object({
  totalClicks: z.number().int().nonnegative(),
  byDay: z.array(z.object({ day: z.string(), clicks: z.number().int() })),
  links: z.array(
    z.object({
      id: idSchema,
      name: z.string(),
      clicks: z.number().int().nonnegative(),
      last30Days: z.number().int().nonnegative(),
    }),
  ),
});
export type MarketingTriggerLinkAnalytics = z.infer<
  typeof marketingTriggerLinkAnalyticsSchema
>;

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
  { id: "wheel", label: "Countdown Wheel" },
  { id: "deadline_dial", label: "Deadline Dial" },
  { id: "round_grid", label: "Round Grid Timer" },
  { id: "array_view", label: "Array View Timer" },
  { id: "square_box", label: "Square Box Timer" },
] as const;

export const COUNTDOWN_MODES = ["fixed", "evergreen"] as const;
/** What a timer shows once it ends (docs 02 §4: hide | image | text). */
export const COUNTDOWN_EXPIRED_ACTIONS = ["hide", "text", "image"] as const;
/** Languages the countdown image and published labels are drawn in. */
export const COUNTDOWN_LANGUAGES = ["en", "ar"] as const;
export const COUNTDOWN_DIGITS = ["latin", "arabic"] as const;

const countdownHexSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, "Use a #RRGGBB colour.");

/**
 * An expired-state image: an https URL or a path on this app's origin
 * (`/…`, not `//…`). Empty means "no image".
 */
export const countdownImageUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (value) =>
      value === "" ||
      /^https:\/\/[^\s"'<>]+$/i.test(value) ||
      /^\/(?![/\\])[^\s"'<>]*$/.test(value),
    "Use an https:// image URL.",
  );

/** Explicit timer colours; any colour left out comes from the brand board. */
export const countdownColorsSchema = z.object({
  background: countdownHexSchema.optional(),
  text: countdownHexSchema.optional(),
  accent: countdownHexSchema.optional(),
});
export type CountdownColors = z.infer<typeof countdownColorsSchema>;

/** Typed view over the free-form `settings` JSON stored with a timer. */
export const countdownSettingsSchema = z.object({
  mode: z.enum(COUNTDOWN_MODES).default("fixed"),
  /** Evergreen timers restart for each visitor and run this many hours. */
  evergreenHours: z.number().int().min(1).max(24 * 90).default(24),
  expiredAction: z.enum(COUNTDOWN_EXPIRED_ACTIONS).default("hide"),
  expiredText: z.string().max(200).default(""),
  /** For `expiredAction: "image"`; empty shows the timer's final (zeroed) frame instead. */
  expiredImageUrl: countdownImageUrlSchema.default(""),
  timezone: z.string().max(80).optional(),
  /** Label language of the email image (`?lang=` overrides it per request). */
  language: z.enum(COUNTDOWN_LANGUAGES).default("en"),
  /** `arabic` draws Arabic-Indic digits (٠–٩). */
  digits: z.enum(COUNTDOWN_DIGITS).default("latin"),
  colors: countdownColorsSchema.default({}),
  /** Brand board the colours come from; null uses the workspace's default board. */
  brandBoardId: idSchema.nullable().default(null),
});
export type CountdownSettings = z.infer<typeof countdownSettingsSchema>;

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
  template: z.enum([
    "minimalist",
    "simple",
    "progress",
    "ring",
    "wheel",
    "deadline_dial",
    "round_grid",
    "array_view",
    "square_box",
  ]),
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
    .max(12)
    .default([]),
  logoUrl: z.string().nullable().default(null),
  logos: z
    .object({
      logo1: z.string().optional(),
      logo2: z.string().optional(),
      onDark: z.string().optional(),
      onPrimary: z.string().optional(),
      transparent: z.string().optional(),
    })
    .default({}),
});
export type BrandBoardTokens = z.infer<typeof brandBoardTokensSchema>;

export const marketingBrandBoardSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: z.string(),
  tokens: brandBoardTokensSchema,
  sourceUrl: z.string().nullable(),
  isDefault: z.boolean(),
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
  folderId: idSchema.nullable(),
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
  folderId: idSchema.nullable().optional(),
};

export const createMarketingEmailTemplateSchema = z.object(emailTemplateFields);
export const updateMarketingEmailTemplateSchema = z
  .object(emailTemplateFields)
  .partial();

/** Template list filters; `folderId: "none"` lists templates outside any folder. */
export const marketingEmailTemplateListInputSchema =
  marketingListInputSchema.extend({
    folderId: z.union([idSchema, z.literal("none")]).optional(),
  });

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
  folderId: idSchema.nullable(),
  /** Set when this campaign is a resend of another to its non-openers. */
  parentCampaignId: idSchema.nullable(),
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
  folderId: idSchema.nullable().optional(),
};

export const createMarketingEmailCampaignSchema = z.object(emailCampaignFields);
export const updateMarketingEmailCampaignSchema = z
  .object(emailCampaignFields)
  .partial();

/** Campaign list filters: the type nav, status filter and search box. */
export const marketingEmailCampaignListInputSchema =
  marketingListInputSchema.extend({
    kind: marketingEmailKindSchema.optional(),
    status: marketingEmailStatusSchema.optional(),
    /** A folder id, or "none" for campaigns outside any folder. */
    folderId: z.union([idSchema, z.literal("none")]).optional(),
  });

export const sendMarketingEmailSchema = z
  .object({
    id: idSchema,
    mode: z.enum(["now", "schedule"]),
    scheduledAt: z.iso.datetime({ offset: true }).optional(),
    provider: marketingEmailProviderSchema,
    /** When set, the campaign goes out through this mailbox instead of `provider`, paced under its sending limit. */
    mailboxId: idSchema.optional(),
    audience: z.object({
      contactIds: z.array(idSchema).max(10_000).default([]),
      listOrSegmentId: z.string().max(200).optional(),
    }),
  })
  .refine((v) => v.mode !== "schedule" || !!v.scheduledAt, {
    error: "Choose when to send the scheduled campaign.",
  })
  .refine((v) => !v.mailboxId || !v.audience.listOrSegmentId, {
    error: "A mailbox sends to chosen contacts, not to a provider list.",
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
  /** Why the account needs reconnecting, when status is `error`. */
  lastError: z.string().nullable().default(null),
  tokenExpiresAt: z.string().nullable().default(null),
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
  status: z.enum(["draft", "scheduled", "publishing", "published", "failed"]),
  scheduledAt: z.string().nullable(),
  publishedAt: z.string().nullable(),
  providerPostId: z.string().nullable(),
  lastError: z.string().nullable(),
  groupId: z.string().nullable().default(null),
  categoryId: z.string().nullable().default(null),
  firstComment: z.string().nullable().default(null),
  timezone: z.string().nullable().default(null),
  recurrenceRule: z.string().nullable().default(null),
  approvalState: z
    .enum(["none", "pending", "approved", "rejected"])
    .default("none"),
  attempts: z.number().int().default(0),
  nextAttemptAt: z.string().nullable().default(null),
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
// The partial update schema lives in marketing-social.ts (it needs rruleSchema).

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

// ---------------------------------------------------------------------------
// Native email template blocks

const emailAlignmentSchema = z.enum(["left", "center", "right"]);
const blockIdSchema = z.string().uuid();
const blockUrlSchema = z.string().max(2000);
/** Strict #rrggbb so a colour can never carry CSS into the rendered HTML. */
const emailColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .optional();

const emailHeadingBlockSchema = z.object({
  id: blockIdSchema,
  type: z.literal("heading"),
  text: z.string().max(500),
  level: z.enum(["h1", "h2", "h3"]),
  align: emailAlignmentSchema,
  color: emailColorSchema,
});

const emailTextBlockSchema = z.object({
  id: blockIdSchema,
  type: z.literal("text"),
  text: z.string().max(5000),
  align: emailAlignmentSchema,
  color: emailColorSchema,
});

const emailButtonBlockSchema = z.object({
  id: blockIdSchema,
  type: z.literal("button"),
  label: z.string().max(200),
  url: blockUrlSchema,
  align: emailAlignmentSchema,
  background: emailColorSchema,
  color: emailColorSchema,
});

const emailQuoteBlockSchema = z.object({
  id: blockIdSchema,
  type: z.literal("quote"),
  text: z.string().max(1000),
  author: z.string().max(200),
  align: emailAlignmentSchema,
});

const emailListBlockSchema = z.object({
  id: blockIdSchema,
  type: z.literal("list"),
  items: z.array(z.string().max(300)).max(20),
  ordered: z.boolean(),
});

const emailImageBlockSchema = z.object({
  id: blockIdSchema,
  type: z.literal("image"),
  url: blockUrlSchema,
  alt: z.string().max(300),
  width: z.number().int().min(10).max(100),
  align: emailAlignmentSchema,
});

const emailDividerBlockSchema = z.object({
  id: blockIdSchema,
  type: z.literal("divider"),
});

const emailSpacerBlockSchema = z.object({
  id: blockIdSchema,
  type: z.literal("spacer"),
  height: z.number().int().min(8).max(160),
});

/** Blocks that can sit inside a column cell (columns never nest). */
export const emailLeafBlockSchema = z.discriminatedUnion("type", [
  emailHeadingBlockSchema,
  emailTextBlockSchema,
  emailButtonBlockSchema,
  emailImageBlockSchema,
  emailQuoteBlockSchema,
  emailListBlockSchema,
  emailDividerBlockSchema,
  emailSpacerBlockSchema,
]);
export type EmailLeafBlock = z.infer<typeof emailLeafBlockSchema>;
export type EmailLeafBlockType = EmailLeafBlock["type"];

export const EMAIL_COLUMN_LIMITS = {
  minColumns: 2,
  maxColumns: 3,
  maxBlocksPerCell: 10,
} as const;

/**
 * A 2 or 3 column layout. The column count is `cells.length`, so a stored
 * document can never disagree with itself.
 */
const emailColumnsBlockSchema = z.object({
  id: blockIdSchema,
  type: z.literal("columns"),
  cells: z
    .array(
      z.array(emailLeafBlockSchema).max(EMAIL_COLUMN_LIMITS.maxBlocksPerCell),
    )
    .min(EMAIL_COLUMN_LIMITS.minColumns)
    .max(EMAIL_COLUMN_LIMITS.maxColumns),
});
export type EmailColumnsBlock = z.infer<typeof emailColumnsBlockSchema>;

export const emailTemplateBlockSchema = z.discriminatedUnion("type", [
  emailHeadingBlockSchema,
  emailTextBlockSchema,
  emailButtonBlockSchema,
  emailImageBlockSchema,
  emailQuoteBlockSchema,
  emailListBlockSchema,
  emailDividerBlockSchema,
  emailSpacerBlockSchema,
  emailColumnsBlockSchema,
]);
export type EmailTemplateBlock = z.infer<typeof emailTemplateBlockSchema>;
export type EmailTemplateBlockType = EmailTemplateBlock["type"];
export type EmailTemplateBlockAlignment = z.infer<typeof emailAlignmentSchema>;

/** Email-safe font stacks. Only these ids can reach the rendered HTML. */
export const EMAIL_FONT_STACKS = {
  arial: "Arial,Helvetica,sans-serif",
  verdana: "Verdana,Geneva,sans-serif",
  tahoma: "Tahoma,Geneva,sans-serif",
  trebuchet: "'Trebuchet MS',Arial,sans-serif",
  georgia: "Georgia,'Times New Roman',serif",
  times: "'Times New Roman',Times,serif",
  courier: "'Courier New',Courier,monospace",
} as const;
export type EmailFontId = keyof typeof EMAIL_FONT_STACKS;
export const EMAIL_FONT_IDS = Object.keys(EMAIL_FONT_STACKS) as [
  EmailFontId,
  ...EmailFontId[],
];

export const EMAIL_STYLE_DEFAULTS = {
  width: 600,
  font: "arial",
  link: "#2563eb",
} as const satisfies { width: number; font: EmailFontId; link: string };
export const EMAIL_WIDTH_RANGE = { min: 480, max: 680 } as const;

/** Document-level styles. Every field is optional; absent means the default. */
export const emailDocumentStyleSchema = z.object({
  width: z
    .number()
    .int()
    .min(EMAIL_WIDTH_RANGE.min)
    .max(EMAIL_WIDTH_RANGE.max)
    .optional(),
  background: emailColorSchema,
  font: z.enum(EMAIL_FONT_IDS).optional(),
  link: emailColorSchema,
});
export type EmailDocumentStyle = z.infer<typeof emailDocumentStyleSchema>;

export const emailTemplateDocumentSchema = z.object({
  version: z.literal(1),
  blocks: z.array(emailTemplateBlockSchema).max(60),
  style: emailDocumentStyleSchema.optional(),
});
export type EmailTemplateDocument = z.infer<
  typeof emailTemplateDocumentSchema
>;

export const EMAIL_TEMPLATE_BLOCK_TYPES: readonly EmailTemplateBlockType[] = [
  "heading",
  "text",
  "button",
  "image",
  "quote",
  "list",
  "divider",
  "spacer",
  "columns",
];

const EMAIL_BLOCK_MARKER = /<!--\s*systemcraft-blocks:v1:([A-Za-z0-9_-]+)\s*-->/;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Merge tokens (`{{contact.first_name}}`) in a URL survive the `URL` round
 * trip: they are swapped for inert placeholders while parsing, then restored.
 * A token in the scheme or host would let data choose where a link goes, so
 * that URL renders as `#`.
 */
function safeUrl(value: string): string {
  const tokens = parseMergeTokens(value);
  let source = value;
  if (tokens.length > 0) {
    if (findMergeTokensInUrlOrigin(value).length > 0) return "#";
    let rebuilt = "";
    let last = 0;
    tokens.forEach((token, index) => {
      rebuilt += `${value.slice(last, token.start)}zzmergezz${index}zz`;
      last = token.end;
    });
    source = rebuilt + value.slice(last);
  }
  try {
    const parsed = new URL(source);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      let href = parsed.toString();
      tokens.forEach((token, index) => {
        href = href.replace(`zzmergezz${index}zz`, () => token.raw);
      });
      return escapeHtml(href);
    }
  } catch {
    return "#";
  }
  return "#";
}

function toBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// Straight and curly quotes and guillemets end a URL: they delimit it in prose.
const URL_IN_TEXT = /https?:\/\/[^\s<>"\u201C\u201D\u00AB\u00BB]+/g;

const CLOSING_PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

/**
 * Cuts the sentence punctuation that trails a URL in prose. A closing bracket
 * stays when it balances an opener inside the URL, e.g. the `)` in
 * `https://en.wikipedia.org/wiki/Foo_(bar)`.
 */
function trimUrlEnd(url: string): string {
  let end = url.length;
  while (end > 0) {
    const last = url[end - 1]!;
    const opener = CLOSING_PAIRS[last];
    if (opener) {
      const body = url.slice(0, end - 1);
      const opens = body.split(opener).length - 1;
      const closes = body.split(last).length - 1;
      if (opens > closes) break;
      end -= 1;
    } else if (/[.,;:!?'\u2018\u2019\u203A]/.test(last)) {
      end -= 1;
    } else {
      break;
    }
  }
  return url.slice(0, end);
}

/** Escape a line of text and turn bare http(s) URLs into links. */
function renderInline(line: string, linkColor: string): string {
  let out = "";
  let last = 0;
  for (const match of line.matchAll(URL_IN_TEXT)) {
    const start = match.index ?? 0;
    // Trailing punctuation belongs to the sentence, not the URL.
    const url = trimUrlEnd(match[0]);
    out += escapeHtml(line.slice(last, start));
    out += `<a href="${safeUrl(url)}" style="color:${linkColor};text-decoration:underline;">${escapeHtml(url)}</a>`;
    last = start + url.length;
  }
  return out + escapeHtml(line.slice(last));
}

function renderLeafBlock(block: EmailLeafBlock, linkColor: string): string {
  switch (block.type) {
    case "heading": {
      const sizes = { h1: 28, h2: 22, h3: 18 };
      return `<${block.level} dir="auto" style="margin:0 0 16px;font-size:${sizes[block.level]}px;line-height:1.25;text-align:${block.align};color:${block.color ?? "#111827"};">${escapeHtml(block.text)}</${block.level}>`;
    }
    case "text": {
      const lines = block.text
        .split("\n")
        .map((line) => renderInline(line, linkColor))
        .join("<br />");
      return `<p dir="auto" style="margin:0 0 16px;text-align:${block.align};font-size:16px;line-height:1.6;color:${block.color ?? "#374151"};">${lines}</p>`;
    }
    case "button":
      return `<div style="text-align:${block.align};margin:0 0 16px;"><a href="${safeUrl(block.url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:${block.background ?? "#111827"};color:${block.color ?? "#ffffff"};text-decoration:none;font-weight:600;">${escapeHtml(block.label)}</a></div>`;
    case "quote": {
      const author = block.author.trim()
        ? `<div style="margin-top:8px;font-size:14px;font-style:normal;color:#6b7280;">${escapeHtml(block.author)}</div>`
        : "";
      return `<blockquote dir="auto" style="margin:0 0 16px;padding:12px 16px;border:1px solid #e5e7eb;border-radius:8px;background:#f9fafb;text-align:${block.align};font-size:16px;line-height:1.6;font-style:italic;color:#374151;">${escapeHtml(block.text)}${author}</blockquote>`;
    }
    case "list": {
      const tag = block.ordered ? "ol" : "ul";
      const items = block.items
        .filter((item) => item.trim())
        .map(
          (item) => `<li style="margin:0 0 4px;">${escapeHtml(item)}</li>`,
        )
        .join("");
      return `<${tag} dir="auto" style="margin:0 0 16px;padding:0 24px;font-size:16px;line-height:1.6;color:#374151;">${items}</${tag}>`;
    }
    case "image":
      return `<div style="text-align:${block.align};margin:0 0 16px;"><img src="${safeUrl(block.url)}" alt="${escapeHtml(block.alt)}" style="max-width:${block.width}%;height:auto;border-radius:8px;" /></div>`;
    case "divider":
      return '<hr style="border:0;border-top:1px solid #e5e7eb;margin:24px 0;" />';
    case "spacer":
      return `<div style="height:${block.height}px;" aria-hidden="true"></div>`;
    default: {
      const neverBlock: never = block;
      return neverBlock;
    }
  }
}

/**
 * Columns use a presentation table, which every major client (including
 * Outlook) lays out reliably. The `sc-col` class lets clients that keep the
 * embedded stylesheet stack the cells on narrow screens; clients that strip it
 * simply keep the side-by-side layout, which is still readable.
 */
function renderColumnsBlock(block: EmailColumnsBlock, linkColor: string) {
  const count = block.cells.length;
  const percent = Math.floor(100 / count);
  const cells = block.cells
    .map((cell, index) => {
      const padding = `0 ${index === count - 1 ? 0 : 8}px 0 ${index === 0 ? 0 : 8}px`;
      const content = cell
        .map((child) => renderLeafBlock(child, linkColor))
        .join("");
      return `<td class="sc-col" width="${percent}%" valign="top" style="width:${percent}%;padding:${padding};vertical-align:top;">${content}</td>`;
    })
    .join("");
  return `<table role="presentation" class="sc-cols" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 16px;border-collapse:collapse;"><tr>${cells}</tr></table>`;
}

const EMAIL_COLUMNS_CSS =
  "<style>@media only screen and (max-width:480px){.sc-col{display:block!important;width:100%!important;padding:0 0 16px!important;box-sizing:border-box!important}}</style>";

/** Render a block document to inline-styled HTML safe to send. */
export function renderEmailTemplateBlocks(document: EmailTemplateDocument) {
  const style = document.style ?? {};
  const linkColor = style.link ?? EMAIL_STYLE_DEFAULTS.link;
  const body = document.blocks
    .map((block) =>
      block.type === "columns"
        ? renderColumnsBlock(block, linkColor)
        : renderLeafBlock(block, linkColor),
    )
    .join("");
  const width = style.width ?? EMAIL_STYLE_DEFAULTS.width;
  const font = EMAIL_FONT_STACKS[style.font ?? EMAIL_STYLE_DEFAULTS.font];
  const inner = `<div style="max-width:${width}px;margin:0 auto;padding:24px;background:#ffffff;color:#1f2937;font-family:${font};font-size:16px;line-height:1.5;">${body}</div>`;
  const css = document.blocks.some((block) => block.type === "columns")
    ? EMAIL_COLUMNS_CSS
    : "";
  return style.background
    ? `${css}<div style="background:${style.background};padding:24px 0;">${inner}</div>`
    : `${css}${inner}`;
}

function plainTextLines(blocks: readonly EmailTemplateBlock[]): string[] {
  return blocks.flatMap((block): string[] => {
    switch (block.type) {
      case "heading":
      case "text":
        return block.text.trim() ? [block.text.trim()] : [];
      case "button":
        return block.label.trim() ? [`${block.label.trim()}: ${block.url}`] : [];
      case "image":
        return block.alt.trim() ? [`${block.alt.trim()} (${block.url})`] : [];
      case "quote": {
        const author = block.author.trim();
        return block.text.trim()
          ? [`"${block.text.trim()}"${author ? ` — ${author}` : ""}`]
          : [];
      }
      case "list":
        return block.items
          .filter((item) => item.trim())
          .map((item, index) =>
            block.ordered ? `${index + 1}. ${item.trim()}` : `- ${item.trim()}`,
          );
      case "divider":
        return ["---"];
      case "spacer":
        return [""];
      case "columns":
        // Cells read top to bottom, left to right, like the stacked mobile layout.
        return block.cells.flatMap((cell) => plainTextLines(cell));
      default: {
        const neverBlock: never = block;
        return [neverBlock];
      }
    }
  });
}

/** A readable plain-text companion derived from the same blocks. */
export function emailTemplatePlainText(document: EmailTemplateDocument) {
  return plainTextLines(document.blocks).join("\n").trim();
}

export function stripEmailTemplateDocument(html: string) {
  return html.replace(EMAIL_BLOCK_MARKER, "").trim();
}

/**
 * Persist a block document inside the template's existing `html` column. The
 * marker is a harmless HTML comment, so the stored value stays valid email HTML
 * and legacy templates keep working unchanged.
 */
export function encodeEmailTemplateDocument(
  html: string,
  document: EmailTemplateDocument,
) {
  const payload = toBase64Url(JSON.stringify(document));
  return `<!-- systemcraft-blocks:v1:${payload} -->\n${stripEmailTemplateDocument(html)}`;
}

export function decodeEmailTemplateDocument(
  html: string,
): EmailTemplateDocument | null {
  const match = EMAIL_BLOCK_MARKER.exec(html);
  if (!match) return null;
  try {
    const parsed: unknown = JSON.parse(fromBase64Url(match[1]!));
    const result = emailTemplateDocumentSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

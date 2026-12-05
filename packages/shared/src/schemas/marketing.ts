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

// ---------------------------------------------------------------------------
// Native email template blocks

const emailAlignmentSchema = z.enum(["left", "center", "right"]);
const blockIdSchema = z.string().uuid();
const blockUrlSchema = z.string().max(2000);

const emailHeadingBlockSchema = z.object({
  id: blockIdSchema,
  type: z.literal("heading"),
  text: z.string().max(500),
  level: z.enum(["h1", "h2", "h3"]),
  align: emailAlignmentSchema,
});

const emailTextBlockSchema = z.object({
  id: blockIdSchema,
  type: z.literal("text"),
  text: z.string().max(5000),
  align: emailAlignmentSchema,
});

const emailButtonBlockSchema = z.object({
  id: blockIdSchema,
  type: z.literal("button"),
  label: z.string().max(200),
  url: blockUrlSchema,
  align: emailAlignmentSchema,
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

export const emailTemplateBlockSchema = z.discriminatedUnion("type", [
  emailHeadingBlockSchema,
  emailTextBlockSchema,
  emailButtonBlockSchema,
  emailImageBlockSchema,
  emailDividerBlockSchema,
  emailSpacerBlockSchema,
]);
export type EmailTemplateBlock = z.infer<typeof emailTemplateBlockSchema>;
export type EmailTemplateBlockType = EmailTemplateBlock["type"];
export type EmailTemplateBlockAlignment = z.infer<typeof emailAlignmentSchema>;

export const emailTemplateDocumentSchema = z.object({
  version: z.literal(1),
  blocks: z.array(emailTemplateBlockSchema).max(60),
});
export type EmailTemplateDocument = z.infer<
  typeof emailTemplateDocumentSchema
>;

export const EMAIL_TEMPLATE_BLOCK_TYPES: readonly EmailTemplateBlockType[] = [
  "heading",
  "text",
  "button",
  "image",
  "divider",
  "spacer",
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

function safeUrl(value: string): string {
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return escapeHtml(parsed.toString());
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

/** Render a block document to table-free, inline-styled HTML safe to send. */
export function renderEmailTemplateBlocks(document: EmailTemplateDocument) {
  const body = document.blocks
    .map((block) => {
      switch (block.type) {
        case "heading": {
          const sizes = { h1: 28, h2: 22, h3: 18 };
          return `<${block.level} style="margin:0 0 16px;font-size:${sizes[block.level]}px;line-height:1.25;text-align:${block.align};color:#111827;">${escapeHtml(block.text)}</${block.level}>`;
        }
        case "text": {
          const lines = block.text
            .split("\n")
            .map((line) => escapeHtml(line))
            .join("<br />");
          return `<p style="margin:0 0 16px;text-align:${block.align};font-size:16px;line-height:1.6;color:#374151;">${lines}</p>`;
        }
        case "button":
          return `<div style="text-align:${block.align};margin:0 0 16px;"><a href="${safeUrl(block.url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#111827;color:#ffffff;text-decoration:none;font-weight:600;">${escapeHtml(block.label)}</a></div>`;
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
    })
    .join("");
  return `<div style="max-width:600px;margin:0 auto;padding:24px;background:#ffffff;color:#1f2937;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;">${body}</div>`;
}

/** A readable plain-text companion derived from the same blocks. */
export function emailTemplatePlainText(document: EmailTemplateDocument) {
  const lines = document.blocks.flatMap((block) => {
    switch (block.type) {
      case "heading":
      case "text":
        return block.text.trim() ? [block.text.trim()] : [];
      case "button":
        return block.label.trim() ? [`${block.label.trim()}: ${block.url}`] : [];
      case "image":
        return block.alt.trim() ? [`${block.alt.trim()} (${block.url})`] : [];
      case "divider":
        return ["---"];
      case "spacer":
        return [""];
      default: {
        const neverBlock: never = block;
        return [neverBlock];
      }
    }
  });
  return lines.join("\n").trim();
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

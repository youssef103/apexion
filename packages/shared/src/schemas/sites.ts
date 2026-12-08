import * as z from "zod";
import { featureFlagSchema } from "./features.ts";

// ---------------------------------------------------------------------------
// Areas and kinds

/**
 * One entry per Sites sub-feature. `kind` is stored on the object and doubles
 * as the feature flag id, so an object can only be edited through the procedure
 * group that guards its own flag. `slug` is the dashboard URL segment.
 */
export const SITE_AREAS = [
  { kind: "funnels", slug: "funnels", label: "Funnels", flag: "funnels" },
  { kind: "websites", slug: "websites", label: "Websites", flag: "websites" },
  { kind: "stores", slug: "stores", label: "Stores", flag: "stores" },
  { kind: "webinars", slug: "webinars", label: "Webinars", flag: "webinars" },
  {
    kind: "analytics",
    slug: "analytics",
    label: "Analytics",
    flag: "analytics",
  },
  { kind: "blogs", slug: "blogs", label: "Blogs", flag: "blogs" },
  {
    kind: "wordpress",
    slug: "wordpress",
    label: "WordPress",
    flag: "wordpress",
  },
  {
    kind: "clientPortal",
    slug: "client-portal",
    label: "Client Portal",
    flag: "clientPortal",
  },
  { kind: "forms", slug: "forms", label: "Forms", flag: "forms" },
  { kind: "surveys", slug: "surveys", label: "Surveys", flag: "surveys" },
  { kind: "quizzes", slug: "quizzes", label: "Quizzes", flag: "quizzes" },
  {
    kind: "chatWidget",
    slug: "chat-widget",
    label: "Chat Widget",
    flag: "chatWidget",
  },
  { kind: "qrCodes", slug: "qr-codes", label: "QR Codes", flag: "qrCodes" },
] as const satisfies readonly {
  kind: string;
  slug: string;
  label: string;
  flag: z.infer<typeof featureFlagSchema>;
}[];

export type SiteArea = (typeof SITE_AREAS)[number];
export type SiteKind = SiteArea["kind"];

export const siteKindSchema = z.enum([
  "funnels",
  "websites",
  "stores",
  "webinars",
  "analytics",
  "blogs",
  "wordpress",
  "clientPortal",
  "forms",
  "surveys",
  "quizzes",
  "chatWidget",
  "qrCodes",
]);

export function siteFlagForKind(kind: SiteKind) {
  return SITE_AREAS.find((area) => area.kind === kind)!.flag;
}

// ---------------------------------------------------------------------------
// Shared document pieces

const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    error: "Use lowercase letters, numbers and hyphens.",
  });

const htmlSchema = z.string().max(200_000);

export const siteBlockSchema = z
  .object({
    id: z.string().uuid(),
    type: z.enum([
      "heading",
      "text",
      "button",
      "image",
      "form",
      "video",
      "spacer",
      "divider",
      "countdown",
      "popup",
      "testimonial",
      "faq",
      "logos",
      "booking",
    ]),
    content: z.string().max(20_000).default(""),
    settings: z.record(z.string(), z.string()).default({}),
  })
  .strict();
export type SiteBlock = z.infer<typeof siteBlockSchema>;

const siteSectionSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().trim().min(1).max(120),
  columns: z
    .array(
      z.strictObject({
        id: z.uuid(),
        blocks: z.array(siteBlockSchema).max(500),
      }),
    )
    .min(1)
    .max(4),
  /**
   * Section styling (see `sites-style.ts`): background, color, paddingY, gap,
   * backgroundImage, minHeight, plus `tablet.*` / `phone.*` overrides. Values
   * are validated at render, never trusted. Optional with no default so a
   * document that never set styling round-trips without a new key (an older
   * strict schema would reject `settings: {}` on rollback); treat undefined as {}.
   */
  settings: z.record(z.string(), z.string()).optional(),
});

export const sitePageSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(120),
    slug: slugSchema,
    blocks: z.array(siteBlockSchema).max(500).default([]),
    sections: z.array(siteSectionSchema).max(100).optional(),
    // Retained to recover drafts saved by the retired editor. Never rendered in a new snapshot.
    visual: z
      .object({
        enabled: z.boolean(),
        preset: z.enum(["webpage", "newsletter"]),
        html: htmlSchema,
        css: htmlSchema,
      })
      .strict()
      .optional(),
    seo: z
      .object({
        title: z.string().max(160).default(""),
        description: z.string().max(320).default(""),
      })
      .strict()
      .default({ title: "", description: "" }),
  })
  .strict();
export type SitePage = z.infer<typeof sitePageSchema>;

export function sitePages(document: SiteDocument): SitePage[] {
  switch (document.kind) {
    case "funnels":
      return document.steps;
    case "websites":
      return document.pages;
    case "quizzes":
      return document.resultPages;
    default:
      return [];
  }
}

export function sitePageBlocks(page: SitePage): SiteBlock[] {
  // Section mode wins once a page has any section; `blocks` may hold the stale
  // flat list the sections were created from.
  return page.sections && page.sections.length > 0
    ? page.sections.flatMap((section) =>
        section.columns.flatMap((column) => column.blocks),
      )
    : page.blocks;
}

export function hasActiveLegacySiteContent(page: SitePage): boolean {
  return Boolean(
    page.visual?.enabled && (page.visual.html.trim() || page.visual.css.trim()),
  );
}

export function preservesLegacySiteContent(
  previous: SiteDocument | null,
  next: SiteDocument,
): boolean {
  const before = new Map(
    (previous ? sitePages(previous) : [])
      .filter((page) => page.visual)
      .map((page) => [page.id, page.visual]),
  );
  const after = sitePages(next);
  for (const page of after) {
    const saved = before.get(page.id);
    if (
      JSON.stringify(page.visual) !== JSON.stringify(saved) &&
      (!saved ||
        !page.visual ||
        JSON.stringify(page.visual) !==
          JSON.stringify({ ...saved, enabled: false }))
    )
      return false;
    before.delete(page.id);
  }
  return before.size === 0;
}

/**
 * CRM contact fields a capture answer may fill. `source` is left out on
 * purpose (the system sets where a contact came from); the name is mapped as
 * first and last name or as a full name.
 */
export const CAPTURE_CONTACT_TARGETS = [
  "first_name",
  "last_name",
  "full_name",
  "email",
  "phone",
  "company",
  "job_title",
  "time_zone",
  "date_of_birth",
] as const;
export type CaptureContactTarget = (typeof CAPTURE_CONTACT_TARGETS)[number];

/** `contact.email` or `custom_fields.<kebab-case-slug>`. */
export const captureCrmFieldSchema = z
  .string()
  .max(140)
  .regex(
    new RegExp(
      `^(?:contact\\.(?:${CAPTURE_CONTACT_TARGETS.join("|")})|custom_fields\\.[a-z0-9][a-z0-9-]{0,119})$`,
    ),
  );

export const siteFieldSchema = z
  .object({
    id: z.string().uuid(),
    type: z.enum([
      "text",
      "email",
      "phone",
      "textarea",
      "select",
      "checkbox",
      "number",
      "date",
    ]),
    label: z.string().trim().min(1).max(120),
    placeholder: z.string().max(200).default(""),
    shortLabel: z.string().max(60).default(""),
    queryKey: z.string().max(80).default(""),
    width: z.number().int().min(10).max(100).default(100),
    required: z.boolean().default(false),
    hidden: z.boolean().default(false),
    options: z.array(z.string().max(120)).max(100).default([]),
    alignment: z.enum(["left", "center", "right"]).default("left"),
    validation: z.enum(["none", "email", "phone"]).default("none"),
    /**
     * Optional so documents saved before field mapping keep parsing. The CRM
     * contact field this answer fills: `contact.<key>` or
     * `custom_fields.<slug>`. Whether a custom field slug exists is checked
     * against the workspace when an answer is submitted.
     */
    crmField: captureCrmFieldSchema.optional(),
    /** Optional help text shown under the label; supports merge tokens. */
    helpText: z.string().max(300).optional(),
  })
  .strict();
export type SiteField = z.infer<typeof siteFieldSchema>;

export const siteSlideSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().trim().min(1).max(120),
    fieldIds: z.array(z.string().uuid()).max(100).default([]),
    jumpTo: z.string().uuid().nullable().default(null),
    submitMessage: z.string().max(1000).default("Thanks for your response."),
    /** Optional intro text under the slide title; supports merge tokens. */
    description: z.string().max(500).optional(),
  })
  .strict();
export type SiteSlide = z.infer<typeof siteSlideSchema>;

export const siteIntegrationsSchema = z
  .object({
    embedType: z
      .enum(["sidebar", "popover", "popup", "standard"])
      .default("standard"),
    cookieConsent: z.boolean().default(false),
    connections: z.array(z.string().max(80)).max(20).default([]),
  })
  .strict();

// ---------------------------------------------------------------------------
// Versioned documents. Each kind has exactly one JSONB document per object.

export const funnelDocumentSchema = z
  .object({
    kind: z.literal("funnels"),
    version: z.literal(1),
    steps: z.array(sitePageSchema).max(100).default([]),
    splitTest: z
      .object({
        enabled: z.boolean(),
        control: z.string(),
        variation: z.string(),
      })
      .default({ enabled: false, control: "", variation: "" }),
    settings: z.record(z.string(), z.string()).default({}),
  })
  .strict();

export const websiteDocumentSchema = z
  .object({
    kind: z.literal("websites"),
    version: z.literal(1),
    pages: z.array(sitePageSchema).max(100).default([]),
    settings: z.record(z.string(), z.string()).default({}),
  })
  .strict();

export const formDocumentSchema = z
  .object({
    kind: z.literal("forms"),
    version: z.literal(1),
    fields: z.array(siteFieldSchema).max(100).default([]),
    slides: z.array(siteSlideSchema).max(50).default([]),
    integrations: siteIntegrationsSchema.default({
      embedType: "standard",
      cookieConsent: false,
      connections: [],
    }),
    styles: z.record(z.string(), z.string()).default({}),
  })
  .strict();

export const surveyDocumentSchema = z
  .object({
    kind: z.literal("surveys"),
    version: z.literal(1),
    fields: z.array(siteFieldSchema).max(100).default([]),
    slides: z.array(siteSlideSchema).max(50).default([]),
    integrations: siteIntegrationsSchema.default({
      embedType: "standard",
      cookieConsent: false,
      connections: [],
    }),
    styles: z.record(z.string(), z.string()).default({}),
  })
  .strict();

export const blogPostSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().trim().min(1).max(200),
    slug: slugSchema,
    content: htmlSchema.default(""),
    description: z.string().max(250).default(""),
    status: z.enum(["draft", "published", "scheduled"]).default("draft"),
    category: z.string().max(80).default("General"),
    author: z.string().max(80).default(""),
    keywords: z.array(z.string().max(60)).max(30).default([]),
    coverImageKey: z.string().max(300).nullable().default(null),
    scheduledAt: z.string().nullable().default(null),
    seo: z
      .object({
        title: z.string().max(160).default(""),
        description: z.string().max(320).default(""),
      })
      .default({ title: "", description: "" }),
    updatedAt: z.string(),
  })
  .strict();
export type BlogPost = z.infer<typeof blogPostSchema>;

export const blogDocumentSchema = z
  .object({
    kind: z.literal("blogs"),
    version: z.literal(1),
    domain: z.string().max(200).default(""),
    slug: z.string().max(120).default(""),
    metaDescription: z.string().max(100).default(""),
    posts: z.array(blogPostSchema).max(500).default([]),
  })
  .strict();

export const storeDocumentSchema = z
  .object({
    kind: z.literal("stores"),
    version: z.literal(1),
    setup: z.record(z.string(), z.boolean()).default({}),
    products: z
      .array(
        z.object({
          id: z.string().uuid(),
          name: z.string().min(1).max(120),
          price: z.number().min(0),
        }),
      )
      .default([]),
    payments: z.record(z.string(), z.string()).default({}),
    shipping: z.record(z.string(), z.string()).default({}),
  })
  .strict();

export const webinarDocumentSchema = z
  .object({
    kind: z.literal("webinars"),
    version: z.literal(1),
    mode: z.enum(["on_demand", "live"]).default("live"),
    name: z.string().max(160).default(""),
    timezone: z.string().max(80).default("UTC"),
    startsAt: z.string().nullable().default(null),
    recurring: z.boolean().default(false),
    registrationFormId: z.string().uuid().nullable().default(null),
    liveLink: z.string().max(500).default(""),
    videoKey: z.string().max(300).nullable().default(null),
    template: z.string().max(80).default(""),
  })
  .strict();

export const QR_CODE_TYPES = [
  "url",
  "reviewLink",
  "call",
  "sms",
  "email",
  "payment",
  "whatsapp",
  "funnel",
  "website",
  "form",
  "survey",
  "quiz",
  "profileCard",
  "vcard",
  "businessCard",
  "app",
  "calendar",
  "service",
  "rental",
] as const;

export const QR_TYPE_LABELS: Record<(typeof QR_CODE_TYPES)[number], string> = {
  url: "URL",
  reviewLink: "Review link",
  call: "Call",
  sms: "SMS",
  email: "Email",
  payment: "Payment",
  whatsapp: "WhatsApp",
  funnel: "Funnel",
  website: "Website",
  form: "Form",
  survey: "Survey",
  quiz: "Quiz",
  profileCard: "Profile card",
  vcard: "V card",
  businessCard: "Business card",
  app: "Apps",
  calendar: "Calendar",
  service: "Service",
  rental: "Rental",
};

export const qrCodeDocumentSchema = z
  .object({
    kind: z.literal("qrCodes"),
    version: z.literal(1),
    type: z.enum(QR_CODE_TYPES).default("url"),
    value: z.string().max(2000).default(""),
    usageLimit: z.number().int().min(0).max(1_000_000).default(0),
    design: z
      .object({
        color: z.string().max(30).default("#000000"),
        background: z.string().max(30).default("#ffffff"),
        markerBorder: z.string().max(30).default("#000000"),
        markerCenter: z.string().max(30).default("#000000"),
        shape: z.enum(["square", "rounded", "circle"]).default("square"),
        logoKey: z.string().max(300).nullable().default(null),
        pageBackground: z.string().max(30).default("#ffffff"),
        rimContent: z.string().max(200).default(""),
        brand: z.boolean().default(false),
      })
      .default({
        color: "#000000",
        background: "#ffffff",
        markerBorder: "#000000",
        markerCenter: "#000000",
        shape: "square",
        logoKey: null,
        pageBackground: "#ffffff",
        rimContent: "",
        brand: false,
      }),
  })
  .strict();

export const quizTierSchema = z
  .object({
    label: z.string().min(1).max(80),
    min: z.number().int().min(0).max(100),
    max: z.number().int().min(0).max(100),
    message: z.string().max(1000).default(""),
  })
  .strict();
export type QuizTier = z.infer<typeof quizTierSchema>;

export const quizDocumentSchema = z
  .object({
    kind: z.literal("quizzes"),
    version: z.literal(1),
    fields: z.array(siteFieldSchema).default([]),
    slides: z.array(siteSlideSchema).default([]),
    categories: z.array(z.string().max(80)).max(30).default([]),
    tiers: z.array(quizTierSchema).max(20).default([]),
    resultPages: z.array(sitePageSchema).max(20).default([]),
    settings: z
      .object({
        generatePdf: z.boolean().default(false),
        stickyContact: z.boolean().default(false),
        saveProgress: z.boolean().default(false),
        timezone: z.string().max(80).default("UTC"),
        gdprFont: z.boolean().default(false),
      })
      .default({
        generatePdf: false,
        stickyContact: false,
        saveProgress: false,
        timezone: "UTC",
        gdprFont: false,
      }),
  })
  .strict();

export const chatWidgetDocumentSchema = z
  .object({
    kind: z.literal("chatWidget"),
    version: z.literal(1),
    activeType: z
      .enum([
        "allInOne",
        "smsEmail",
        "live",
        "facebook",
        "instagram",
        "whatsapp",
        "voiceAi",
      ])
      .default("allInOne"),
    widgetIds: z.array(z.string().uuid()).max(50).default([]),
  })
  .strict();

export const clientPortalDocumentSchema = z
  .object({
    kind: z.literal("clientPortal"),
    version: z.literal(1),
    branding: z.record(z.string(), z.string()).default({}),
    permissions: z.record(z.string(), z.boolean()).default({}),
    language: z.string().max(40).default("en"),
    chatWidget: z.boolean().default(true),
    email: z.record(z.string(), z.string()).default({}),
    users: z
      .array(
        z.object({
          id: z.string().uuid(),
          email: z.string().max(320),
          invitedAt: z.string(),
        }),
      )
      .default([]),
  })
  .strict();

export const analyticsDocumentSchema = z
  .object({
    kind: z.literal("analytics"),
    version: z.literal(1),
    entity: z.string().max(80).default("funnels"),
    itemId: z.string().uuid().nullable().default(null),
    dateRange: z.enum(["7", "14", "30", "90"]).default("14"),
    filters: z
      .array(z.object({ field: z.string(), value: z.string() }))
      .default([]),
  })
  .strict();

export const wordpressDocumentSchema = z
  .object({
    kind: z.literal("wordpress"),
    version: z.literal(1),
    activated: z.boolean().default(false),
    sites: z
      .array(
        z.object({
          id: z.string().uuid(),
          name: z.string().max(120),
          url: z.string().max(300),
        }),
      )
      .default([]),
  })
  .strict();

/** The union is the single validation point for every stored Sites document. */
export const siteDocumentSchema = z.discriminatedUnion("kind", [
  funnelDocumentSchema,
  websiteDocumentSchema,
  formDocumentSchema,
  surveyDocumentSchema,
  blogDocumentSchema,
  storeDocumentSchema,
  webinarDocumentSchema,
  qrCodeDocumentSchema,
  quizDocumentSchema,
  chatWidgetDocumentSchema,
  clientPortalDocumentSchema,
  analyticsDocumentSchema,
  wordpressDocumentSchema,
]);
export type SiteDocument = z.infer<typeof siteDocumentSchema>;

/** Narrows a stored document to a specific kind after a boundary check. */
export function isSiteDocument<K extends SiteKind>(
  doc: SiteDocument,
  kind: K,
): doc is Extract<SiteDocument, { kind: K }> {
  return doc.kind === kind;
}

// ---------------------------------------------------------------------------
// Owner-facing records and inputs

export const siteObjectStatusSchema = z.enum(["draft", "published"]);
export type SiteObjectStatus = z.infer<typeof siteObjectStatusSchema>;

export const siteObjectSummarySchema = z
  .object({
    id: z.string().uuid(),
    kind: siteKindSchema,
    name: z.string(),
    slug: z.string(),
    folderId: z.string().uuid().nullable(),
    status: siteObjectStatusSchema,
    version: z.number().int(),
    publishedVersion: z.number().int().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    stepCount: z.number().int(),
  })
  .strict();
export type SiteObjectSummary = z.infer<typeof siteObjectSummarySchema>;

export const siteObjectDetailSchema = siteObjectSummarySchema.extend({
  workspaceId: z.string(),
  document: siteDocumentSchema,
  submitToken: z.string(),
});
export type SiteObjectDetail = z.infer<typeof siteObjectDetailSchema>;

export const siteFolderSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    createdAt: z.string(),
  })
  .strict();
export type SiteFolder = z.infer<typeof siteFolderSchema>;

export const createSiteObjectSchema = z
  .object({
    name: z.string().trim().min(1, { error: "Give it a name." }).max(200),
    slug: slugSchema.optional(),
    folderId: z.string().uuid().nullable().default(null),
    document: siteDocumentSchema,
  })
  .strict();

export const updateSiteObjectSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(200).optional(),
    folderId: z.string().uuid().nullable().optional(),
    document: siteDocumentSchema.optional(),
    /** Optimistic fence: the write fails if the object changed since it was read. */
    expectedVersion: z.number().int().min(1).optional(),
  })
  .strict();

export const siteIdSchema = z.object({ id: z.string().uuid() });

export const listSiteObjectsSchema = z
  .object({
    kind: siteKindSchema,
    folderId: z.string().uuid().nullable().default(null),
    view: z.enum(["recent", "list"]).default("list"),
    search: z.string().max(120).default(""),
    sort: z.enum(["name", "dateUpdated", "steps"]).default("dateUpdated"),
    direction: z.enum(["asc", "desc"]).default("desc"),
    page: z.number().int().min(1).max(10_000).default(1),
    pageSize: z.number().int().min(5).max(100).default(15),
  })
  .strict();

export const listSiteObjectsResultSchema = z
  .object({
    items: z.array(siteObjectSummarySchema),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  })
  .strict();

export const publishSiteObjectSchema = z
  .object({
    id: z.string().uuid(),
    /** The version the owner believes is current; guards concurrent publishes. */
    expectedVersion: z.number().int().min(1),
  })
  .strict();

export const siteSnapshotSchema = z
  .object({
    id: z.string().uuid(),
    version: z.number().int(),
    path: z.string(),
    createdAt: z.string(),
  })
  .strict();

export const siteSubmissionSchema = z
  .object({
    id: z.string().uuid(),
    objectId: z.string().uuid(),
    kind: siteKindSchema,
    data: z.record(z.string(), z.unknown()),
    score: z.number().int().nullable(),
    resultLabel: z.string().nullable(),
    createdAt: z.string(),
  })
  .strict();

export const listSubmissionsSchema = z
  .object({
    kind: siteKindSchema.optional(),
    objectId: z.string().uuid().optional(),
    from: z.string().max(40).optional(),
    to: z.string().max(40).optional(),
    search: z.string().max(120).default(""),
    page: z.number().int().min(1).max(10_000).default(1),
    pageSize: z.number().int().min(5).max(100).default(15),
  })
  .strict();

export const listSubmissionsResultSchema = z
  .object({
    items: z.array(siteSubmissionSchema),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  })
  .strict();

export const createSiteFolderSchema = z
  .object({
    name: z.string().trim().min(1, { error: "Name the folder." }).max(120),
  })
  .strict();

export const moveSiteObjectSchema = z
  .object({ id: z.string().uuid(), folderId: z.string().uuid().nullable() })
  .strict();

/** Public submit payload: a small, flat set of scalar answers. */
export const siteSubmitDataSchema = z
  .record(
    z.string().max(80),
    z.union([z.string().max(4000), z.number(), z.boolean(), z.null()]),
  )
  .superRefine((value, ctx) => {
    if (Object.keys(value).length > 100) {
      ctx.addIssue({ code: "custom", message: "Too many answers." });
    }
  });

export const publicSubmitSchema = z
  .object({
    token: z.string().min(20).max(2000),
    data: siteSubmitDataSchema,
  })
  .strict();

export const publicSubmitResultSchema = z
  .object({
    ok: z.literal(true),
    message: z.string(),
    score: z.number().int().nullable(),
    resultLabel: z.string().nullable(),
  })
  .strict();

export const siteAnalyticsInputSchema = z
  .object({
    entity: siteKindSchema,
    itemId: z.string().uuid().nullable().default(null),
    days: z.enum(["7", "14", "30", "90"]).default("14"),
  })
  .strict();

export const siteAnalyticsResultSchema = z
  .object({
    pageViews: z.number().int(),
    optIns: z.number().int(),
    sales: z.number().int(),
    optInRate: z.number(),
    series: z.array(
      z.object({
        day: z.string(),
        views: z.number().int(),
        optIns: z.number().int(),
      }),
    ),
    topPaths: z.array(z.object({ path: z.string(), views: z.number().int() })),
    browsers: z.array(z.object({ label: z.string(), count: z.number().int() })),
    devices: z.array(z.object({ label: z.string(), count: z.number().int() })),
    countries: z.array(
      z.object({ label: z.string(), count: z.number().int() }),
    ),
  })
  .strict();

// ---------------------------------------------------------------------------
// Pure helpers (tested with node:test, no extra dependency)

/** Stable, lowercase URL slug from a name. */
export function slugifySiteName(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
  return base || "item";
}

/**
 * Visitor answers are untrusted data. Strip every tag and decode the handful
 * of entities a browser would otherwise turn into markup, yielding plain text
 * that React renders as escaped text. No visitor HTML is ever stored raw.
 */
export function sanitizeVisitorValue(value: string): string {
  const decoded = value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&amp;/g, "&");
  return decoded
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
}

export function sanitizeVisitorData(
  data: Record<string, string | number | boolean | null>,
): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(data)) {
    out[key] = typeof value === "string" ? sanitizeVisitorValue(value) : value;
  }
  return out;
}

export function validateSiteAnswers(
  fields: readonly SiteField[],
  input: Record<string, string | number | boolean | null>,
): { data: typeof input; email: string | null } | null {
  const data: typeof input = {};
  let email: string | null = null;
  for (const field of fields) {
    const value = Object.hasOwn(input, field.id) ? input[field.id] : undefined;
    const answer =
      typeof value === "string" ? sanitizeVisitorValue(value) : value;
    if (answer === undefined || answer === null || answer === "") {
      if (field.required && !field.hidden) return null;
      continue;
    }
    if (field.type === "checkbox") {
      if (
        answer !== true &&
        answer !== "true" &&
        answer !== false &&
        answer !== "false"
      )
        return null;
      const checked = answer === true || answer === "true";
      if (field.required && !field.hidden && !checked) return null;
      data[field.id] = checked;
      continue;
    }
    if (field.type === "number") {
      if (typeof answer === "boolean" || !Number.isFinite(Number(answer)))
        return null;
      data[field.id] = Number(answer);
      continue;
    }
    if (typeof answer !== "string") return null;
    if (field.type === "select" && !field.options.includes(answer)) return null;
    if (field.type === "date" && !z.iso.date().safeParse(answer).success)
      return null;
    if (field.type === "phone" || field.validation === "phone") {
      if (
        !/^\+?[\d(). \-]+$/.test(answer) ||
        answer.replace(/\D/g, "").length < 3
      )
        return null;
    }
    if (field.type === "email" || field.validation === "email") {
      if (!z.email().safeParse(answer).success) return null;
      email ??= answer;
    }
    data[field.id] = answer;
  }
  return { data, email };
}

/** Scoring for quizzes: sum numeric answers, then pick the matching tier. */
export function scoreQuiz(
  data: Record<string, string | number | boolean | null>,
  tiers: z.infer<typeof quizTierSchema>[],
): { score: number; label: string | null } {
  let score = 0;
  for (const value of Object.values(data)) {
    if (typeof value === "number" && Number.isFinite(value)) score += value;
    else if (typeof value === "string" && /^\d+$/.test(value))
      score += Number(value);
  }
  score = Math.round(Math.max(0, Math.min(100, score)));
  const tier = tiers.find((t) => score >= t.min && score <= t.max);
  return { score, label: tier?.label ?? null };
}

// ---------------------------------------------------------------------------
// Custom domains (verified by TXT record, routed by request Host)

export const siteDomainSchema = z
  .object({
    id: z.string().uuid(),
    objectId: z.string().uuid(),
    host: z.string(),
    verificationValue: z.string(),
    verifiedAt: z.string().nullable(),
    createdAt: z.string(),
  })
  .strict();
export type SiteDomain = z.infer<typeof siteDomainSchema>;

export const createSiteDomainSchema = z
  .object({
    objectId: z.string().uuid(),
    domain: z
      .string()
      .trim()
      .min(3, { error: "Enter a domain." })
      .max(253, { error: "That domain is too long." }),
  })
  .strict();
export type CreateSiteDomainInput = z.infer<typeof createSiteDomainSchema>;

export const siteDomainIdSchema = z.object({ id: z.string().uuid() }).strict();

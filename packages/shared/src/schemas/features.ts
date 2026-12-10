import * as z from "zod";

// ---------------------------------------------------------------------------
// Workspace feature flags

/** A workspace feature the owner can switch on or off. */
export const featureFlagSchema = z.enum([
  "inbox",
  "knowledge",
  "pipeline",
  "contacts",
  "companies",
  "appointments",
  "agent",
  "agentHandoff",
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
  "workflows",
  "mediaStorage",
  "socialPlanner",
  "marketingEmails",
  "snippets",
  "countdownTimers",
  "triggerLinks",
  "brandBoards",
  "adManager",
  "affiliates",
  "siteAi",
]);
export type FeatureFlagId = z.infer<typeof featureFlagSchema>;

export const locationControls = [
  "calendars", "bookingWidgets", "calendarGoogle", "calendarMicrosoft", "calendarIcloud", "calendarIcs",
  "mailboxes", "mailboxOutlook", "mailboxGoogle", "mailboxYahoo", "mailboxImap", "mailboxSmtp", "mailboxResend",
  "inboxEmail", "bookingEmails", "workflowEmail", "emailSignatures",
  "channelSms", "channelWhatsapp", "channelTelegram", "channelMessenger",
  "marketingEmailLoops", "marketingEmailBrevo", "marketingEmailCustomerio", "marketingEmailMailchimp",
  "adsMeta", "adsGoogle", "adsLinkedin", "adPixels", "adConversions",
  "socialCalendar", "socialQueue", "socialRecurring", "socialRss", "socialBulk", "socialInvites", "socialAnalytics",
] as const;
export type LocationControlId = (typeof locationControls)[number];

export const socialLocationControls = [
  "social:facebook", "social:instagram", "social:linkedin", "social:tiktok", "social:youtube",
  "social:pinterest", "social:threads", "social:bluesky", "social:gbp", "social:community",
] as const;

export const locationFeatureSchema = z.enum([
  ...featureFlagSchema.options,
  ...locationControls,
  ...socialLocationControls,
]);
export type LocationFeatureId = z.infer<typeof locationFeatureSchema>;

/**
 * Every feature's on/off state; features are on until the owner turns them
 * off. `agentHandoff` is a sub-feature of `agent` — that relationship is a UI
 * concern, so the schema stays flat.
 */
export const workspaceFeaturesSchema = z
  .object({
    inbox: z.boolean(),
    knowledge: z.boolean(),
    pipeline: z.boolean(),
    contacts: z.boolean(),
    companies: z.boolean(),
    appointments: z.boolean(),
    agent: z.boolean(),
    agentHandoff: z.boolean(),
    funnels: z.boolean(),
    websites: z.boolean(),
    stores: z.boolean(),
    webinars: z.boolean(),
    analytics: z.boolean(),
    blogs: z.boolean(),
    wordpress: z.boolean(),
    clientPortal: z.boolean(),
    forms: z.boolean(),
    surveys: z.boolean(),
    quizzes: z.boolean(),
    chatWidget: z.boolean(),
    qrCodes: z.boolean(),
    workflows: z.boolean(),
    mediaStorage: z.boolean(),
    socialPlanner: z.boolean(),
    disabledSocialPlatforms: z.array(z.string()),
    disabledLocationFeatures: z.array(z.string()).default([]),
    marketingEmails: z.boolean(),
    snippets: z.boolean(),
    countdownTimers: z.boolean(),
    triggerLinks: z.boolean(),
    brandBoards: z.boolean(),
    adManager: z.boolean(),
    affiliates: z.boolean(),
    siteAi: z.boolean(),
  })
  .strict();
export type WorkspaceFeatures = z.infer<typeof workspaceFeaturesSchema>;

/** Owner-sent update: any subset of the flags. */
export const saveWorkspaceFeaturesSchema = workspaceFeaturesSchema
  .omit({ disabledSocialPlatforms: true, disabledLocationFeatures: true })
  .partial();
export type SaveWorkspaceFeaturesInput = z.infer<
  typeof saveWorkspaceFeaturesSchema
>;

export const locationFeaturePolicySchema = z.object({
  workspaceId: z.uuid(),
  workspaceName: z.string(),
  revision: z.string(),
  features: workspaceFeaturesSchema,
  unconfiguredIntegrations: z.array(locationFeatureSchema),
});

export const updateLocationFeatureSchema = locationFeaturePolicySchema
  .pick({ workspaceId: true, revision: true })
  .extend({ revision: z.iso.datetime(), feature: locationFeatureSchema, enabled: z.boolean() });

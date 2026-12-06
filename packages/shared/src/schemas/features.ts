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
  "siteAi",
]);
export type FeatureFlagId = z.infer<typeof featureFlagSchema>;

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
    marketingEmails: z.boolean(),
    snippets: z.boolean(),
    countdownTimers: z.boolean(),
    triggerLinks: z.boolean(),
    brandBoards: z.boolean(),
    adManager: z.boolean(),
    siteAi: z.boolean(),
  })
  .strict();
export type WorkspaceFeatures = z.infer<typeof workspaceFeaturesSchema>;

/** Owner-sent update: any subset of the flags. */
export const saveWorkspaceFeaturesSchema = workspaceFeaturesSchema.partial();
export type SaveWorkspaceFeaturesInput = z.infer<
  typeof saveWorkspaceFeaturesSchema
>;

import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { z } from "zod";
import {
  siteDomainErrors,
  siteErrors,
  siteFolderErrors,
  siteOwnerErrors,
  sitePublicErrors,
} from "../errors";
import {
  createSiteDomainSchema,
  createSiteFolderSchema,
  createSiteObjectSchema,
  siteDomainIdSchema,
  siteDomainSchema,
  listSiteObjectsResultSchema,
  listSiteObjectsSchema,
  listSubmissionsResultSchema,
  listSubmissionsSchema,
  moveSiteObjectSchema,
  publicSubmitResultSchema,
  publicSubmitSchema,
  publishSiteObjectSchema,
  siteAnalyticsInputSchema,
  siteAnalyticsResultSchema,
  siteFolderSchema,
  siteIdSchema,
  siteObjectDetailSchema,
  siteObjectSummarySchema,
  siteSnapshotSchema,
  siteSubmissionSchema,
  updateSiteObjectSchema,
} from "../schemas/sites";
import {
  aiGenerateSectionInputSchema,
  aiGenerateSectionResultSchema,
  aiRewriteInputSchema,
  aiRewriteResultSchema,
  aiSeoInputSchema,
  aiSeoResultSchema,
  aiTranslateInputSchema,
  aiTranslateResultSchema,
  siteAiUsageSchema,
} from "../schemas/sites-ai";
import {
  createSiteTemplateSchema,
  listSiteTemplatesResultSchema,
  listSiteTemplatesSchema,
  siteTemplateIdSchema,
  siteTemplateSchema,
} from "../schemas/sites-templates";
import {
  siteAiErrors,
  siteAiUsageErrors,
  siteTemplateErrors,
} from "../sites-ai-errors";

const tag = "Sites";

/** Owner procedures for the shared Sites engine. */
export const sitesOwnerContract = {
  list: oc
    .errors(siteOwnerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/sites/objects",
        summary: "List Sites objects",
        tags: [tag],
      }),
    )
    .input(listSiteObjectsSchema)
    .output(listSiteObjectsResultSchema),
  get: oc
    .errors(siteOwnerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/sites/objects/{id}",
        summary: "Get one Sites object",
        tags: [tag],
      }),
    )
    .input(siteIdSchema)
    .output(siteObjectDetailSchema),
  create: oc
    .errors(siteFolderErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/sites/objects",
        summary: "Create a Sites object",
        tags: [tag],
      }),
    )
    .input(createSiteObjectSchema)
    .output(siteObjectDetailSchema),
  update: oc
    .errors(siteOwnerErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/sites/objects/{id}",
        summary: "Save a Sites document",
        tags: [tag],
      }),
    )
    .input(updateSiteObjectSchema)
    .output(siteObjectDetailSchema),
  remove: oc
    .errors(siteOwnerErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/sites/objects/{id}",
        summary: "Delete a Sites object",
        tags: [tag],
      }),
    )
    .input(siteIdSchema)
    .output(z.object({ ok: z.literal(true) })),
  duplicate: oc
    .errors(siteOwnerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/sites/objects/{id}/duplicate",
        summary: "Duplicate a Sites object",
        tags: [tag],
      }),
    )
    .input(siteIdSchema)
    .output(siteObjectDetailSchema),
  move: oc
    .errors(siteFolderErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/sites/objects/{id}/folder",
        summary: "Move a Sites object to a folder",
        tags: [tag],
      }),
    )
    .input(moveSiteObjectSchema)
    .output(siteObjectSummarySchema),
  publish: oc
    .errors(siteOwnerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/sites/objects/{id}/publish",
        summary: "Publish an immutable snapshot",
        tags: [tag],
      }),
    )
    .input(publishSiteObjectSchema)
    .output(siteObjectSummarySchema),
  versions: oc
    .errors(siteOwnerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/sites/objects/{id}/versions",
        summary: "List published snapshots (read-only)",
        tags: [tag],
      }),
    )
    .input(siteIdSchema)
    .output(z.array(siteSnapshotSchema)),

  domainList: oc
    .errors(siteDomainErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/sites/domains",
        summary: "List custom domains",
        tags: [tag],
      }),
    )
    .input(siteIdSchema.optional())
    .output(z.array(siteDomainSchema)),
  domainCreate: oc
    .errors(siteDomainErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/sites/domains",
        summary: "Connect a custom domain",
        tags: [tag],
      }),
    )
    .input(createSiteDomainSchema)
    .output(siteDomainSchema),
  domainVerify: oc
    .errors(siteDomainErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/sites/domains/{id}/verify",
        summary: "Verify a domain TXT record",
        tags: [tag],
      }),
    )
    .input(siteDomainIdSchema)
    .output(siteDomainSchema),
  domainRemove: oc
    .errors(siteDomainErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/sites/domains/{id}",
        summary: "Remove a custom domain",
        tags: [tag],
      }),
    )
    .input(siteDomainIdSchema)
    .output(z.object({ ok: z.literal(true) })),
  listTemplates: oc
    .errors(siteTemplateErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/sites/templates",
        summary: "List saved section and page templates",
        tags: [tag],
      }),
    )
    .input(listSiteTemplatesSchema)
    .output(listSiteTemplatesResultSchema),
  createTemplate: oc
    .errors(siteTemplateErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/sites/templates",
        summary: "Save a section or page template",
        tags: [tag],
      }),
    )
    .input(createSiteTemplateSchema)
    .output(siteTemplateSchema),
  removeTemplate: oc
    .errors(siteTemplateErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/sites/templates/{id}",
        summary: "Delete a saved template",
        tags: [tag],
      }),
    )
    .input(siteTemplateIdSchema)
    .output(z.object({ ok: z.literal(true) })),
  getAiUsage: oc
    .errors(siteAiUsageErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/sites/ai/usage",
        summary: "Sites AI requests used this month",
        tags: [tag],
      }),
    )
    .output(siteAiUsageSchema),
  aiGenerateSection: oc
    .errors(siteAiErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/sites/ai/section",
        summary: "Generate a section with AI",
        tags: [tag],
      }),
    )
    .input(aiGenerateSectionInputSchema)
    .output(aiGenerateSectionResultSchema),
  aiRewrite: oc
    .errors(siteAiErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/sites/ai/rewrite",
        summary: "Rewrite block text with AI",
        tags: [tag],
      }),
    )
    .input(aiRewriteInputSchema)
    .output(aiRewriteResultSchema),
  aiSeo: oc
    .errors(siteAiErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/sites/ai/seo",
        summary: "Suggest a page title and description with AI",
        tags: [tag],
      }),
    )
    .input(aiSeoInputSchema)
    .output(aiSeoResultSchema),
  aiTranslate: oc
    .errors(siteAiErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/sites/ai/translate",
        summary: "Translate texts with AI",
        tags: [tag],
      }),
    )
    .input(aiTranslateInputSchema)
    .output(aiTranslateResultSchema),
  rotateSubmitToken: oc
    .errors(siteOwnerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/sites/objects/{id}/submit-token",
        summary: "Rotate a public submit token",
        tags: [tag],
      }),
    )
    .input(siteIdSchema)
    .output(z.object({ submitToken: z.string() })),
  listFolders: oc
    .errors(siteOwnerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/sites/folders",
        summary: "List Sites folders",
        tags: [tag],
      }),
    )
    .output(z.array(siteFolderSchema)),
  createFolder: oc
    .errors(siteOwnerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/sites/folders",
        summary: "Create a Sites folder",
        tags: [tag],
      }),
    )
    .input(createSiteFolderSchema)
    .output(siteFolderSchema),
  deleteFolder: oc
    .errors(siteFolderErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/sites/folders/{id}",
        summary: "Delete an empty Sites folder",
        tags: [tag],
      }),
    )
    .input(siteIdSchema)
    .output(z.object({ ok: z.literal(true) })),
  listSubmissions: oc
    .errors(siteOwnerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/sites/submissions",
        summary: "List submissions",
        tags: [tag],
      }),
    )
    .input(listSubmissionsSchema)
    .output(listSubmissionsResultSchema),
  getSubmission: oc
    .errors({ ...siteOwnerErrors, NOT_FOUND: siteErrors.NOT_FOUND })
    .meta(
      openapi({
        method: "GET",
        path: "/sites/submissions/{id}",
        summary: "Get one submission",
        tags: [tag],
      }),
    )
    .input(siteIdSchema)
    .output(siteSubmissionSchema),
  analytics: oc
    .errors(siteOwnerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/sites/analytics",
        summary: "Query Sites analytics events",
        tags: [tag],
      }),
    )
    .input(siteAnalyticsInputSchema)
    .output(siteAnalyticsResultSchema),
  recordPageView: oc
    .errors(sitePublicErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/public/sites/view",
        summary: "Record a public page view",
        tags: [tag],
      }),
    )
    .input(
      z.object({
        token: z.string().min(20).max(2000),
        path: z.string().max(500).optional(),
      }),
    )
    .output(z.object({ ok: z.literal(true) })),
};

/**
 * Unauthenticated procedures. Authorization is purely by the capability token
 * carried in the input; workspace identity is resolved from that token, never
 * from client input.
 */
export const sitesPublicContract = {
  submit: oc
    .errors(sitePublicErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/public/sites/submit",
        summary: "Submit to a published Sites object",
        tags: [tag],
      }),
    )
    .input(publicSubmitSchema)
    .output(publicSubmitResultSchema),
};

export const sitesContract = {
  sites: {
    ...sitesOwnerContract,
    submit: sitesPublicContract.submit,
  },
};

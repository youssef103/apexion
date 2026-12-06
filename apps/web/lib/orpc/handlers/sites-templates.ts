import "server-only";
import {
  createSiteTemplate,
  deleteSiteTemplate,
  listSiteTemplates,
  SiteTemplateLimitReachedError,
  type SiteTemplateRecord,
} from "@systemcraft/db";
import {
  SITE_TEMPLATE_LIMITS,
  SiteTemplateLimitError,
  SiteTemplateNotFoundError,
  siteTemplateSchema,
  type SiteTemplate,
} from "@systemcraft/shared";
import { ownerProcedure } from "../procedures";
import { assertAnyFeature } from "../feature-guard";

/** The areas whose editors use the page builder and so save templates. */
const TEMPLATE_FLAGS = [
  "funnels",
  "websites",
  "stores",
  "webinars",
  "blogs",
  "clientPortal",
] as const;

/** Stored rows that no longer satisfy the schema are skipped, never returned. */
export function toSiteTemplate(
  record: SiteTemplateRecord,
): SiteTemplate | null {
  const parsed = siteTemplateSchema.safeParse({
    id: record.id,
    kind: record.kind,
    name: record.name,
    description: record.description,
    siteKind: record.siteKind,
    thumbnail: record.thumbnail,
    payload: record.payload,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  });
  return parsed.success ? parsed.data : null;
}

export const listTemplates = ownerProcedure.sites.listTemplates.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, TEMPLATE_FLAGS);
    const result = await listSiteTemplates(context.workspaceId, {
      ...(input.kind ? { kind: input.kind } : {}),
      page: input.page,
      pageSize: input.pageSize,
    });
    return {
      items: result.items.flatMap((record) => {
        const template = toSiteTemplate(record);
        return template ? [template] : [];
      }),
      total: result.total,
      page: input.page,
      pageSize: input.pageSize,
      limit: SITE_TEMPLATE_LIMITS.maxPerWorkspace,
    };
  },
);

export const createTemplate = ownerProcedure.sites.createTemplate.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, TEMPLATE_FLAGS);
    let record: SiteTemplateRecord;
    try {
      record = await createSiteTemplate(
        context.workspaceId,
        {
          kind: input.kind,
          name: input.name,
          description: input.description ?? null,
          siteKind: input.siteKind ?? null,
          thumbnail: input.thumbnail ?? null,
          payload: input.payload as never,
        },
        SITE_TEMPLATE_LIMITS.maxPerWorkspace,
      );
    } catch (error) {
      if (error instanceof SiteTemplateLimitReachedError) {
        throw new SiteTemplateLimitError({ data: { limit: error.limit } });
      }
      throw error;
    }
    const template = toSiteTemplate(record);
    if (!template) throw new Error("A saved template failed validation.");
    return template;
  },
);

export const removeTemplate = ownerProcedure.sites.removeTemplate.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, TEMPLATE_FLAGS);
    // Scoped by workspace in the query: another workspace's id is a plain
    // not-found, indistinguishable from a missing one.
    const removed = await deleteSiteTemplate(context.workspaceId, input.id);
    if (!removed) throw new SiteTemplateNotFoundError();
    return { ok: true as const };
  },
);

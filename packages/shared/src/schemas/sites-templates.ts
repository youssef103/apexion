import * as z from "zod";
import { siteBlockSchema, sitePageSchema } from "./sites.ts";

// ---------------------------------------------------------------------------
// Saved Sites templates (workspace scoped section and page layouts)

export const SITE_TEMPLATE_LIMITS = {
  /** Saved templates per workspace; creating past this fails with a typed error. */
  maxPerWorkspace: 200,
  /** Serialized payload size in characters. */
  maxPayloadChars: 400_000,
  maxNameLength: 120,
  maxDescriptionLength: 500,
} as const;

export const siteTemplateKindSchema = z.enum(["section", "page"]);
export type SiteTemplateKind = z.infer<typeof siteTemplateKindSchema>;

/**
 * One builder section. Derived from the page schema so a template can never
 * accept a shape the document would reject.
 */
export const siteTemplateSectionSchema =
  sitePageSchema.shape.sections.unwrap().element;
export type SiteTemplateSection = z.infer<typeof siteTemplateSectionSchema>;

/** A page layout: flat blocks and/or sections, without page identity or SEO. */
export const siteTemplatePagePayloadSchema = z
  .object({
    blocks: z.array(siteBlockSchema).max(500).default([]),
    sections: z.array(siteTemplateSectionSchema).max(100).optional(),
  })
  .strict();
export type SiteTemplatePagePayload = z.infer<
  typeof siteTemplatePagePayloadSchema
>;

export const siteTemplatePayloadSchema = z.union([
  siteTemplateSectionSchema,
  siteTemplatePagePayloadSchema,
]);

/** True when the serialized payload fits the per-template cap. */
export function siteTemplatePayloadWithinLimit(payload: unknown): boolean {
  try {
    const text = JSON.stringify(payload);
    return (
      typeof text === "string" &&
      text.length <= SITE_TEMPLATE_LIMITS.maxPayloadChars
    );
  } catch {
    return false;
  }
}

const nameSchema = z
  .string()
  .trim()
  .min(1, { error: "Name the template." })
  .max(SITE_TEMPLATE_LIMITS.maxNameLength);

const metaShape = {
  name: nameSchema,
  description: z
    .string()
    .trim()
    .max(SITE_TEMPLATE_LIMITS.maxDescriptionLength)
    .optional(),
  /** Hint of the Sites area the template was saved from (for filtering). */
  siteKind: z.string().trim().min(1).max(40).optional(),
  /** https or root-relative image url used as a preview. */
  thumbnail: z
    .string()
    .trim()
    .max(2000)
    .refine(
      (value) => /^https:\/\/\S+$/.test(value) || /^\/(?!\/)\S*$/.test(value),
      {
        error: "Use an https or root-relative image address.",
      },
    )
    .optional(),
} as const;

const payloadTooLarge = {
  error: "This template is too large to save.",
  path: ["payload"],
};

export const createSiteTemplateSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("section"),
      ...metaShape,
      payload: siteTemplateSectionSchema,
    })
    .strict()
    .refine(
      (value) => siteTemplatePayloadWithinLimit(value.payload),
      payloadTooLarge,
    ),
  z
    .object({
      kind: z.literal("page"),
      ...metaShape,
      payload: siteTemplatePagePayloadSchema,
    })
    .strict()
    .refine(
      (value) => siteTemplatePayloadWithinLimit(value.payload),
      payloadTooLarge,
    ),
]);
export type CreateSiteTemplateInput = z.infer<typeof createSiteTemplateSchema>;

const templateRecordShape = {
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  siteKind: z.string().nullable(),
  thumbnail: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
} as const;

export const siteTemplateSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("section"),
      ...templateRecordShape,
      payload: siteTemplateSectionSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal("page"),
      ...templateRecordShape,
      payload: siteTemplatePagePayloadSchema,
    })
    .strict(),
]);
export type SiteTemplate = z.infer<typeof siteTemplateSchema>;

export const listSiteTemplatesSchema = z
  .object({
    kind: siteTemplateKindSchema.optional(),
    page: z.number().int().min(1).max(10_000).default(1),
    pageSize: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListSiteTemplatesInput = z.infer<typeof listSiteTemplatesSchema>;

export const listSiteTemplatesResultSchema = z
  .object({
    items: z.array(siteTemplateSchema),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
    /** Per-workspace cap, so the UI can show "12 of 200". */
    limit: z.number().int(),
  })
  .strict();
export type ListSiteTemplatesResult = z.infer<
  typeof listSiteTemplatesResultSchema
>;

export const siteTemplateIdSchema = z
  .object({ id: z.string().uuid() })
  .strict();

// ---------------------------------------------------------------------------
// Re-identifying a payload

type IdFactory = () => string;

function reidBlocks<T extends { id: string }>(
  blocks: readonly T[],
  nextId: IdFactory,
): T[] {
  return blocks.map((block) => ({ ...block, id: nextId() }));
}

/** A copy of one section with fresh section, column and block ids. */
export function reidSiteTemplateSection(
  section: SiteTemplateSection,
  nextId: IdFactory = () => globalThis.crypto.randomUUID(),
): SiteTemplateSection {
  return {
    ...section,
    id: nextId(),
    columns: section.columns.map((column) => ({
      ...column,
      id: nextId(),
      blocks: reidBlocks(column.blocks, nextId),
    })),
  };
}

/** A copy of a page payload with fresh ids everywhere. */
export function reidSiteTemplatePagePayload(
  payload: SiteTemplatePagePayload,
  nextId: IdFactory = () => globalThis.crypto.randomUUID(),
): SiteTemplatePagePayload {
  return {
    ...payload,
    blocks: reidBlocks(payload.blocks, nextId),
    ...(payload.sections
      ? {
          sections: payload.sections.map((section) =>
            reidSiteTemplateSection(section, nextId),
          ),
        }
      : {}),
  };
}

/**
 * Returns a copy of a stored template with fresh uuids for the section,
 * column and block ids. Insert the copy, never the stored payload, so the
 * same template can be used repeatedly without id collisions.
 */
export function reidSiteTemplate(
  template: Pick<SiteTemplate, "kind" | "payload">,
  nextId: IdFactory = () => globalThis.crypto.randomUUID(),
): SiteTemplate["payload"] {
  return template.kind === "section"
    ? reidSiteTemplateSection(template.payload as SiteTemplateSection, nextId)
    : reidSiteTemplatePagePayload(
        template.payload as SiteTemplatePagePayload,
        nextId,
      );
}

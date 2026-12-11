import * as z from "zod";
import { emailTemplateDocumentSchema } from "./schemas/marketing.ts";
import { siteDocumentSchema } from "./schemas/sites.ts";
import { templateThumbSchema } from "./templates-thumb.ts";

/**
 * Predefined templates live as JSON files outside every app bundle (a
 * `templates/` folder read at runtime). Files are untrusted input: each one is
 * parsed with the schemas below, its placeholder ids are replaced with fresh
 * uuids, and its text is scanned before anything reaches a workspace.
 */

export const TEMPLATE_AREAS = ["email", "workflow", "marketing", "sites"] as const;
export type TemplateArea = (typeof TEMPLATE_AREAS)[number];

export const TEMPLATE_TIERS = ["free", "pro"] as const;
export const TEMPLATE_MAX_BYTES = 200_000;

const idSlug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60);

const metaShape = {
  id: idSlug,
  locale: z.enum(["en", "ar"]),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(300),
  tier: z.enum(TEMPLATE_TIERS),
  category: z.string().trim().min(1).max(40),
} as const;

export const emailTemplateFileSchema = z
  .strictObject({
    ...metaShape,
    subject: z.string().trim().min(1).max(160),
    preheader: z.string().trim().max(160),
    document: emailTemplateDocumentSchema,
  });
export type EmailTemplateFile = z.infer<typeof emailTemplateFileSchema>;

const workflowStepSchema = z.strictObject({
  kind: z.string().min(1).max(60),
  name: z.string().trim().min(1).max(120),
  settings: z
    .array(z.strictObject({ key: z.string().min(1).max(60), value: z.string().max(5000) }))
    .max(30),
  ref: z.string().max(60).optional(),
  after: z.string().max(60).optional(),
  path: z.enum(["branch", "none"]).optional(),
  condition: z
    .strictObject({
      field: z.string().max(60),
      operator: z.string().max(40),
      value: z.string().max(200),
    })
    .nullable()
    .optional(),
});
export const workflowTemplateFileSchema = z.strictObject({
  ...metaShape,
  steps: z.array(workflowStepSchema).min(2).max(40),
});
export type WorkflowTemplateFile = z.infer<typeof workflowTemplateFileSchema>;

export const marketingTemplateFileSchema = z.strictObject({
  ...metaShape,
  type: z.enum(["text", "email"]),
  subject: z.string().trim().max(160).nullable(),
  body: z.string().min(1).max(20_000),
});
export type MarketingTemplateFile = z.infer<typeof marketingTemplateFileSchema>;

export const siteTemplateFileSchema = z.strictObject({
  ...metaShape,
  kind: z.enum(["funnels", "websites", "forms", "stores"]),
  document: siteDocumentSchema,
});
export type SiteTemplateFile = z.infer<typeof siteTemplateFileSchema>;

export const templateFileSchemas = {
  email: emailTemplateFileSchema,
  workflow: workflowTemplateFileSchema,
  marketing: marketingTemplateFileSchema,
  sites: siteTemplateFileSchema,
} as const;

// ---------------------------------------------------------------------------
// Fresh ids

const PLACEHOLDER = /^~[a-z0-9]+$/;

/**
 * Replaces every `~name` placeholder string with one uuid per name, so ids
 * that point at each other (a slide's field ids) stay consistent and no two
 * uses of a template share an id.
 */
export function mintTemplateIds<T>(value: T, newId: () => string): T {
  const minted = new Map<string, string>();
  const walk = (node: unknown): unknown => {
    if (typeof node === "string") {
      if (!PLACEHOLDER.test(node)) return node;
      let id = minted.get(node);
      if (!id) {
        id = newId();
        minted.set(node, id);
      }
      return id;
    }
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === "object") {
      return Object.fromEntries(
        Object.entries(node).map(([key, item]) => [key, walk(item)]),
      );
    }
    return node;
  };
  return walk(value) as T;
}

// ---------------------------------------------------------------------------
// Safety scan

const ALLOWED_TAG = /<\/?(?:p|br|strong|em|u|ul|ol|li|h2|h3|blockquote)\s*\/?>/gi;
const ALLOWED_LINK = /<a href="https:\/\/[^"\s<>]+"(?: [a-z-]+="[^"<>]*")*>|<\/a>/gi;
const DANGEROUS = [
  /<\s*script/i,
  /<\s*iframe/i,
  /<\s*object/i,
  /<\s*embed/i,
  /<\s*style/i,
  /<\s*svg/i,
  /javascript\s*:/i,
  /vbscript\s*:/i,
  /data\s*:\s*text\/html/i,
  /\bon[a-z]{3,}\s*=/i,
  /http:\/\//i,
];

function* strings(node: unknown): Generator<string> {
  if (typeof node === "string") yield node;
  else if (Array.isArray(node)) for (const item of node) yield* strings(item);
  else if (node && typeof node === "object")
    for (const item of Object.values(node)) yield* strings(item);
}

/** Problems found in a template's text; empty when it is safe. */
export function templateSafetyIssues(template: unknown): string[] {
  const issues: string[] = [];
  for (const text of strings(template)) {
    for (const pattern of DANGEROUS) {
      if (pattern.test(text)) issues.push(`${pattern}: ${text.slice(0, 60)}`);
    }
  }
  return issues;
}

/** HTML that uses only simple formatting tags and https links. */
export function isSimpleSafeHtml(html: string): boolean {
  return !/[<>]/.test(html.replace(ALLOWED_TAG, "").replace(ALLOWED_LINK, ""));
}

/** The one parse path for any template file: JSON → ids → schema → scan. */
export function parseTemplateFile(
  area: TemplateArea,
  raw: unknown,
  newId: () => string,
) {
  const issues = templateSafetyIssues(raw);
  if (issues.length > 0) {
    throw new Error(`Unsafe template text: ${issues[0]}`);
  }
  const minted = mintTemplateIds(raw, newId);
  return templateFileSchemas[area].parse(minted);
}

// ---------------------------------------------------------------------------
// API shapes

export const templateSummarySchema = z.strictObject({
  area: z.enum(TEMPLATE_AREAS),
  id: idSlug,
  name: z.string(),
  description: z.string(),
  tier: z.enum(TEMPLATE_TIERS),
  category: z.string(),
  locale: z.enum(["en", "ar"]),
  /** Sites: funnels, websites, forms or stores. Marketing: text or email. */
  kind: z.string().optional(),
  /** A structural preview the client draws as a thumbnail. */
  thumb: templateThumbSchema,
});
export type TemplateSummary = z.infer<typeof templateSummarySchema>;

export const listTemplatesSchema = z.strictObject({
  area: z.enum(TEMPLATE_AREAS),
});

export const getTemplateSchema = z.strictObject({
  area: z.enum(TEMPLATE_AREAS),
  id: idSlug,
});

export const templateResultSchema = z.discriminatedUnion("area", [
  z.strictObject({ area: z.literal("email"), template: emailTemplateFileSchema }),
  z.strictObject({ area: z.literal("workflow"), template: workflowTemplateFileSchema }),
  z.strictObject({ area: z.literal("marketing"), template: marketingTemplateFileSchema }),
  z.strictObject({ area: z.literal("sites"), template: siteTemplateFileSchema }),
]);
export type TemplateResult = z.infer<typeof templateResultSchema>;

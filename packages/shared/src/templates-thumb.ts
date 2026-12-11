import * as z from "zod";
import type {
  EmailTemplateFile,
  MarketingTemplateFile,
  SiteTemplateFile,
  WorkflowTemplateFile,
} from "./templates.ts";

/**
 * A small, structural description of a template, enough to draw a thumbnail.
 * It carries only layout codes, strict #rrggbb colours and short plain text,
 * never markup, so the client can render it without trusting anything.
 */

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const align = z.enum(["left", "center", "right"]);

const emailRow = z.strictObject({
  /** h heading, p paragraph, b button, q quote, l list, d divider, i image, c columns */
  k: z.enum(["h", "p", "b", "q", "l", "d", "i", "c"]),
  align: align.optional(),
  color: color.optional(),
  /** Lines (p), items (l) or cells (c). */
  n: z.number().int().min(1).max(4).optional(),
  big: z.boolean().optional(),
});

const siteSection = z.strictObject({
  bg: color.optional(),
  fg: color.optional(),
  center: z.boolean().optional(),
  cols: z.number().int().min(1).max(4),
  /** h heading, p text, b button, f form, t testimonial, q faq, c countdown, l logos, i image */
  blocks: z.array(z.enum(["h", "p", "b", "f", "t", "q", "c", "l", "i"])).max(5),
});

export const templateThumbSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("email"),
    bg: color.optional(),
    accent: color.optional(),
    rows: z.array(emailRow).max(9),
  }),
  z.strictObject({
    type: z.literal("page"),
    sections: z.array(siteSection).max(7),
  }),
  z.strictObject({
    type: z.literal("form"),
    fields: z.array(z.enum(["line", "area", "select", "check"])).max(6),
    slides: z.number().int().min(1).max(8),
  }),
  z.strictObject({
    type: z.literal("store"),
    products: z.number().int().min(1).max(12),
  }),
  z.strictObject({
    type: z.literal("workflow"),
    steps: z
      .array(
        z.strictObject({
          k: z.enum(["trigger", "action", "wait", "branch"]),
          label: z.string().max(40),
        }),
      )
      .max(6),
    more: z.number().int().min(0).max(60),
  }),
  z.strictObject({
    type: z.literal("snippet"),
    email: z.boolean(),
    subject: z.string().max(80),
    text: z.string().max(140),
  }),
]);
export type TemplateThumb = z.infer<typeof templateThumbSchema>;

const hex = (value: unknown): string | undefined =>
  typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)
    ? value
    : undefined;

export function emailThumb(file: EmailTemplateFile): TemplateThumb {
  const rows: z.infer<typeof emailRow>[] = [];
  let accent: string | undefined;
  for (const block of file.document.blocks) {
    if (rows.length >= 9) break;
    switch (block.type) {
      case "heading":
        rows.push({ k: "h", align: block.align, color: hex(block.color), big: block.level === "h1" });
        break;
      case "text":
        rows.push({ k: "p", align: block.align, color: hex(block.color), n: Math.min(3, Math.max(1, Math.ceil(block.text.length / 70))) });
        break;
      case "button":
        accent ??= hex(block.background);
        rows.push({ k: "b", align: block.align, color: hex(block.background) });
        break;
      case "quote":
        rows.push({ k: "q", align: block.align });
        break;
      case "list":
        rows.push({ k: "l", n: Math.min(4, Math.max(1, block.items.length)) });
        break;
      case "divider":
        rows.push({ k: "d" });
        break;
      case "image":
        rows.push({ k: "i", align: block.align });
        break;
      case "columns":
        rows.push({ k: "c", n: Math.min(4, block.cells.length) });
        break;
      default:
        break;
    }
  }
  return { type: "email", bg: hex(file.document.style?.background), accent, rows };
}

const SITE_CODE: Record<string, "h" | "p" | "b" | "f" | "t" | "q" | "c" | "l" | "i"> = {
  heading: "h", text: "p", button: "b", form: "f", testimonial: "t", faq: "q", countdown: "c", logos: "l", image: "i", video: "i",
};

export function siteThumb(file: SiteTemplateFile): TemplateThumb {
  const doc = file.document;
  if (doc.kind === "forms" || doc.kind === "surveys") {
    const map = { text: "line", email: "line", phone: "line", number: "line", date: "line", textarea: "area", select: "select", checkbox: "check" } as const;
    return {
      type: "form",
      fields: doc.fields.slice(0, 6).map((f) => map[f.type]),
      slides: Math.max(1, Math.min(8, doc.slides.length)),
    };
  }
  if (doc.kind === "stores") {
    return { type: "store", products: Math.max(1, Math.min(12, doc.products.length)) };
  }
  const pages = doc.kind === "funnels" ? doc.steps : doc.kind === "websites" ? doc.pages : [];
  const first = pages[0];
  const sections = (first?.sections ?? []).slice(0, 7).map((section) => ({
    bg: hex(section.settings?.["background"]),
    fg: hex(section.settings?.["color"]),
    center: section.settings?.["align"] === "center" || undefined,
    cols: Math.min(4, Math.max(1, section.columns.length)),
    blocks: section.columns
      .flatMap((column) => column.blocks)
      .slice(0, 5)
      .map((block) => SITE_CODE[block.type] ?? "p"),
  }));
  return { type: "page", sections };
}

export function workflowThumb(file: WorkflowTemplateFile): TemplateThumb {
  const steps = file.steps.slice(0, 6).map((step, index) => ({
    k: (index === 0 ? "trigger" : step.kind === "wait" ? "wait" : step.kind === "ifElse" ? "branch" : "action") as "trigger" | "action" | "wait" | "branch",
    label: step.name.slice(0, 40),
  }));
  return { type: "workflow", steps, more: Math.max(0, file.steps.length - steps.length) };
}

export function snippetThumb(file: MarketingTemplateFile): TemplateThumb {
  const text = file.body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return { type: "snippet", email: file.type === "email", subject: (file.subject ?? "").slice(0, 80), text: text.slice(0, 140) };
}

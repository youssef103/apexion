import type {
  SiteDocument,
  SiteKind,
  SiteTemplatePagePayload,
} from "@systemcraft/shared";
import { defaultDocument } from "../defaults";
import { replacePageContent } from "./template-logic";

/** Kinds whose documents are pages of builder content, so a page template can seed them. */
export const TEMPLATE_CREATE_KINDS: readonly SiteKind[] = [
  "funnels",
  "websites",
];

export function supportsPageTemplates(kind: SiteKind): boolean {
  return TEMPLATE_CREATE_KINDS.includes(kind);
}

/**
 * The document for a new funnel or website whose first page (a funnel's first
 * step) holds the template's content. Everything else is the usual default.
 * Returns null for kinds that have no pages.
 */
export function documentFromPageTemplate(
  kind: SiteKind,
  payload: SiteTemplatePagePayload,
  options: { name?: string } = {},
): SiteDocument | null {
  const base = defaultDocument(kind, options);
  if (base.kind === "funnels") {
    const [first, ...rest] = base.steps;
    if (!first) return null;
    return { ...base, steps: [replacePageContent(first, payload), ...rest] };
  }
  if (base.kind === "websites") {
    const [first, ...rest] = base.pages;
    if (!first) return null;
    return { ...base, pages: [replacePageContent(first, payload), ...rest] };
  }
  return null;
}

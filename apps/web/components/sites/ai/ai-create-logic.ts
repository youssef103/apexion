import type { SiteDocument, SiteKind } from "@systemcraft/shared";
import type { BuilderSection } from "../page-builder-blocks";

/** Kinds built with the page builder, the only ones AI creation can fill. */
export const AI_CREATE_KINDS: readonly SiteKind[] = ["funnels", "websites"];

export function supportsAiCreate(kind: SiteKind): boolean {
  return AI_CREATE_KINDS.includes(kind);
}

/**
 * Puts a generated section on the first page (website) or step (funnel) of a new
 * document, replacing the placeholder blocks of the default document. Returns
 * null for kinds that do not use the page builder.
 */
export function documentWithSection(
  document: SiteDocument,
  section: BuilderSection,
): SiteDocument | null {
  if (document.kind === "funnels") {
    const [first, ...rest] = document.steps;
    if (!first) return null;
    return {
      ...document,
      steps: [{ ...first, blocks: [], sections: [section] }, ...rest],
    };
  }
  if (document.kind === "websites") {
    const [first, ...rest] = document.pages;
    if (!first) return null;
    return {
      ...document,
      pages: [{ ...first, blocks: [], sections: [section] }, ...rest],
    };
  }
  return null;
}

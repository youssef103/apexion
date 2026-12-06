import type { SiteDocument, SitePage } from "@systemcraft/shared";

export type PageDocument = Extract<
  SiteDocument,
  { kind: "funnels" | "websites" }
>;

export function isPageDocument(document: SiteDocument): document is PageDocument {
  return document.kind === "funnels" || document.kind === "websites";
}

export function pagesOf(document: PageDocument): SitePage[] {
  return document.kind === "funnels" ? document.steps : document.pages;
}

export function withPages(
  document: PageDocument,
  pages: SitePage[],
): PageDocument {
  return document.kind === "funnels"
    ? { ...document, steps: pages }
    : { ...document, pages };
}

export function createPage(
  name: string,
  slug: string,
  id: () => string = () => crypto.randomUUID(),
): SitePage {
  return {
    id: id(),
    name,
    slug,
    blocks: [{ id: id(), type: "heading", content: name, settings: {} }],
    seo: { title: "", description: "" },
  };
}

/** Patch one page's SEO fields, leaving the rest of the document untouched. */
export function setPageSeo(
  document: PageDocument,
  pageId: string,
  patch: Partial<SitePage["seo"]>,
): PageDocument {
  return withPages(
    document,
    pagesOf(document).map((page) =>
      page.id === pageId ? { ...page, seo: { ...page.seo, ...patch } } : page,
    ),
  );
}

/** All blocks of a page. Section mode wins once a page has any section. */
export function blocksOfPage(page: SitePage): SitePage["blocks"] {
  return page.sections && page.sections.length > 0
    ? page.sections.flatMap((section) =>
        section.columns.flatMap((column) => column.blocks),
      )
    : page.blocks;
}

export const SEO_TITLE_RECOMMENDED = 60;
export const SEO_DESCRIPTION_MIN = 70;
export const SEO_DESCRIPTION_RECOMMENDED = 160;

export type SeoLengthState = "empty" | "short" | "good" | "long";

export function seoTitleState(value: string): SeoLengthState {
  const length = value.trim().length;
  if (length === 0) return "empty";
  if (length > SEO_TITLE_RECOMMENDED) return "long";
  return length < 15 ? "short" : "good";
}

export function seoDescriptionState(value: string): SeoLengthState {
  const length = value.trim().length;
  if (length === 0) return "empty";
  if (length > SEO_DESCRIPTION_RECOMMENDED) return "long";
  return length < SEO_DESCRIPTION_MIN ? "short" : "good";
}

/** What a search result would show: falls back to the page name, truncates like search engines do. */
export function serpPreview(input: {
  title: string;
  fallbackTitle: string;
  description: string;
}): { title: string; description: string } {
  const clip = (value: string, max: number) =>
    value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
  return {
    title: clip(input.title.trim() || input.fallbackTitle.trim(), SEO_TITLE_RECOMMENDED),
    description: clip(input.description.trim(), SEO_DESCRIPTION_RECOMMENDED),
  };
}

/** How many pages are missing each SEO field, for the panel summary. */
export function seoCoverage(
  pages: ReadonlyArray<{ seo: { title: string; description: string } }>,
): { total: number; withTitle: number; withDescription: number } {
  return {
    total: pages.length,
    withTitle: pages.filter((page) => page.seo.title.trim()).length,
    withDescription: pages.filter((page) => page.seo.description.trim()).length,
  };
}

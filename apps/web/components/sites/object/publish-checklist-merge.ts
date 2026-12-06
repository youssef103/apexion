import {
  buildMergeCatalog,
  findMalformedMergeTokens,
  findMergeTokensInUrlOrigin,
  parseMergeTokens,
  validateMergeTokens,
  type MergeCatalogGroup,
  type MergeNamespace,
  type SitePage,
} from "@systemcraft/shared";
import { mergeFieldsOf } from "../../../lib/sites/merge-publish";
import { blocksOfPage } from "./document-helpers";
import type { ChecklistIssue, IssueCode } from "./publish-checklist";

/**
 * What the merge fields on a page mean for publishing. The page is static and
 * public, so a visitor has no contact: `contact.*` and `custom_fields.*` publish
 * as their fallback (or empty), and `custom_values.*` are baked in at publish.
 */
export type MergeChecklistContext = {
  /**
   * The workspace's merge fields, or `null` while they load (keys are then not
   * judged, so a slow list never produces false alarms).
   */
  catalog: readonly MergeCatalogGroup[] | null;
  /** Namespaces whose data could not be read: their keys are not judged either. */
  skipNamespaces?: readonly MergeNamespace[];
};

type Scanned = { value: string; kind: "text" | "url" };

const STANDARD_ONLY = buildMergeCatalog({});

function shorten(value: string, max = 60): string {
  const oneLine = value.replace(/\s+/g, " ").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
}

function scan(
  fields: readonly Scanned[],
  target: ChecklistIssue["target"],
  name: string,
  merge: MergeChecklistContext,
): ChecklistIssue[] {
  const found = new Map<IssueCode, ChecklistIssue>();
  const add = (
    code: IssueCode,
    severity: ChecklistIssue["severity"],
    detail: string,
  ) => {
    if (!found.has(code)) {
      found.set(code, { code, severity, name, target, detail: shorten(detail) });
    }
  };
  const catalog = merge.catalog ?? STANDARD_ONLY;
  const skip: MergeNamespace[] = merge.catalog
    ? [...(merge.skipNamespaces ?? [])]
    : ["custom_fields", "custom_values"];

  for (const field of fields) {
    if (!field.value.includes("{{")) continue;
    const malformed = findMalformedMergeTokens(field.value);
    if (malformed[0]) add("mergeMalformed", "blocker", malformed[0]);
    if (field.kind === "url") {
      const origin = findMergeTokensInUrlOrigin(field.value);
      if (origin[0]) add("mergeUrlOrigin", "blocker", origin[0].raw);
    }
    for (const token of parseMergeTokens(field.value)) {
      const visitorOnly =
        token.namespace === "contact" || token.namespace === "custom_fields";
      if (visitorOnly && token.fallback === null) {
        add("mergeNoFallback", "warning", token.raw);
      }
    }
    const validation = validateMergeTokens(field.value, catalog, {
      skipNamespaces: skip,
    });
    if (validation.unknown[0]) {
      add("mergeUnknown", "warning", validation.unknown[0].raw);
    }
  }
  return [...found.values()];
}

/** Merge issues of one page: its blocks (fix in the builder) and its SEO fields. */
export function pageMergeIssues(
  page: SitePage,
  merge: MergeChecklistContext,
): ChecklistIssue[] {
  const blockFields = blocksOfPage(page).flatMap((block) =>
    mergeFieldsOf(block),
  );
  const seoFields: Scanned[] = [
    { value: page.seo.title, kind: "text" },
    { value: page.seo.description, kind: "text" },
  ];
  return [
    ...scan(blockFields, { tab: "builder", id: page.id }, page.name, merge),
    ...scan(seoFields, { tab: "seo", id: page.id }, page.name, merge),
  ];
}

/** True when any page reads a custom value, which is copied in at publish time. */
export function usesCustomValues(pages: readonly SitePage[]): boolean {
  return pages.some((page) =>
    [
      ...blocksOfPage(page).flatMap((block) =>
        mergeFieldsOf(block).map((field) => field.value),
      ),
      page.seo.title,
      page.seo.description,
    ].some((value) =>
      parseMergeTokens(value).some((token) => token.namespace === "custom_values"),
    ),
  );
}

/** The one document-level note: custom values are baked in when publishing. */
export function bakedInIssue(pages: readonly SitePage[]): ChecklistIssue[] {
  return usesCustomValues(pages)
    ? [{ code: "mergeBakedIn", severity: "info" }]
    : [];
}

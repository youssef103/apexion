import type { SiteDocument, SiteKind } from "@systemcraft/shared";
import { isPublishableSiteKind } from "@systemcraft/shared";

export type EditorTab =
  | "edit"
  | "builder"
  | "settings"
  | "integrate"
  | "seo"
  | "submissions"
  | "analytics"
  | "versions";

const CAPTURE_KINDS: ReadonlySet<SiteKind> = new Set(["forms", "surveys", "quizzes"]);

/**
 * Tabs for one object. A tab only exists when its panel has something to show:
 * quizzes carry no `styles` or `integrations`, so they get neither tab.
 */
export function editorTabs(
  kind: SiteKind,
  document: SiteDocument,
  features: { analytics: boolean },
): EditorTab[] {
  if (kind === "funnels" || kind === "websites") {
    return ["builder", "seo", "versions"];
  }
  if (CAPTURE_KINDS.has(kind)) {
    return [
      "edit",
      ...("styles" in document ? (["settings"] as const) : []),
      ...("integrations" in document ? (["integrate"] as const) : []),
      "submissions",
      ...(features.analytics ? (["analytics"] as const) : []),
      "versions",
    ];
  }
  return isPublishableSiteKind(kind) ? ["edit", "versions"] : ["edit"];
}

import type { SourceKind } from "@systemcraft/shared";
import type { QueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc/client";

export const MAX_KNOWLEDGE_BASES = 15;

export const SOURCE_GROUPS = [
  "all",
  "crawl",
  "faq",
  "table",
  "rich_text",
  "files",
] as const;
export type SourceGroup = (typeof SOURCE_GROUPS)[number];
export type SourceTypeFilter = Exclude<SourceGroup, "all">;

export const SOURCE_GROUP_LABELS: Record<SourceGroup, string> = {
  all: "All",
  crawl: "Web crawler",
  faq: "FAQ",
  table: "Tables",
  rich_text: "Rich text",
  files: "Files",
};

export function groupForKind(kind: SourceKind): SourceTypeFilter {
  switch (kind) {
    case "crawl":
      return "crawl";
    case "faq":
      return "faq";
    case "table":
      return "table";
    case "rich_text":
      return "rich_text";
    case "file":
    case "text":
    case "link":
      return "files";
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

export function formatUpdated(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function invalidateKnowledge(
  queryClient: QueryClient,
  baseId?: string,
): void {
  void queryClient.invalidateQueries({ queryKey: orpc.knowledge.key() });
  void queryClient.invalidateQueries({
    queryKey: orpc.knowledgeParity.listBases.queryKey(),
  });
  void queryClient.invalidateQueries({
    queryKey: orpc.knowledgeParity.listGaps.queryKey(),
  });
  void queryClient.invalidateQueries({
    queryKey: orpc.knowledgeParity.connectorStatus.queryKey(),
  });
  if (baseId) {
    void queryClient.invalidateQueries({
      queryKey: orpc.knowledgeParity.getBase.queryKey({
        input: { id: baseId },
      }),
    });
  }
}

export function failureMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

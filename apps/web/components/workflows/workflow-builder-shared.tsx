"use client";

import {
  CircleCheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  FileTextIcon,
  MessageSquareIcon,
  PieChartIcon,
  SearchIcon,
  SparklesIcon,
} from "lucide-react";
import {
  WORKFLOW_ACTIONS_CATALOG,
  WORKFLOW_TRIGGERS,
  defaultConfigForKind,
  defaultConditionConfig,
} from "@systemcraft/shared";

export type PanelMode = "trigger" | "action";

export function nodeLabel(kind: string): string {
  const item =
    WORKFLOW_TRIGGERS.find((entry) => entry.kind === kind) ??
    WORKFLOW_ACTIONS_CATALOG.find((entry) => entry.kind === kind);
  return item?.label ?? kind;
}

export const RAIL_ITEMS = [
  {
    label: "Comments",
    hint: "workflow-builder-tab-workflow-comments",
    icon: MessageSquareIcon,
    panel: "comments",
  },
  {
    label: "Error highlight",
    hint: "workflow-builder-tab-error-highlight",
    icon: CircleCheckIcon,
    panel: "error",
  },
  {
    label: "Stats",
    hint: "workflow-builder-tab-stats-view",
    icon: PieChartIcon,
    panel: "stats",
  },
  {
    label: "Sticky notes",
    hint: "workflow-builder-tab-sticky-notes",
    icon: FileTextIcon,
    panel: "sticky",
  },
  {
    label: "Workflow switcher",
    hint: "workflow-builder-tab-workflow-switcher",
    icon: ExternalLinkIcon,
    panel: "switcher",
  },
  {
    label: "Search and replace",
    hint: "workflow-builder-tab-search-and-replace",
    icon: SearchIcon,
    panel: "search",
  },
  {
    label: "Version history",
    hint: "workflow-builder-tab-version-history",
    icon: ClockIcon,
    panel: "history",
  },
  {
    label: "AI chat",
    hint: "workflow-builder-tab-ai-chat",
    icon: SparklesIcon,
    panel: "ai",
  },
] as const;

export function defaultConfig(kind: string): Record<string, unknown> {
  const config = defaultConfigForKind(kind);
  if (kind === "ifElse") {
    return defaultConditionConfig() as unknown as Record<string, unknown>;
  }
  if (kind === "contactTag") config["filter"] = "Tag added";
  return config;
}

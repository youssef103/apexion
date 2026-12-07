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

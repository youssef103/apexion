"use client";

import { useTranslations } from "next-intl";
import { RefreshCwIcon } from "lucide-react";
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@systemcraft/design-system/components";
import {
  type CrmBulkJobAction,
  type CrmOpportunityStatus,
} from "@systemcraft/shared";
import { opportunityStatusLabel } from "@/features/crm/opportunities/lib/opportunity-filters";

export const SEARCH_DEBOUNCE_MS = 300;
export const SELECT_ALL_LIMIT = 500;
export const SELECT_ALL_PAGE_SIZE = 100;

export type BoardStage = {
  id: string;
  name: string;
  position: number;
};

export type BulkDialog =
  "stage" | "status" | "owner" | "addTag" | "removeTag" | "delete" | null;

export const BULK_ACTION_LABELS = (
  t: (key: string) => string,
): Record<CrmBulkJobAction, string> => ({
  update_stage: t("changeStage"),
  update_status: t("changeStatus"),
  update_owner: t("changeOwner"),
  delete: t("deleteOpportunities"),
  add_tag: t("addTag"),
  remove_tag: t("removeTag"),
});

export const STATUS_LABELS = (
  t: (key: string) => string,
): Record<CrmOpportunityStatus, string> => ({
  open: opportunityStatusLabel("open", t),
  won: opportunityStatusLabel("won", t),
  lost: opportunityStatusLabel("lost", t),
  abandon: opportunityStatusLabel("abandon", t),
});

/** Status keeps one color per meaning in both the table and the board. */
export const STATUS_TONES: Record<CrmOpportunityStatus, string> = {
  open: "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200",
  won: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  lost: "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200",
  abandon:
    "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
};

export function bulkActionFor(dialog: BulkDialog): CrmBulkJobAction {
  switch (dialog) {
    case "stage":
      return "update_stage";
    case "status":
      return "update_status";
    case "owner":
      return "update_owner";
    case "addTag":
      return "add_tag";
    case "removeTag":
      return "remove_tag";
    case "delete":
    case null:
      return "delete";
    default: {
      const exhaustive: never = dialog;
      return exhaustive;
    }
  }
}

export const DASH = <span className="text-muted-foreground">—</span>;

export function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const t = useTranslations("crm");
  return (
    <Empty className="py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <RefreshCwIcon />
        </EmptyMedia>
        <EmptyTitle>{t("couldnTLoadOpportunities")}</EmptyTitle>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
      <Button variant="outline" onClick={onRetry}>
        <RefreshCwIcon data-icon="inline-start" aria-hidden />

        {t("retry")}
      </Button>
    </Empty>
  );
}

/**
 * The GHL-style Opportunities tab: saved views, pipeline selection, a list
 * with bulk actions, and a drag-and-drop board, all backed by the same view
 * state.
 */

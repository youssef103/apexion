"use client";

import { useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@systemcraft/design-system/components";
import {
  type CrmOpportunity,
  type CrmOpportunityListResult,
} from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import { client, orpc } from "@/lib/orpc/client";
import { formatDate } from "@/features/crm/shared";
import { formatMoney } from "@/features/crm/opportunities/lib/format-money";
import { RichTextContent } from "@/components/ui/rich-text/rich-text-editor";
import { opportunityStatusLabel } from "@/features/crm/opportunities/lib/opportunity-filters";
import { BoardStage, STATUS_TONES, DASH } from "./opportunity-constants";

export const COLUMN_WIDTHS: Readonly<Record<string, string>> = {
  title: "w-52",
  companyName: "w-40",
  primaryContactName: "w-40",
  stageName: "w-32",
  status: "w-24",
  amount: "w-32",
  probability: "w-28",
  expectedCloseDate: "w-36",
  primaryEmail: "w-48",
  primaryPhone: "w-32",
  businessName: "w-40",
  source: "w-32",
  lostReason: "w-48",
  notes: "w-56",
  tags: "w-40",
  createdAt: "w-28",
  updatedAt: "w-28",
};

export function renderCell(
  opportunity: CrmOpportunity,
  columnId: string,
  tagNames: ReadonlyMap<string, string>,
  currency: string,
  t: (key: string) => string,
) {
  if (columnId === "title") {
    return (
      <span className="block truncate font-medium">{opportunity.title}</span>
    );
  }
  if (columnId === "primaryContactName") {
    const name = opportunity.primaryContactName;
    if (!name) return DASH;
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden
          className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-medium"
        >
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span className="truncate">{name}</span>
      </span>
    );
  }
  if (columnId === "status") {
    return (
      <Badge
        variant="outline"
        className={cn("px-1.5 py-0 text-xs", STATUS_TONES[opportunity.status])}
      >
        {opportunityStatusLabel(opportunity.status, t)}
      </Badge>
    );
  }
  if (columnId === "amount") {
    return opportunity.amount === undefined || opportunity.amount === null ? (
      DASH
    ) : (
      <span className="block truncate tabular-nums">
        {formatMoney(opportunity.amount, currency)}
      </span>
    );
  }
  if (columnId === "probability") {
    return opportunity.probability === undefined ||
      opportunity.probability === null ? (
      DASH
    ) : (
      <span className="tabular-nums">{opportunity.probability}%</span>
    );
  }
  if (columnId === "tags") {
    if (opportunity.tagIds.length === 0) return DASH;
    return (
      <span className="flex flex-wrap gap-1">
        {opportunity.tagIds.map((id) => (
          <Badge key={id} variant="outline" className="px-1.5 py-0 text-xs">
            {tagNames.get(id) ?? id}
          </Badge>
        ))}
      </span>
    );
  }
  if (columnId === "notes") {
    return opportunity.notes ? (
      <div className="line-clamp-2 text-sm">
        <RichTextContent html={opportunity.notes} />
      </div>
    ) : (
      DASH
    );
  }
  const text = plainCellText(opportunity, columnId, tagNames);
  return text === "" ? DASH : <span className="block truncate">{text}</span>;
}

function plainCellText(
  opportunity: CrmOpportunity,
  columnId: string,
  tagNames: ReadonlyMap<string, string>,
): string {
  switch (columnId) {
    case "companyName":
      return opportunity.companyName ?? "";
    case "stageName":
      return opportunity.stageName;
    case "expectedCloseDate":
      return opportunity.expectedCloseDate
        ? formatDate(opportunity.expectedCloseDate)
        : "";
    case "primaryEmail":
      return opportunity.primaryEmail ?? "";
    case "primaryPhone":
      return opportunity.primaryPhone ?? "";
    case "businessName":
      return opportunity.businessName ?? "";
    case "source":
      return opportunity.source ?? "";
    case "lostReason":
      return opportunity.lostReason ?? "";
    case "createdAt":
      return formatDate(opportunity.createdAt);
    case "updatedAt":
      return formatDate(opportunity.updatedAt);
    case "tags":
      return opportunity.tagIds
        .map((id) => tagNames.get(id))
        .filter((name): name is string => name !== undefined)
        .join(", ");
    default:
      return "";
  }
}

export function filenameSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug === "" ? "opportunities" : slug;
}

// ---------------------------------------------------------------------------
// Board

type StageUpdateInput = {
  opportunity: CrmOpportunity;
  stage: BoardStage;
  pipelineId: string | null;
};

type QuerySnapshot = [
  readonly unknown[],
  CrmOpportunityListResult | undefined,
][];

/** Cross-column drag with an optimistic cache write and a revert on failure. */
export function useOpportunityStageUpdate() {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const key = orpc.crm.listOpportunities.key();
  const listQueryKey = orpc.crm.listOpportunities.key({ type: "query" });

  return useMutation({
    mutationFn: async (input: StageUpdateInput) => {
      const opportunity = input.opportunity;
      const [error, updated] = await safe(
        client.crm.updateOpportunity({
          id: opportunity.id,
          title: opportunity.title,
          companyId: opportunity.companyId,
          stageId: input.stage.id,
          status: opportunity.status,
          amount: opportunity.amount ?? null,
          expectedCloseDate: opportunity.expectedCloseDate ?? null,
          primaryContactId: opportunity.primaryContactId ?? null,
          notes: opportunity.notes ?? null,
          conversationId: opportunity.conversationId ?? null,
          pipelineId: input.pipelineId ?? undefined,
          primaryEmail: opportunity.primaryEmail ?? null,
          primaryPhone: opportunity.primaryPhone ?? null,
          businessName: opportunity.businessName ?? null,
          source: opportunity.source ?? null,
          lostReason: opportunity.lostReason ?? null,
          probability: opportunity.probability ?? null,
          tagIds: opportunity.tagIds,
          contactIds: opportunity.contactIds,
          followerIds: opportunity.followerIds,
          customValues: opportunity.customValues,
        }),
      );
      if (!updated)
        throw error ?? new Error(t("couldnTSaveThisOpportunityTryAgain"));
      return updated;
    },
    onMutate: async (input): Promise<QuerySnapshot> => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueriesData<CrmOpportunityListResult>({
        queryKey: listQueryKey,
      });
      queryClient.setQueriesData<CrmOpportunityListResult>(
        { queryKey: listQueryKey },
        (current) =>
          current
            ? {
                ...current,
                opportunities: current.opportunities.map((row) =>
                  row.id === input.opportunity.id
                    ? {
                        ...row,
                        stageId: input.stage.id,
                        stageName: input.stage.name,
                        stagePosition: input.stage.position,
                        pipelineId: input.pipelineId,
                      }
                    : row,
                ),
              }
            : current,
      );
      return previous;
    },
    onError: (_error, _input, previous) => {
      if (previous) {
        for (const [queryKey, data] of previous) {
          queryClient.setQueryData(queryKey, data, { updatedAt: Date.now() });
        }
      }
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

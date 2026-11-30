"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { OpportunitiesSkeleton } from "@/components/crm/opportunities/opportunities-skeleton";
import { orpc } from "@/lib/orpc/client";

function LoadingView() {
  const t = useTranslations("crm");
  const listId = useSearchParams().get("smartlistId");
  const queryClient = useQueryClient();
  const lists = queryClient.getQueryData(
    orpc.crm.listOpportunitySmartLists.queryOptions().queryKey,
  );
  // A cold saved-view link can be either layout; keep just the toolbar until it resolves.
  const view =
    listId && !lists
      ? undefined
      : (lists?.smartLists.find((list) => list.id === listId)?.viewType ??
        "board");
  return <OpportunitiesSkeleton label={t("loading")} view={view} />;
}

export default function Loading() {
  return (
    <Suspense fallback={null}>
      <LoadingView />
    </Suspense>
  );
}

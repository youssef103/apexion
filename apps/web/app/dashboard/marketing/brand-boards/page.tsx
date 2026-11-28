import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BrandBoardsScreen } from "@/components/marketing/brand-boards-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing");
  return { title: t("meta.brand") };
}

export default async function BrandBoardsPage() {
  await requireFeature("brandBoards");
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(
    orpcServer.marketing.brandBoards.list.queryOptions({
      input: { page: 1, pageSize: 20 },
    }),
  );
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <BrandBoardsScreen />
    </HydrationBoundary>
  );
}

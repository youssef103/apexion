import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { MediaStorageScreen } from "@/components/media/media-storage-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("media");
  return { title: `${t("screen.title")} · systemcraft` };
}

export default async function MediaStoragePage() {
  await requireFeature("mediaStorage");
  const queryClient = getQueryClient();
  const input = {
    folderId: null,
    search: "",
    type: "all" as const,
    sort: "updatedDesc" as const,
    page: 1,
    pageSize: 10 as const,
  };
  await Promise.all([
    queryClient.prefetchQuery(orpcServer.media.list.queryOptions({ input })),
    queryClient.prefetchQuery(
      orpcServer.media.listFolders.queryOptions({ input: { folderId: null } }),
    ),
    queryClient.prefetchQuery(orpcServer.media.storageUsage.queryOptions()),
    queryClient.prefetchQuery(orpcServer.media.driveStatus.queryOptions()),
  ]);
  const key = orpcServer.media.key();

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          matchQuery({ queryKey: key }, query),
      })}
    >
      <MediaStorageScreen />
    </HydrationBoundary>
  );
}

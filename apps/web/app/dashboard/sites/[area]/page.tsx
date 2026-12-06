import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { SITE_AREAS } from "@systemcraft/shared";
import { SitesAreaWithTemplates } from "@/components/sites/templates/sites-area-with-templates";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sites");
  return { title: t("metadata.area") };
}

export default async function SitesAreaPage({
  params,
}: {
  params: Promise<{ area: string }>;
}) {
  const { area: slug } = await params;
  const area = SITE_AREAS.find((candidate) => candidate.slug === slug);
  if (!area) notFound();
  await requireFeature(area.flag);

  const queryClient = getQueryClient();
  if (area.kind === "chatWidget") {
    await queryClient.prefetchQuery(orpcServer.widgets.list.queryOptions());
  } else if (area.kind !== "analytics") {
    await Promise.all([
      queryClient.prefetchQuery(
        orpcServer.sites.list.queryOptions({
          input: {
            kind: area.kind,
            folderId: null,
            view: "list",
            search: "",
            sort: "dateUpdated",
            direction: "desc",
            page: 1,
            pageSize: area.kind === "qrCodes" ? 50 : 15,
          },
        }),
      ),
      queryClient.prefetchQuery(orpcServer.sites.listFolders.queryOptions()),
    ]);
  }
  const queryKey =
    area.kind === "chatWidget"
      ? orpcServer.widgets.key()
      : orpcServer.sites.key();

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) && matchQuery({ queryKey }, query),
      })}
    >
      <SitesAreaWithTemplates key={area.kind} area={area.kind} />
    </HydrationBoundary>
  );
}

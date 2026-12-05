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
import { SitesObjectScreen } from "@/components/sites/sites-object-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sites");
  return { title: t("metadata.editor") };
}

export default async function SitesObjectPage({
  params,
}: {
  params: Promise<{ area: string; id: string }>;
}) {
  const { area: slug, id } = await params;
  const area = SITE_AREAS.find((candidate) => candidate.slug === slug);
  if (!area) notFound();
  await requireFeature(area.flag);

  const queryClient = getQueryClient();
  const object = await queryClient.fetchQuery(
    orpcServer.sites.get.queryOptions({ input: { id } }),
  );
  if (object.kind !== area.kind) notFound();
  if (area.kind === "clientPortal") {
    await Promise.all([
      queryClient.prefetchQuery(
        orpcServer.portal.invites.queryOptions({ input: { id } }),
      ),
      queryClient.prefetchQuery(
        orpcServer.portal.files.queryOptions({ input: { id } }),
      ),
    ]);
  }
  const sitesKey = orpcServer.sites.key();

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          matchQuery({ queryKey: sitesKey }, query),
      })}
    >
      <SitesObjectScreen area={area.kind} id={id} />
    </HydrationBoundary>
  );
}

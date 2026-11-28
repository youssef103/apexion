import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { CrmSmartList } from "@systemcraft/shared";
import { notFound } from "next/navigation";
import { CrmScreen } from "@/components/crm/crm-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer, serverClient } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("smartListSystemcraft") };
}

export default async function CrmSmartListPage({
  params,
}: PageProps<"/dashboard/crm/smart_list/[id]">) {
  await requireFeature("contacts");
  const { id } = await params;
  const queryClient = getQueryClient();
  const { smartLists } = await serverClient.crm.listSmartLists();
  const list = smartLists.find((entry: CrmSmartList) => entry.id === id);
  if (!list) notFound();
  queryClient.setQueryData(orpcServer.crm.listSmartLists.key(), { smartLists });

  await Promise.all([
    queryClient.prefetchQuery(orpcServer.crm.getSettings.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.crm.listCompanies.queryOptions({
        input: { filters: { groups: [] } },
      }),
    ),
    queryClient.prefetchQuery(
      orpcServer.crm.listContacts.queryOptions({
        input: { filters: list.filters, sort: list.sort ?? undefined },
      }),
    ),
    queryClient.prefetchQuery(orpcServer.crm.listCustomFields.queryOptions()),
    queryClient.prefetchQuery(orpcServer.crm.listTags.queryOptions()),
  ]);
  const keys = [
    orpcServer.crm.getSettings.key(),
    orpcServer.crm.listCompanies.key(),
    orpcServer.crm.listContacts.key(),
    orpcServer.crm.listSmartLists.key(),
    orpcServer.crm.listCustomFields.key(),
    orpcServer.crm.listTags.key(),
  ];

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <CrmScreen section="contacts" initialListId={id} />
    </HydrationBoundary>
  );
}

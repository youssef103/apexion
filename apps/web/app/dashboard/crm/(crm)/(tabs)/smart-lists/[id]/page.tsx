import { getTranslations } from "next-intl/server";
import type { CrmSmartList } from "@systemcraft/shared";
import { notFound } from "next/navigation";
import { ContactsTab } from "@/features/crm/contacts";
import { CrmScreen } from "@/features/crm/shared";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer, serverClient } from "@/lib/orpc/server";
import {
  PrefetchBoundary,
  type PrefetchQuery,
} from "@/platform/query/prefetch";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("smartListSystemcraft") };
}

export default async function CrmSmartListPage({
  params,
}: PageProps<"/dashboard/crm/smart-lists/[id]">) {
  await requireFeature("contacts");
  const { id } = await params;
  const { smartLists } = await serverClient.crm.listSmartLists();
  const list = smartLists.find((entry: CrmSmartList) => entry.id === id);
  if (!list) notFound();
  const queries: PrefetchQuery[] = [
    {
      queryKey: orpcServer.crm.listSmartLists.key(),
      prefetch: async (queryClient) => {
        queryClient.setQueryData(orpcServer.crm.listSmartLists.key(), {
          smartLists,
        });
      },
    },
    {
      queryKey: orpcServer.crm.getSettings.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(orpcServer.crm.getSettings.queryOptions()),
    },
    {
      queryKey: orpcServer.crm.listCompanies.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listCompanies.queryOptions({
            input: { filters: { groups: [] } },
          }),
        ),
    },
    {
      queryKey: orpcServer.crm.listContacts.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listContacts.queryOptions({
            input: { filters: list.filters, sort: list.sort ?? undefined },
          }),
        ),
    },
    {
      queryKey: orpcServer.crm.listCustomFields.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listCustomFields.queryOptions(),
        ),
    },
    {
      queryKey: orpcServer.crm.listTags.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(orpcServer.crm.listTags.queryOptions()),
    },
  ];

  return (
    <PrefetchBoundary queries={queries}>
      <CrmScreen>
        <ContactsTab initialListId={id} />
      </CrmScreen>
    </PrefetchBoundary>
  );
}

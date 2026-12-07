import { getTranslations } from "next-intl/server";
import { ContactsTab } from "@/features/crm/contacts";
import { CrmScreen } from "@/features/crm/shared";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import {
  PrefetchBoundary,
  type PrefetchQuery,
} from "@/platform/query/prefetch";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("contactsSystemcraft") };
}

export default async function CrmContactsPage() {
  await requireFeature("contacts");
  const queries: PrefetchQuery[] = [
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
            input: { filters: { groups: [] } },
          }),
        ),
    },
    {
      queryKey: orpcServer.crm.listSmartLists.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(orpcServer.crm.listSmartLists.queryOptions()),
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
        <ContactsTab />
      </CrmScreen>
    </PrefetchBoundary>
  );
}

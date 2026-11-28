import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import { CrmScreen } from "@/components/crm/crm-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("contactsSystemcraft") };
}

export default async function CrmContactsPage() {
  await requireFeature("contacts");
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(orpcServer.crm.getSettings.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.crm.listCompanies.queryOptions({
        input: { filters: { groups: [] } },
      }),
    ),
    queryClient.prefetchQuery(
      orpcServer.crm.listContacts.queryOptions({
        input: { filters: { groups: [] } },
      }),
    ),
    queryClient.prefetchQuery(orpcServer.crm.listSmartLists.queryOptions()),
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
    // The layout already dehydrates the shared queries.
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: key }, query)),
      })}
    >
      <CrmScreen section="contacts" />
    </HydrationBoundary>
  );
}

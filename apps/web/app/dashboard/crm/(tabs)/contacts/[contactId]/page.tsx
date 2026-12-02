import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import { Suspense } from "react";
import { Skeleton } from "@systemcraft/design-system/components";
import {
  contactDetailQueryKey,
  fetchAllContactsForDetail,
  fetchContactById,
} from "@/components/crm/contact-detail/contact-data";
import { ContactDetail } from "@/components/crm/contact-detail/contact-detail";
import { InboxClockProvider } from "@/components/inbox/inbox-clock";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer, serverClient } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("contactSystemcraft") };
}

/** Mirrors the inbox layout: one server timestamp for hydration-safe relative times. */
function requestTime(): number {
  return Date.now();
}

export default async function ContactPage({
  params,
}: PageProps<"/dashboard/crm/contacts/[contactId]">) {
  const { contactId } = await params;
  await requireFeature("contacts");

  const queryClient = getQueryClient();
  const contactListForDetailQueryKey = ["crm-contact-list-for-detail"] as const;
  await Promise.all([
    queryClient.prefetchQuery({
      queryKey: contactListForDetailQueryKey,
      queryFn: () =>
        fetchAllContactsForDetail((input) =>
          serverClient.crm.listContacts(input),
        ),
    }),
    // The contact is found by scanning the list; see contact-data.ts.
    queryClient.prefetchQuery({
      queryKey: contactDetailQueryKey(contactId),
      queryFn: async () => {
        try {
          return await fetchContactById(
            (input) => serverClient.crm.listContacts(input),
            contactId,
          );
        } catch {
          return null;
        }
      },
    }),
    queryClient.prefetchQuery(
      orpcServer.crm.listCompanies.queryOptions({
        input: { filters: { groups: [] } },
      }),
    ),
    queryClient.prefetchQuery(orpcServer.crm.listCustomFields.queryOptions()),
    queryClient.prefetchQuery(orpcServer.crm.listTags.queryOptions()),
    queryClient.prefetchQuery(
      orpcServer.crm.listContactNotes.queryOptions({ input: { contactId } }),
    ),
    queryClient.prefetchQuery(
      orpcServer.crm.listContactConversations.queryOptions({
        input: { contactId },
      }),
    ),
    queryClient.prefetchQuery(
      orpcServer.crm.listTasks.queryOptions({ input: { view: "all" } }),
    ),
    // The Actions tab renders OpportunitiesSection with useSuspenseQuery;
    // prefetch it so switching tabs never suspends the whole detail page.
    queryClient.prefetchQuery(orpcServer.crm.listOpportunities.queryOptions()),
  ]);
  const keys = [
    contactListForDetailQueryKey,
    contactDetailQueryKey(contactId),
    orpcServer.crm.listCompanies.key(),
    orpcServer.crm.listCustomFields.key(),
    orpcServer.crm.listTags.key(),
    orpcServer.crm.listContactNotes.key(),
    orpcServer.crm.listContactConversations.key(),
    orpcServer.crm.listTasks.key(),
    orpcServer.crm.listOpportunities.key(),
  ];

  return (
    // The dashboard layout already dehydrates the shared queries.
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: [...key] }, query)),
      })}
    >
      <div className="mx-auto flex h-full min-h-0 w-full max-w-7xl flex-col overflow-hidden px-4 py-6 lg:px-6 lg:py-8">
        <Suspense fallback={<ContactDetailSkeleton />}>
          <InboxClockProvider initialNow={requestTime()}>
            <ContactDetail contactId={contactId} />
          </InboxClockProvider>
        </Suspense>
      </div>
    </HydrationBoundary>
  );
}

function ContactDetailSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-4 w-36" />
        </div>
        <Skeleton className="h-8 w-40" />
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)_minmax(0,6fr)]">
        <Skeleton className="h-96 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    </div>
  );
}

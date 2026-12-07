import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Skeleton } from "@systemcraft/design-system/components";
import {
  contactDetailQueryKey,
  fetchAllContactsForDetail,
  fetchContactById,
} from "@/features/crm/contacts";
import { ContactDetail } from "@/features/crm/contacts";
import { InboxClockProvider } from "@/features/inbox";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer, serverClient } from "@/lib/orpc/server";
import {
  PrefetchBoundary,
  type PrefetchQuery,
} from "@/platform/query/prefetch";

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

  const contactListForDetailQueryKey = ["crm-contact-list-for-detail"] as const;
  const queries: PrefetchQuery[] = [
    {
      queryKey: contactListForDetailQueryKey,
      prefetch: (queryClient) =>
        queryClient.prefetchQuery({
          queryKey: contactListForDetailQueryKey,
          queryFn: () =>
            fetchAllContactsForDetail((input) =>
              serverClient.crm.listContacts(input),
            ),
        }),
    },
    {
      queryKey: contactDetailQueryKey(contactId),
      prefetch: (queryClient) =>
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
    {
      queryKey: orpcServer.crm.listContactNotes.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listContactNotes.queryOptions({
            input: { contactId },
          }),
        ),
    },
    {
      queryKey: orpcServer.crm.listContactConversations.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listContactConversations.queryOptions({
            input: { contactId },
          }),
        ),
    },
    {
      queryKey: orpcServer.crm.listTasks.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listTasks.queryOptions({ input: { view: "all" } }),
        ),
    },
    {
      queryKey: orpcServer.crm.listOpportunities.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listOpportunities.queryOptions(),
        ),
    },
  ];

  return (
    <PrefetchBoundary queries={queries}>
      <div className="mx-auto flex h-full min-h-0 w-full max-w-7xl flex-col overflow-hidden px-4 py-6 lg:px-6 lg:py-8">
        <Suspense fallback={<ContactDetailSkeleton />}>
          <InboxClockProvider initialNow={requestTime()}>
            <ContactDetail contactId={contactId} />
          </InboxClockProvider>
        </Suspense>
      </div>
    </PrefetchBoundary>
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

import { getTranslations } from "next-intl/server";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import { Suspense } from "react";
import { Skeleton } from "@systemcraft/design-system/components";
import { TasksTab } from "@/components/crm/tasks/tasks-tab";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("tasksSystemcraft") };
}

export default async function TasksPage() {
  await requireFeature("contacts");

  const queryClient = getQueryClient();
  // The other views (and the client-side done filter) fetch on demand; the
  // all view covers the tab's default state.
  await queryClient.prefetchQuery(
    orpcServer.crm.listTasks.queryOptions({ input: { view: "all" } }),
  );
  const keys = [orpcServer.crm.listTasks.key()];

  return (
    // The dashboard layout already dehydrates the shared queries.
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          keys.some((key) => matchQuery({ queryKey: [...key] }, query)),
      })}
    >
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 lg:px-6 lg:py-8">
        <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
          <TasksTab />
        </Suspense>
      </div>
    </HydrationBoundary>
  );
}

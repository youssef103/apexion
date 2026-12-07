import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Skeleton } from "@systemcraft/design-system/components";
import { TasksTab } from "@/features/crm/tasks";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import {
  PrefetchBoundary,
  type PrefetchQuery,
} from "@/platform/query/prefetch";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("tasksSystemcraft") };
}

export default async function TasksPage() {
  await requireFeature("contacts");

  // The other views (and the client-side done filter) fetch on demand; the
  // all view covers the tab's default state. Boards cover the board layout,
  // which is the default, so they hydrate too and the lanes render at once.
  const queries: PrefetchQuery[] = [
    {
      queryKey: orpcServer.crm.listTasks.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(
          orpcServer.crm.listTasks.queryOptions({ input: { view: "all" } }),
        ),
    },
    {
      queryKey: orpcServer.crm.listTaskBoards.key(),
      prefetch: (queryClient) =>
        queryClient.prefetchQuery(orpcServer.crm.listTaskBoards.queryOptions()),
    },
  ];

  return (
    <PrefetchBoundary queries={queries}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-7xl flex-col px-4 py-6 lg:px-6 lg:py-8">
          <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
            <TasksTab />
          </Suspense>
        </div>
      </div>
    </PrefetchBoundary>
  );
}

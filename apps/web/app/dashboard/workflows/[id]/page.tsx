import {
  defaultShouldDehydrateQuery,
  dehydrate,
  HydrationBoundary,
  matchQuery,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { WorkflowBuilder } from "@/components/workflows/workflow-builder";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import { notFound } from "next/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("workflows");
  return { title: t("metadata.builder") };
}

export default async function WorkflowBuilderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireFeature("workflows");
  const queryClient = getQueryClient();
  try {
    await queryClient.fetchQuery(
      orpcServer.workflows.get.queryOptions({ input: { id } }),
    );
  } catch {
    notFound();
  }
  await queryClient.prefetchQuery(
    orpcServer.workflows.globalSettingsGet.queryOptions(),
  );
  await queryClient.prefetchQuery(
    orpcServer.workflows.enrollments.queryOptions({
      input: { workflowId: id, page: 1, pageSize: 30 },
    }),
  );
  await queryClient.prefetchQuery(
    orpcServer.workflows.logs.queryOptions({
      input: { workflowId: id, page: 1, pageSize: 50 },
    }),
  );
  const key = orpcServer.workflows.key();

  return (
    <HydrationBoundary
      state={dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) &&
          matchQuery({ queryKey: key }, query),
      })}
    >
      <WorkflowBuilder id={id} />
    </HydrationBoundary>
  );
}

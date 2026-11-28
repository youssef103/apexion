import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { EmailsScreen } from "@/components/marketing/emails-screen";
import { requireFeature } from "@/lib/features/require-feature";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing");
  return { title: t("meta.emails") };
}

export default async function EmailsPage() {
  await requireFeature("marketingEmails");
  const queryClient = getQueryClient();
  await Promise.all([
    queryClient.prefetchQuery(
      orpcServer.marketing.emails.statistics.queryOptions({
        input: { range: "7d" },
      }),
    ),
    queryClient.prefetchQuery(
      orpcServer.marketing.emails.campaigns.list.queryOptions({
        input: { page: 1, pageSize: 20 },
      }),
    ),
    queryClient.prefetchQuery(
      orpcServer.marketing.emails.templates.list.queryOptions({
        input: { page: 1, pageSize: 20 },
      }),
    ),
  ]);
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <EmailsScreen />
    </HydrationBoundary>
  );
}

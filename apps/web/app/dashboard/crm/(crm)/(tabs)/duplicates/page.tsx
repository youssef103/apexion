import { getTranslations } from "next-intl/server";
import { DuplicatesScreen } from "@/features/crm/merge";
import { requireFeature } from "@/lib/features/require-feature";
import { PrefetchBoundary } from "@/platform/query/prefetch";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("duplicatesSystemcraft") };
}

export default async function DuplicatesPage() {
  await requireFeature("contacts");

  return (
    <PrefetchBoundary queries={[]}>
      <DuplicatesScreen />
    </PrefetchBoundary>
  );
}

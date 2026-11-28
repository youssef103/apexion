import { getTranslations } from "next-intl/server";
import { DuplicatesScreen } from "@/components/crm/merge/duplicates-screen";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("duplicatesSystemcraft") };
}

export default async function DuplicatesPage() {
  await requireFeature("contacts");

  return <DuplicatesScreen />;
}

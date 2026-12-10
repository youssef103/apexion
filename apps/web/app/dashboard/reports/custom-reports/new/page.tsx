import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { NewReportScreen } from "@/components/reports/new-report-screen";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.new") };
}

export default async function NewReportPage() {
  await requireFeature("reportCustom");
  return <NewReportScreen />;
}

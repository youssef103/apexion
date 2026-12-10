import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AttributionReport } from "@/components/reports/prebuilt/attribution";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.attribution") };
}

export default async function AttributionReportPage() {
  await requireFeature("reportAttribution");
  return <AttributionReport />;
}

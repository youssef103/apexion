import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AttributionReport } from "@/components/reports/prebuilt/attribution";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.attribution") };
}

export default function AttributionReportPage() {
  return <AttributionReport />;
}

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdsReport } from "@/components/reports/prebuilt/ads";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.meta") };
}

export default function MetaAdsReportPage() {
  return <AdsReport provider="meta" />;
}

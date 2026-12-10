import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdsReport } from "@/components/reports/prebuilt/ads";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.google") };
}

export default async function GoogleAdsReportPage() {
  await requireFeature("reportGoogleAds");
  return <AdsReport provider="google" />;
}

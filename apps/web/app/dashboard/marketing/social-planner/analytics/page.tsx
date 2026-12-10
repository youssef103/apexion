import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SocialAnalyticsScreen } from "@/components/marketing/social/social-analytics-screen";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing");
  return { title: t("meta.socialAnalytics") };
}

export default async function Page() {
  await requireFeature("socialAnalytics");
  return <SocialAnalyticsScreen />;
}

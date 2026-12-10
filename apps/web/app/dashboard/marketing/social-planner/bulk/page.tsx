import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SocialBulkScreen } from "@/components/marketing/social/social-bulk-screen";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing");
  return { title: t("meta.socialBulk") };
}

export default async function Page() {
  await requireFeature("socialPlanner");
  return <SocialBulkScreen />;
}

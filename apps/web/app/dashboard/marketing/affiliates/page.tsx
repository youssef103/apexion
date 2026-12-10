import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AffiliatesScreen } from "@/components/marketing/affiliates-screen";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("growth");
  return { title: t("meta.affiliates") };
}

export default async function AffiliatesPage() {
  await requireFeature("affiliates");
  return <AffiliatesScreen />;
}

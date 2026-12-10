import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LocalMarketingAuditReport } from "@/components/reports/prebuilt/audit";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.audit") };
}

export default async function LocalMarketingAuditPage() {
  await requireFeature("reports");
  return <LocalMarketingAuditReport />;
}

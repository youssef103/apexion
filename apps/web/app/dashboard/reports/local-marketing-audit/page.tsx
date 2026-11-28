import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LocalMarketingAuditReport } from "@/components/reports/prebuilt/audit";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.audit") };
}

export default function LocalMarketingAuditPage() {
  return <LocalMarketingAuditReport />;
}

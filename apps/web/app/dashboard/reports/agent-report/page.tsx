import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AgentReport } from "@/components/reports/prebuilt/agent";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.agent") };
}

export default async function AgentReportPage() {
  await requireFeature("reportAgent");
  return <AgentReport />;
}

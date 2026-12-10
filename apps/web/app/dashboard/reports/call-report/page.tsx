import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CallReport } from "@/components/reports/prebuilt/call";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.call") };
}

export default async function CallReportPage() {
  await requireFeature("reportCall");
  return <CallReport />;
}

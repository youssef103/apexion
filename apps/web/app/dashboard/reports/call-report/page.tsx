import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CallReport } from "@/components/reports/prebuilt/call";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.call") };
}

export default function CallReportPage() {
  return <CallReport />;
}

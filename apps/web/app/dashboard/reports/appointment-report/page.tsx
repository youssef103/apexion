import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppointmentReport } from "@/components/reports/prebuilt/appointment";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.appointment") };
}

export default function AppointmentReportPage() {
  return <AppointmentReport />;
}

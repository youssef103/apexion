import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppointmentReport } from "@/components/reports/prebuilt/appointment";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("meta.appointment") };
}

export default async function AppointmentReportPage() {
  await requireFeature("reportAppointment");
  return <AppointmentReport />;
}

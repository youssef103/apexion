import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("opportunitiesSystemcraft") };
}

export default function LegacyCrmPipelinePage() {
  redirect(routes.crmOpportunities);
}

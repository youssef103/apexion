import { getTranslations } from "next-intl/server";
import { OpportunitiesShell } from "@/components/crm/opportunities/opportunities-shell";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("opportunitiesSystemcraft") };
}

export default async function OpportunitiesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireFeature("pipeline");
  return <OpportunitiesShell>{children}</OpportunitiesShell>;
}

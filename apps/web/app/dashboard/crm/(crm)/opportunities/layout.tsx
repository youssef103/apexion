import { getTranslations } from "next-intl/server";
import { OpportunitiesShell } from "@/features/crm/opportunities";

export async function generateMetadata() {
  const t = await getTranslations("crm");
  return { title: t("opportunitiesSystemcraft") };
}

export default function OpportunitiesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <OpportunitiesShell>{children}</OpportunitiesShell>;
}

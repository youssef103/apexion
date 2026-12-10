import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { SocialNav } from "@/components/marketing/social/social-nav";
import { requireFeature } from "@/lib/features/require-feature";

export default async function SocialPlannerLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireFeature("socialPlanner");
  const t = await getTranslations("marketing.socialPlanner");
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("heading")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      <SocialNav />
      {children}
    </div>
  );
}

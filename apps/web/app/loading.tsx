import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { AppShellSkeleton } from "@/components/loading/app-shell-skeleton";
import { RouteLoading } from "@/components/loading/route-loading";

export default async function Loading() {
  const shell = (await headers()).get("x-systemcraft-shell") === "1";
  if (!shell) return <RouteLoading />;
  const t = await getTranslations("common");
  return <AppShellSkeleton label={t("loading")} />;
}

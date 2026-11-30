import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { localizedHref } from "@/i18n/links";
import { orpcServer } from "@/lib/orpc/server";
import { getQueryClient } from "@/lib/query/client";
import { marketingLandingRoute } from "@/lib/routes";

export default async function MarketingPage() {
  const [locale, features] = await Promise.all([
    getLocale(),
    getQueryClient().fetchQuery(orpcServer.features.get.queryOptions()),
  ]);
  redirect(localizedHref(marketingLandingRoute(features), locale));
}

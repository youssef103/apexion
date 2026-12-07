import { getLocale } from "next-intl/server";
import { permanentRedirect } from "next/navigation";
import { crmSmartListRoute } from "@/lib/routes";

/**
 * Legacy `/smart_list/:id` bookmarks. Redirect straight to the canonical,
 * locale-prefixed URL and keep the query string, so an explicit `/ar/...`
 * bookmark never falls back to the cookie or Accept-Language locale.
 */
export default async function LegacyCrmSmartListPage({
  params,
  searchParams,
}: PageProps<"/dashboard/crm/smart_list/[id]">) {
  const [{ id }, query, locale] = await Promise.all([
    params,
    searchParams,
    getLocale(),
  ]);
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const entry of value) search.append(key, entry);
    } else if (value !== undefined) {
      search.append(key, value);
    }
  }
  const suffix = search.size > 0 ? `?${search.toString()}` : "";
  permanentRedirect(`/${locale}${crmSmartListRoute(id)}${suffix}`);
}

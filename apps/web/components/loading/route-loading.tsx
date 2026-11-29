import { getTranslations } from "next-intl/server";
import { RouteSkeleton } from "./route-skeleton";

/** Server-rendered loading state for a route segment, with its label translated. */
export async function RouteLoading({ rows }: { rows?: number }) {
  const t = await getTranslations("common");
  return <RouteSkeleton label={t("loading")} rows={rows} />;
}

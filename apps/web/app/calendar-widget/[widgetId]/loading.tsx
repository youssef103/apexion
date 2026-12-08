import { Skeleton } from "@systemcraft/design-system/ui/skeleton";
import { getTranslations } from "next-intl/server";

export default async function Loading() {
  const t = await getTranslations("calendarEmbed");
  return (
    <div
      data-calendar-embed-document="loading"
      role="status"
      aria-label={t("states.loading")}
      className="flex w-full flex-col gap-3 p-4"
    >
      <Skeleton className="h-6 w-40 rounded-md" />
      <Skeleton className="h-12 w-full rounded-xl" />
      <Skeleton className="h-12 w-full rounded-xl" />
      <Skeleton className="h-12 w-full rounded-xl" />
    </div>
  );
}

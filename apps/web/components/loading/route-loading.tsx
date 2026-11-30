import { getTranslations } from "next-intl/server";
import { Skeleton } from "@systemcraft/design-system/ui/skeleton";
import { RouteSkeleton } from "./route-skeleton";
import {
  LoadingRegion,
  SkeletonCards,
  SkeletonHeading,
  SkeletonRows,
  SkeletonSettings,
  SkeletonSplit,
  SkeletonTable,
} from "./loading-layouts";

/** Server-rendered loading state for a route segment, with its label translated. */
export async function RouteLoading({
  rows,
  layout = "table",
}: {
  rows?: number;
  layout?:
    | "table"
    | "card-table"
    | "dashboard"
    | "media"
    | "portal"
    | "settings"
    | "inbox"
    | "form"
    | "widget"
    | "calendar"
    | "knowledge"
    | "social"
    | "stacked-tables";
}) {
  const t = await getTranslations("common");
  const label = t("loading");
  if (layout === "table") return <RouteSkeleton label={label} rows={rows} />;
  if (layout === "form")
    return (
      <LoadingRegion
        label={label}
        className="mx-auto flex min-h-96 w-full max-w-md flex-col justify-center gap-5 px-4 py-6"
      >
        <SkeletonHeading />
        <SkeletonSettings rows={2} />
      </LoadingRegion>
    );
  if (layout === "widget")
    return (
      <LoadingRegion
        label={label}
        className="flex h-dvh flex-col justify-between gap-4 p-4"
      >
        <SkeletonHeading />
        <SkeletonRows rows={3} />
        <Skeleton className="h-12 w-full rounded-xl" />
      </LoadingRegion>
    );
  if (layout === "inbox")
    return (
      <LoadingRegion
        label={label}
        className="flex h-[calc(100svh-var(--header-height)-1rem)] flex-col gap-3 p-3"
      >
        <Skeleton className="mx-auto h-9 w-48" />
        <SkeletonSplit className="flex-1 md:grid-cols-[minmax(280px,30fr)_minmax(0,46fr)] xl:grid-cols-[minmax(280px,30fr)_minmax(0,46fr)_minmax(0,24fr)]">
          <SkeletonTable columns={1} rows={8} />
          <div className="hidden min-h-0 flex-col justify-between rounded-xl border bg-card p-4 md:flex">
            <SkeletonHeading />
            <SkeletonRows rows={3} />
            <Skeleton className="h-16 w-full" />
          </div>
          <div className="hidden xl:block">
            <SkeletonSettings />
          </div>
        </SkeletonSplit>
      </LoadingRegion>
    );
  return (
    <LoadingRegion
      label={label}
      className={
        layout === "dashboard"
          ? "mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 py-6 lg:px-6 lg:py-8"
          : layout === "knowledge"
            ? "flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8"
            : "flex w-full flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8"
      }
    >
      <SkeletonHeading action={layout !== "settings" && layout !== "portal"} />
      {layout === "dashboard" && (
        <>
          <SkeletonCards count={4} className="sm:grid-cols-2 xl:grid-cols-4" />
          <SkeletonSplit className="xl:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
            <Skeleton className="h-72 w-full" />
            <Skeleton className="h-72 w-full" />
          </SkeletonSplit>
          <SkeletonCards className="md:grid-cols-2 xl:grid-cols-3" />
        </>
      )}
      {layout === "media" && (
        <SkeletonCards
          count={8}
          className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
          media
        />
      )}
      {layout === "knowledge" && (
        <SkeletonCards count={4} className="md:grid-cols-2" />
      )}
      {layout === "social" && (
        <>
          <SkeletonCards count={5} className="sm:grid-cols-3 lg:grid-cols-5" />
          <SkeletonTable rows={5} />
        </>
      )}
      {layout === "stacked-tables" && (
        <>
          <SkeletonTable rows={4} />
          <SkeletonTable rows={3} />
        </>
      )}
      {(layout === "card-table" || layout === "portal") && (
        <>
          <SkeletonCards className="sm:grid-cols-3" />
          <SkeletonTable rows={rows} />
        </>
      )}
      {layout === "settings" && (
        <>
          <SkeletonSettings />
          <SkeletonSettings rows={2} />
        </>
      )}
      {layout === "calendar" && (
        <>
          <SkeletonCards count={4} className="grid-cols-2 xl:grid-cols-4" />
          <SkeletonSplit className="xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)]">
            <SkeletonTable columns={7} rows={5} />
            <SkeletonTable rows={5} />
          </SkeletonSplit>
        </>
      )}
    </LoadingRegion>
  );
}

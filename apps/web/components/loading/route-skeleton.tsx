import { Skeleton } from "@systemcraft/design-system/ui/skeleton";
import {
  LoadingRegion,
  SkeletonHeading,
  SkeletonTable,
} from "./loading-layouts";

/**
 * The shape most dashboard and portal screens share: a title, a toolbar and a
 * list. Used by route-level loading states so navigation never shows a blank
 * page. Announced once to assistive tech; the rows are decorative.
 */
export function RouteSkeleton({
  label,
  rows = 6,
}: {
  label: string;
  rows?: number;
}) {
  return (
    <LoadingRegion label={label} className="flex w-full flex-col gap-6 p-6">
      <SkeletonHeading action />
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="h-9 w-24" />
        <Skeleton className="h-9 w-24" />
      </div>
      <SkeletonTable rows={rows} />
    </LoadingRegion>
  );
}

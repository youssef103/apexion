import { Skeleton } from "@systemcraft/design-system/ui/skeleton";
import type { CrmOpportunitySmartListView } from "@systemcraft/shared";
import {
  LoadingRegion,
  SkeletonCards,
  SkeletonTable,
} from "@/components/loading/loading-layouts";

export function OpportunityBoardSkeleton({
  columns = 4,
}: {
  columns?: number;
}) {
  return (
    <div className="flex min-h-136 gap-3 overflow-hidden">
      {Array.from({ length: columns }, (_, index) => (
        <div
          key={index}
          className="flex w-72 shrink-0 flex-col gap-3 rounded-xl border bg-muted/30 p-3"
        >
          <Skeleton className="h-5 w-36" />
          <SkeletonCards count={3} className="grid-cols-1" />
        </div>
      ))}
    </div>
  );
}

export function OpportunitiesSkeleton({
  label,
  view,
}: {
  label: string;
  view: CrmOpportunitySmartListView | undefined;
}) {
  return (
    <LoadingRegion label={label} className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-9 w-52" />
        <Skeleton className="h-9 w-24" />
        <Skeleton className="h-9 w-24" />
      </div>
      {view === "board" ? (
        <OpportunityBoardSkeleton />
      ) : view === "list" ? (
        <SkeletonTable />
      ) : null}
    </LoadingRegion>
  );
}

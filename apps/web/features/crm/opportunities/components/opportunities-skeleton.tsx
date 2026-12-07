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
          className="flex w-72 shrink-0 flex-col overflow-hidden rounded-2xl bg-muted/30 ring-1 ring-foreground/10"
        >
          <div className="flex flex-col gap-1.5 border-b border-foreground/5 bg-muted px-3 py-2.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-36" />
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
            <SkeletonCards count={3} className="grid-cols-1 gap-2" />
          </div>
          <div className="shrink-0 border-t px-3 py-2">
            <Skeleton className="h-8 w-full rounded-md" />
          </div>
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

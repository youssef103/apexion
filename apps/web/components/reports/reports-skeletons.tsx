import { Skeleton } from "@systemcraft/design-system/ui/skeleton";

/** Loading placeholder for the reports list. */
export function ReportsListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="h-9 w-28" />
      </div>
      <Skeleton className="h-9 w-full max-w-sm" />
      <div className="flex flex-col gap-2 rounded-xl border bg-card p-4">
        <Skeleton className="h-5 w-full" />
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}

/** Loading placeholder for the full-screen report builder. */
export function ReportBuilderSkeleton() {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-background"
      aria-busy="true"
    >
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <Skeleton className="h-8 w-20" />
        <Skeleton className="h-8 w-40" />
        <div className="ms-auto flex gap-2">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-8 w-20" />
        </div>
      </div>
      <div className="flex gap-2 border-b px-4 py-2">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-8 w-36" />
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[220px_minmax(0,1fr)]">
        <div className="flex flex-col gap-2 border-e bg-muted/20 p-3">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-9 w-full" />
          ))}
        </div>
        <div className="overflow-hidden bg-muted/40 p-6">
          <div className="mx-auto flex min-h-[720px] max-w-4xl flex-col items-center justify-center gap-4 rounded-xl bg-card p-10">
            <Skeleton className="h-40 w-full max-w-xs" />
            <Skeleton className="h-9 w-64" />
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-px w-64" />
          </div>
        </div>
      </div>
    </div>
  );
}

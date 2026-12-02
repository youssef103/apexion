import type { CSSProperties, ReactNode } from "react";
import { Skeleton } from "@systemcraft/design-system/ui/skeleton";
import { cn } from "@/lib/utils";

export function LoadingRegion({
  label,
  className,
  style,
  children,
}: {
  label: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div role="status" className={className} style={style}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="contents">
        {children}
      </div>
    </div>
  );
}

export function SkeletonHeading({ action = false }: { action?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex max-w-full flex-col gap-2">
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      {action ? <Skeleton className="h-9 w-28" /> : null}
    </div>
  );
}

export function SkeletonRows({
  rows = 5,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-4 w-full" />
      ))}
    </div>
  );
}

export function SkeletonTable({
  rows = 6,
  columns = 4,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      {Array.from({ length: rows + 1 }, (_, index) => (
        <div
          key={index}
          className={cn(
            "grid gap-4 border-b px-4 py-4 last:border-b-0",
            index === 0 && "bg-muted/30",
          )}
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }, (_, cell) => (
            <Skeleton
              key={cell}
              className={cn("h-4", cell === 0 ? "w-full" : "w-3/4")}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function SkeletonCards({
  count = 3,
  className = "sm:grid-cols-2 lg:grid-cols-3",
  media = false,
}: {
  count?: number;
  className?: string;
  media?: boolean;
}) {
  return (
    <div className={cn("grid gap-4", className)}>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="flex flex-col gap-3 rounded-xl border bg-card p-4"
        >
          {media ? <Skeleton className="aspect-video w-full" /> : null}
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className={media ? "h-3 w-1/2" : "h-8 w-24 max-w-full"} />
        </div>
      ))}
    </div>
  );
}

export function SkeletonSettings({ rows = 3 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <div className="p-4">
        <SkeletonHeading />
      </div>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="flex flex-wrap items-center justify-between gap-3 border-t p-4"
        >
          <div className="flex min-w-0 flex-col gap-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-52 max-w-full" />
          </div>
          <Skeleton className="h-8 w-28" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonSplit({
  className = "md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={cn("grid min-h-0 gap-4", className)}>{children}</div>;
}

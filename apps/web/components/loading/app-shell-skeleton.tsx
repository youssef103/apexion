import type { CSSProperties } from "react";
import { Skeleton } from "@systemcraft/design-system/ui/skeleton";
import {
  LoadingRegion,
  SkeletonHeading,
  SkeletonTable,
} from "./loading-layouts";

const NAV_ROWS = [4, 3, 2] as const;

/**
 * The first paint, before the dashboard layout resolves. Same shell as the
 * signed-in app: inset sidebar, header, and the main area.
 */
export function AppShellSkeleton({ label }: { label: string }) {
  return (
    <LoadingRegion
      label={label}
      className="flex min-h-svh w-full bg-sidebar"
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as CSSProperties
      }
    >
      <aside className="hidden w-(--sidebar-width) shrink-0 p-2 md:flex">
        <div className="flex min-h-0 flex-1 flex-col gap-4 px-2 py-2">
          <Skeleton className="h-12 w-full rounded-lg bg-background/80" />
          <div className="flex flex-1 flex-col gap-5">
            {NAV_ROWS.map((count, group) => (
              <div key={group} className="flex flex-col gap-2">
                <Skeleton className="h-3 w-16 bg-background/50" />
                {Array.from({ length: count }, (_, row) => (
                  <div key={row} className="flex items-center gap-3 px-1">
                    <Skeleton className="size-4 shrink-0 rounded-sm bg-background/70" />
                    <Skeleton className="h-4 w-28 bg-background/70" />
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3 px-1">
            <Skeleton className="size-8 shrink-0 rounded-full bg-background/80" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Skeleton className="h-3.5 w-24 bg-background/80" />
              <Skeleton className="h-3 w-32 bg-background/50" />
            </div>
          </div>
        </div>
      </aside>
      <div className="relative m-2 flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-background shadow-sm md:ms-0">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-linear-to-b from-brand/[0.07] to-transparent"
        />
        <div className="flex h-(--header-height) shrink-0 items-center gap-3 border-b px-4 lg:px-5">
          <Skeleton className="size-7 rounded-md" />
          <Skeleton className="h-4 w-px" />
          <Skeleton className="h-4 w-28" />
          <Skeleton className="ms-auto hidden h-9 w-52 rounded-lg sm:block lg:w-64" />
        </div>
        <div className="flex flex-1 flex-col gap-6 p-6">
          <SkeletonHeading action />
          <SkeletonTable rows={6} />
        </div>
      </div>
    </LoadingRegion>
  );
}

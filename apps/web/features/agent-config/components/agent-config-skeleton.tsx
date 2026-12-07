import { Skeleton } from "@systemcraft/design-system/ui/skeleton";
import {
  LoadingRegion,
  SkeletonHeading,
  SkeletonSettings,
} from "@/components/loading/loading-layouts";

export function VoiceSettingsSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <SkeletonHeading />
      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-8 w-24" />
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      </div>
      <div className="flex flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
      <SkeletonSettings rows={4} />
    </div>
  );
}

export function AgentConfigSkeleton({ label }: { label: string }) {
  return (
    <LoadingRegion
      label={label}
      className="flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8"
    >
      <SkeletonHeading />
      <div className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
        <Skeleton className="h-5 w-64 max-w-full" />
      </div>
      <SkeletonSettings rows={2} />
      <SkeletonSettings rows={3} />
      <VoiceSettingsSkeleton />
    </LoadingRegion>
  );
}

"use client";

import { useNow } from "@/features/inbox/components/inbox-clock";
import { useHydrated } from "@/features/inbox/components/use-hydrated";
import { dateTime, relativeTime } from "@/features/inbox/lib/format";

/** Relative time; the exact date in the owner's own time zone shows on hover once hydrated. */
export function RelativeTime({ iso }: { iso: string }) {
  const now = useNow();
  const hydrated = useHydrated();
  return (
    <time dateTime={iso} title={hydrated ? dateTime(iso) : undefined}>
      {relativeTime(iso, now)}
    </time>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { needsAction, type ChannelStatus } from "./channel-state";

/** The dot carries color; the word beside it carries the meaning. */
export function StatusDot({
  status,
  showLabel = false,
}: {
  status: ChannelStatus;
  showLabel?: boolean;
}) {
  const t = useTranslations("channels");
  if (status === "notConnected" && !showLabel) return null;
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1.5 text-xs font-medium",
        needsAction(status) ? "text-warning-text" : "text-muted-foreground",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full",
          needsAction(status)
            ? "bg-warning"
            : status === "live"
              ? "bg-emerald-600 dark:bg-emerald-400"
              : "bg-muted-foreground/40",
        )}
      />
      <span className={showLabel ? undefined : "sr-only"}>
        {t(`status.${status}`)}
      </span>
    </span>
  );
}

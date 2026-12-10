"use client";

import { safe } from "@orpc/client";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "@systemcraft/design-system/components";
import type { MarketingSocialPost } from "@systemcraft/shared";
import {
  AtSignIcon,
  BirdIcon,
  CameraIcon,
  MapPinIcon,
  Music2Icon,
  PinIcon,
  UsersRoundIcon,
  VideoIcon,
  type LucideIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { orpc } from "@/lib/orpc/client";
import { ErrorNote, useReadableError } from "../marketing-shared";

export { ErrorNote, useReadableError };

export const SOCIAL_PLATFORMS = [
  "facebook",
  "instagram",
  "linkedin",
  "tiktok",
  "youtube",
  "pinterest",
  "threads",
  "bluesky",
  "gbp",
  "community",
] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const MAJOR_PLATFORMS: SocialPlatform[] = [
  "facebook",
  "instagram",
  "linkedin",
  "tiktok",
  "youtube",
];
export const OTHER_PLATFORMS: SocialPlatform[] = [
  "pinterest",
  "threads",
  "bluesky",
  "gbp",
  "community",
];

export const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  youtube: "YouTube",
  pinterest: "Pinterest",
  threads: "Threads",
  bluesky: "Bluesky",
  gbp: "Google Business",
  community: "Community",
};

export const PLATFORM_ICONS: Record<SocialPlatform, LucideIcon> = {
  facebook: CameraIcon,
  instagram: AtSignIcon,
  linkedin: UsersRoundIcon,
  tiktok: Music2Icon,
  youtube: VideoIcon,
  pinterest: PinIcon,
  threads: AtSignIcon,
  bluesky: BirdIcon,
  gbp: MapPinIcon,
  community: UsersRoundIcon,
};

/** Fallback limits until the provider status query answers. */
export const DEFAULT_LIMITS: Record<
  SocialPlatform,
  { maxContentLength: number; maxMedia: number; requiresMedia: boolean }
> = {
  facebook: { maxContentLength: 63206, maxMedia: 10, requiresMedia: false },
  instagram: { maxContentLength: 2200, maxMedia: 10, requiresMedia: true },
  linkedin: { maxContentLength: 3000, maxMedia: 9, requiresMedia: false },
  tiktok: { maxContentLength: 2200, maxMedia: 1, requiresMedia: true },
  youtube: { maxContentLength: 5000, maxMedia: 1, requiresMedia: true },
  pinterest: { maxContentLength: 500, maxMedia: 1, requiresMedia: true },
  threads: { maxContentLength: 500, maxMedia: 10, requiresMedia: false },
  bluesky: { maxContentLength: 300, maxMedia: 4, requiresMedia: false },
  gbp: { maxContentLength: 1500, maxMedia: 1, requiresMedia: false },
  community: { maxContentLength: 10000, maxMedia: 10, requiresMedia: false },
};

export function isSocialPlatform(value: string): value is SocialPlatform {
  return (SOCIAL_PLATFORMS as readonly string[]).includes(value);
}

export function platformLabel(platform: string): string {
  return isSocialPlatform(platform) ? PLATFORM_LABELS[platform] : platform;
}

/** Localised network name; brand names stay as-is, generic ones are translated. */
export function usePlatformLabel(): (platform: string) => string {
  const t = useTranslations("marketing.socialPlanner.platform");
  return (platform) =>
    platform === "gbp" || platform === "community"
      ? t(platform)
      : platformLabel(platform);
}

export function PlatformIcon({
  platform,
  className,
}: {
  platform: string;
  className?: string;
}) {
  const Icon = isSocialPlatform(platform)
    ? PLATFORM_ICONS[platform]
    : CameraIcon;
  return <Icon className={className ?? "size-4"} aria-hidden />;
}

export type PostStatus = MarketingSocialPost["status"];

export function statusVariant(
  status: PostStatus,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "published":
      return "default";
    case "scheduled":
    case "publishing":
      return "secondary";
    case "failed":
      return "destructive";
    case "draft":
      return "outline";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

export function StatusBadge({ status }: { status: PostStatus }) {
  const t = useTranslations("marketing");
  return (
    <Badge variant={statusVariant(status)}>
      {t(`socialPlanner.status.${status}`)}
    </Badge>
  );
}

const subscribeNoop = () => () => {};

/**
 * Browser time zone, resolved after hydration. The server snapshot is "UTC"
 * so server and first client render agree (no hydration mismatch).
 */
export function useBrowserTimeZone(): string {
  return useSyncExternalStore(
    subscribeNoop,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    () => "UTC",
  );
}

/** Current day (local), stable on the server; real value after hydration. */
export function useToday(): Date {
  const key = useSyncExternalStore(
    subscribeNoop,
    () => {
      const n = new Date();
      return `${n.getFullYear()}-${n.getMonth()}-${n.getDate()}`;
    },
    () => "1970-0-1",
  );
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y ?? 1970, m ?? 0, d ?? 1);
}

export function useFormatDateTime() {
  const t = useTranslations("marketing");
  const locale = useLocale();
  const timeZone = useBrowserTimeZone();
  return (value: string | null): string => {
    if (!value) return t("common.noDateSet");
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? t("common.noDateSet")
      : date.toLocaleString(locale, {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone,
        });
  };
}

/** `datetime-local` value (browser time zone) for an ISO instant. */
export function toLocalInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Unwraps oRPC `safe` results so callers can use try/catch with mutateAsync. */
export async function unwrap<T>(promise: Promise<T>): Promise<T> {
  const [error, data] = await safe(promise);
  if (error) throw error;
  return data;
}

export function useRefreshSocial() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({
      queryKey: orpc.marketing.socialPlanner.key(),
    });
}

function zoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const value = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    value("year"),
    value("month") - 1,
    value("day"),
    value("hour"),
    value("minute"),
    value("second"),
  );
  return asUtc - date.getTime();
}

/** Wall-clock `YYYY-MM-DDTHH:mm` in `timeZone` to a UTC ISO instant (DST-safe). */
export function zonedLocalToIso(local: string, timeZone: string): string {
  const [datePart = "", timePart = "00:00"] = local.split("T");
  const [y = 1970, m = 1, d = 1] = datePart.split("-").map(Number);
  const [h = 0, mi = 0] = timePart.split(":").map(Number);
  const naive = Date.UTC(y, m - 1, d, h, mi);
  let instant = naive - zoneOffsetMs(new Date(naive), timeZone);
  const corrected = naive - zoneOffsetMs(new Date(instant), timeZone);
  if (corrected !== instant) instant = corrected;
  return new Date(instant).toISOString();
}

export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

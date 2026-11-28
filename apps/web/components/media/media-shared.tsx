"use client";

import {
  FileArchiveIcon,
  FileAudioIcon,
  FileImageIcon,
  FileTextIcon,
  FileVideoIcon,
  FolderIcon,
  type LucideIcon,
} from "lucide-react";
import type { useTranslations } from "next-intl";
import type { MediaKind } from "@systemcraft/shared";

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value < 10 ? value.toFixed(2) : value.toFixed(1)} ${units[unit]}`;
}

export function relativeTime(
  value: string,
  t: ReturnType<typeof useTranslations>,
): string {
  const diff = Date.now() - Date.parse(value);
  if (!Number.isFinite(diff)) return t("shared.justNow");
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return t("shared.justNow");
  if (minutes < 60) return t("shared.minutesAgo", { count: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t("shared.hoursAgo", { count: hours });
  const days = Math.round(hours / 24);
  if (days < 7) return t("shared.daysAgo", { count: days });
  return new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
}

const kindIcons = {
  folder: FolderIcon,
  photos: FileImageIcon,
  videos: FileVideoIcon,
  audio: FileAudioIcon,
  docs: FileTextIcon,
  other: FileArchiveIcon,
} satisfies Record<MediaKind | "folder", LucideIcon>;

export function MediaKindIcon({
  kind,
  className,
}: {
  kind: MediaKind | "folder";
  className?: string;
}) {
  const Icon = kindIcons[kind];
  return <Icon className={className} aria-hidden />;
}

/** The empty-library illustration, kept as inline SVG so it works in both themes. */
export function MediaEmptyState({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-5 px-6 py-16 text-center">
      <svg
        width="280"
        height="210"
        viewBox="0 0 280 210"
        fill="none"
        aria-hidden="true"
        className="max-w-full"
      >
        <path
          d="M72 82c0-25 30-45 68-45s68 20 68 45H72Z"
          className="fill-foreground"
        />
        <ellipse
          cx="140"
          cy="86"
          rx="88"
          ry="17"
          className="fill-background stroke-foreground"
          strokeWidth="2"
        />
        <path
          d="M140 104 96 184h88l-44-80Z"
          className="fill-primary/30 stroke-foreground"
          strokeWidth="2"
        />
        <path
          d="m118 130 22 40m14-52 20 38"
          className="stroke-background"
          strokeWidth="2"
          strokeDasharray="4 6"
        />
        <path
          d="m108 158-14-9 3 18 11-9Zm72 0 14-9-3 18-11-9Z"
          className="fill-muted-foreground stroke-foreground"
          strokeWidth="1.5"
        />
        <path
          d="m122 140-8-9 9-3 8 10-9 2Zm28-14 10-4 2 11-10 3-2-10Zm-6 26-9 4-3-10 9-3 3 9Z"
          className="fill-muted-foreground stroke-foreground"
          strokeWidth="1.5"
        />
        <circle cx="140" cy="82" r="3" className="fill-primary" />
        <circle cx="112" cy="84" r="2.5" className="fill-muted-foreground" />
        <circle cx="168" cy="84" r="2.5" className="fill-muted-foreground" />
      </svg>
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
    </div>
  );
}

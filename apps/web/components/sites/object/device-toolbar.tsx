"use client";

import { Button, IconButton } from "@systemcraft/design-system/components";
import {
  MinusIcon,
  MonitorIcon,
  PlusIcon,
  SmartphoneIcon,
  TabletIcon,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { sitesPressClass } from "../sites-ui";

export type Device = "desktop" | "tablet" | "phone";
export const ZOOM_MIN = 50;
export const ZOOM_MAX = 150;
export const ZOOM_STEP = 10;

const DEVICES: ReadonlyArray<readonly [Device, LucideIcon]> = [
  ["desktop", MonitorIcon],
  ["tablet", TabletIcon],
  ["phone", SmartphoneIcon],
];

export function clampZoom(value: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value / ZOOM_STEP) * ZOOM_STEP));
}

/** Device preview, zoom and the page-builder secondary actions. */
export function DeviceToolbar({
  device,
  onDeviceChange,
  zoom,
  onZoomChange,
  onBackToOverview,
  overviewLabel,
}: {
  device: Device;
  onDeviceChange: (device: Device) => void;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onBackToOverview: () => void;
  overviewLabel: string;
}) {
  const t = useTranslations("sites");
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border p-2">
      <div role="group" aria-label={t("editor.devicePreview")} className="flex items-center gap-1">
        {DEVICES.map(([option, Icon]) => (
          <button
            key={option}
            type="button"
            aria-pressed={device === option}
            onClick={() => onDeviceChange(option)}
            className={cn(
              sitesPressClass,
              "flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium",
              device === option
                ? "bg-secondary text-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {t(`editor.device.${option}`)}
          </button>
        ))}
      </div>
      <div role="group" aria-label={t("common.zoom")} className="flex items-center gap-1">
        <IconButton
          label={t("editor.zoomOut")}
          size="icon-sm"
          disabled={zoom <= ZOOM_MIN}
          onClick={() => onZoomChange(clampZoom(zoom - ZOOM_STEP))}
        >
          <MinusIcon />
        </IconButton>
        <Button
          size="xs"
          variant="ghost"
          className="w-12 tabular-nums"
          aria-label={t("editor.zoomReset")}
          disabled={zoom === 100}
          onClick={() => onZoomChange(100)}
        >
          {zoom}%
        </Button>
        <IconButton
          label={t("editor.zoomIn")}
          size="icon-sm"
          disabled={zoom >= ZOOM_MAX}
          onClick={() => onZoomChange(clampZoom(zoom + ZOOM_STEP))}
        >
          <PlusIcon />
        </IconButton>
      </div>
      <div className="ms-auto flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" onClick={onBackToOverview}>
          {overviewLabel}
        </Button>
      </div>
    </div>
  );
}

"use client";

import { MonitorIcon, MoonIcon, SmartphoneIcon, SunIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { DARK_APPROXIMATION_CSS } from "../server/marketing/email-preview-document";
import {
  PHONE_SCREEN_WIDTH,
  PHONE_STATUS_BAR_HEIGHT,
  PhoneFrame,
} from "@/components/phone-frame";
import { cn } from "@/lib/utils";
import { EmailPreviewLink } from "./email-preview-link";

export function buildPreviewDocument(html: string, dark: boolean): string {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1" />${
    dark ? `<style>${DARK_APPROXIMATION_CSS}</style>` : ""
  }</head><body style="margin:0;background:#f3f4f6;">${html}</body></html>`;
}

type Device = "desktop" | "mobile";

// Layout widths the email is rendered at before being scaled to the screen.
const DEVICE_WIDTH: Record<Device, number> = { desktop: 640, mobile: 375 };
const SCREEN_HEIGHT = 560;

export function EmailPreview({ html }: { html: string }) {
  const t = useTranslations("marketing");
  const [device, setDevice] = useState<Device>("desktop");
  const [dark, setDark] = useState(false);

  const layoutWidth = DEVICE_WIDTH[device];
  const scale = PHONE_SCREEN_WIDTH / layoutWidth;

  const toggleClass = (active: boolean) =>
    cn(
      "grid size-7 place-items-center rounded-md outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
      active
        ? "bg-background text-foreground shadow-sm"
        : "text-muted-foreground hover:text-foreground",
    );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">{t("emails.bodyPreview")}</p>
        <div className="flex items-center gap-2">
          <EmailPreviewLink getHtml={() => html} dark={dark} />
          <div
            role="group"
            aria-label={t("emails.previewWidth")}
            className="flex gap-0.5 rounded-lg bg-muted/60 p-1"
          >
            {(
              [
                ["desktop", MonitorIcon, t("emails.previewDesktop")],
                ["mobile", SmartphoneIcon, t("emails.previewMobile")],
              ] as const
            ).map(([value, Icon, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={device === value}
                aria-label={label}
                onClick={() => setDevice(value)}
                className={toggleClass(device === value)}
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
          <div
            role="group"
            aria-label={t("emails.builder.previewScheme")}
            className="flex gap-0.5 rounded-lg bg-muted/60 p-1"
          >
            {(
              [
                [false, SunIcon, t("emails.builder.previewLight")],
                [true, MoonIcon, t("emails.builder.previewDark")],
              ] as const
            ).map(([value, Icon, label]) => (
              <button
                key={String(value)}
                type="button"
                aria-pressed={dark === value}
                aria-label={label}
                onClick={() => setDark(value)}
                className={toggleClass(dark === value)}
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
        </div>
      </div>
      <PhoneFrame height={SCREEN_HEIGHT}>
        <div
          dir="ltr"
          className="overflow-hidden bg-white"
          style={{
            width: PHONE_SCREEN_WIDTH,
            height: SCREEN_HEIGHT - PHONE_STATUS_BAR_HEIGHT,
          }}
        >
          <iframe
            title={t("emails.bodyPreview")}
            srcDoc={buildPreviewDocument(html, dark)}
            sandbox=""
            style={{
              width: layoutWidth,
              height: (SCREEN_HEIGHT - PHONE_STATUS_BAR_HEIGHT) / scale,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
            className="block max-w-none border-0 bg-white"
          />
        </div>
      </PhoneFrame>
      <p className="text-xs text-muted-foreground">
        {dark
          ? t("emails.builder.previewDarkHint")
          : t("emails.bodyPreviewHint")}
      </p>
    </div>
  );
}

"use client";

import {
  CalendarDaysIcon,
  LinkIcon,
  MailIcon,
  MapPinIcon,
  PlugIcon,
  ServerIcon,
  UsersRoundIcon,
  type LucideIcon,
} from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";
import appleCalendar from "./assets/apple-calendar.png";
import { PROVIDER_SVGS } from "./assets/provider-svgs";
import outlook from "./assets/microsoft-outlook.png";

const ALIASES: Record<string, string> = {
  sms: "twilio",
  "google-gmail": "gmail",
  googlecalendar: "google-calendar",
  googledrive: "google-drive",
  twitter: "x",
};

/** Black marks vanish on dark surfaces; flip them there. */
const INVERT_ON_DARK: ReadonlySet<string> = new Set([
  "x",
  "threads",
  "resend",
  "openai",
  "elevenlabs",
  "loops",
]);
/** Marks with black parts inside coloured ones sit on a white plate instead. */
const PLATE_ON_DARK: ReadonlySet<string> = new Set(["tiktok"]);

const RASTER: Record<string, StaticImageData> = {
  outlook,
  microsoft: outlook,
  apple: appleCalendar,
  icloud: appleCalendar,
};

/** No usable brand mark: a neutral glyph, never a broken image. */
const FALLBACK_ICONS: Record<string, { icon: LucideIcon; className?: string }> =
  {
    yahoo: { icon: MailIcon, className: "text-[#6001d2] dark:text-[#a56bff]" },
    imap: { icon: MailIcon },
    email: { icon: MailIcon },
    smtp: { icon: ServerIcon },
    ics: { icon: LinkIcon },
    calendar: { icon: CalendarDaysIcon },
    community: { icon: UsersRoundIcon },
    location: { icon: MapPinIcon },
  };

export type ProviderLogoProps = {
  /** Provider id: social platform, mailbox/calendar provider or channel. */
  provider: string;
  /** Pixel size of the square mark. Defaults to 20. */
  size?: number;
  className?: string;
  /** Accessible name. Omit when the provider name is rendered next to it. */
  alt?: string;
};

/**
 * Brand logo for a provider id, in its original colours; black marks are
 * flipped in dark mode. Logos are direction-neutral, so RTL needs no mirroring.
 */
export function ProviderLogo({
  provider,
  size = 20,
  className,
  alt,
}: ProviderLogoProps) {
  const [rasterFailed, setRasterFailed] = useState(false);
  const id = ALIASES[provider] ?? provider;
  const a11y = alt
    ? ({ role: "img", "aria-label": alt } as const)
    : ({ "aria-hidden": true } as const);
  const cls = cn("shrink-0", className);

  const raster = RASTER[id];
  if (raster && !rasterFailed) {
    return (
      <Image
        src={raster}
        alt={alt ?? ""}
        width={size}
        height={size}
        className={cn(cls, "object-contain")}
        onError={() => setRasterFailed(true)}
        unoptimized
      />
    );
  }

  const svg = PROVIDER_SVGS[id];
  if (svg && !rasterFailed) {
    return (
      <Image
        src={svg}
        alt={alt ?? ""}
        width={size}
        height={size}
        className={cn(
          cls,
          "object-contain",
          INVERT_ON_DARK.has(id) && "dark:invert",
          PLATE_ON_DARK.has(id) && "dark:rounded-[3px] dark:bg-white dark:p-px",
        )}
        onError={() => setRasterFailed(true)}
        unoptimized
      />
    );
  }

  const fallback = FALLBACK_ICONS[id];
  const Icon = fallback?.icon ?? PlugIcon;
  return (
    <Icon
      width={size}
      height={size}
      className={cn(cls, fallback?.className ?? "text-muted-foreground")}
      {...a11y}
    />
  );
}

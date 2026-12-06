"use client";

import {
  CreditCardIcon,
  GlobeIcon,
  MailIcon,
  MessageCircleIcon,
  MessageSquareIcon,
  PhoneIcon,
  ScanSearchIcon,
  TypeIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { QrCodeImage } from "./qr-preview-image";
import type {
  QrDesign,
  QrDestination,
  QrDestinationKind,
} from "./qr-preview-logic";
import { cn } from "@/lib/utils";

const KIND_ICONS: Record<QrDestinationKind, LucideIcon> = {
  link: GlobeIcon,
  call: PhoneIcon,
  sms: MessageSquareIcon,
  email: MailIcon,
  whatsapp: MessageCircleIcon,
  payment: CreditCardIcon,
  contact: UserRoundIcon,
  text: TypeIcon,
};

export type QrScanPhase = "scanning" | "done";
export type QrScanOutcome = "ok" | "unreadable" | "empty";

// The sweep is ambient motion on one element (transform only). Reduced motion
// drops it entirely; the result is then shown without waiting.
const SCAN_CSS = `
@keyframes qr-scan-sweep{from{transform:translateY(0)}to{transform:translateY(142px)}}
@media (prefers-reduced-motion:no-preference){.qr-scan-line{animation:qr-scan-sweep 850ms ease-in-out infinite alternate}}
@media (prefers-reduced-motion:reduce){.qr-scan-line{display:none}}
`;

const CORNERS = [
  "top-0 start-0 border-t-2 border-s-2 rounded-ss-xl",
  "top-0 end-0 border-t-2 border-e-2 rounded-se-xl",
  "bottom-0 start-0 border-b-2 border-s-2 rounded-es-xl",
  "bottom-0 end-0 border-b-2 border-e-2 rounded-ee-xl",
];

/**
 * A camera view of the code, then the sheet a phone would show for its
 * content. It is a preview of the content only: it does not open, resolve or
 * track anything.
 */
export function QrScanScene({
  value,
  design,
  surface,
  appearance,
  phase,
  outcome,
  destination,
}: {
  value: string;
  design: QrDesign;
  surface: string;
  appearance: "light" | "dark";
  phase: QrScanPhase;
  outcome: QrScanOutcome;
  destination: QrDestination | null;
}) {
  const t = useTranslations("sites");
  const done = phase === "done";
  const locked = done && outcome === "ok";
  const dark = appearance === "dark";

  return (
    <div className="relative h-full overflow-hidden bg-zinc-900 text-white">
      <style>{SCAN_CSS}</style>
      <div className="absolute inset-x-0 top-12 flex justify-center">
        <div className="relative size-[144px]">
          <div className="absolute inset-0 flex items-center justify-center">
            {outcome === "empty" ? (
              <p className="px-3 text-center text-[11px] text-white/70">
                {t("qr.previewEmpty")}
              </p>
            ) : (
              <div
                className="rounded-md p-2"
                style={{ background: surface }}
                aria-hidden
              >
                <QrCodeImage
                  value={value}
                  design={design}
                  size={96}
                  decorative
                />
              </div>
            )}
          </div>
          {CORNERS.map((corner) => (
            <span
              key={corner}
              aria-hidden
              className={cn(
                "absolute size-6 transition-colors duration-300 ease-out-expo motion-reduce:transition-none",
                corner,
                locked
                  ? "border-emerald-400"
                  : done && outcome === "unreadable"
                    ? "border-amber-400"
                    : "border-white/80",
              )}
            />
          ))}
          {!done ? (
            <span
              aria-hidden
              className="qr-scan-line absolute inset-x-1 top-0 h-0.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgb(52_211_153/0.8)]"
            />
          ) : null}
        </div>
      </div>

      <p
        className={cn(
          "absolute inset-x-6 top-[208px] text-center text-[11px] text-white/70 transition-opacity duration-200 ease-out-expo motion-reduce:transition-none",
          done ? "opacity-0" : "opacity-100",
        )}
        aria-hidden={done}
      >
        {t("qr.preview.pointCamera")}
      </p>

      <div
        aria-hidden={!done}
        className={cn(
          "absolute inset-x-2 bottom-5 rounded-2xl p-3 shadow-xl transition-[transform,opacity] duration-300 ease-out-expo motion-reduce:transition-none",
          dark ? "bg-zinc-800 text-zinc-50" : "bg-white text-zinc-900",
          done
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-4 opacity-0",
        )}
      >
        {outcome === "ok" && destination ? (
          <DestinationSheet destination={destination} dark={dark} />
        ) : (
          <div className="flex items-start gap-2.5">
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-lg",
                dark ? "bg-zinc-700" : "bg-zinc-100",
              )}
            >
              <ScanSearchIcon className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 text-start">
              <p className="text-sm font-semibold">
                {outcome === "empty"
                  ? t("qr.preview.nothingYet")
                  : t("qr.preview.noCode")}
              </p>
              <p
                className={cn(
                  "text-xs",
                  dark ? "text-zinc-400" : "text-zinc-500",
                )}
              >
                {outcome === "empty"
                  ? t("qr.addDetails")
                  : t("qr.preview.noCodeHint")}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DestinationSheet({
  destination,
  dark,
}: {
  destination: QrDestination;
  dark: boolean;
}) {
  const t = useTranslations("sites");
  const Icon = KIND_ICONS[destination.kind];
  const muted = dark ? "text-zinc-400" : "text-zinc-500";
  const fields = destination.fields.slice(0, 2);

  return (
    <div className="flex flex-col gap-2.5 text-start">
      <div className="flex items-start gap-2.5">
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-lg",
            dark ? "bg-zinc-700" : "bg-zinc-100",
          )}
        >
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("text-[11px] leading-4", muted)}>
            {t(`qr.preview.kind.${destination.kind}`)}
          </p>
          <p
            dir={destination.kind === "contact" ? "auto" : "ltr"}
            className="line-clamp-2 text-sm leading-tight font-semibold [overflow-wrap:anywhere] rtl:text-end"
          >
            {destination.title || t("qr.untitled")}
          </p>
        </div>
        {destination.secure === false ? (
          <span className="shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
            {t("qr.preview.notSecure")}
          </span>
        ) : null}
      </div>
      {fields.length > 0 ? (
        <dl className="flex flex-col gap-1">
          {fields.map((item) => (
            <div key={item.field} className="flex gap-2 text-xs">
              <dt className={cn("w-14 shrink-0", muted)}>
                {t(`qr.preview.field.${item.field}`)}
              </dt>
              <dd
                dir="auto"
                className="line-clamp-2 min-w-0 [overflow-wrap:anywhere] rtl:text-end"
              >
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div
        aria-hidden
        className="rounded-lg bg-blue-600 py-1.5 text-center text-xs font-medium text-white"
      >
        {t(`qr.preview.action.${destination.kind}`)}
      </div>
    </div>
  );
}

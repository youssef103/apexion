"use client";

import { RotateCcwIcon, QrCodeIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@systemcraft/design-system/components";
import { buildQrMatrix } from "./qr-matrix";
import { QrSegmented } from "./qr-preview-controls";
import { PhoneFrame } from "@/components/phone-frame";
import {
  qrDestination,
  qrLogoHref,
  qrPayload,
  qrPrintGuide,
  qrScanOutcome,
  qrSurfaceColor,
  readableTextColor,
  type QrDocument,
  type QrSurface,
} from "./qr-preview-logic";
import { QrCodeImage } from "./qr-preview-image";
import { QrScanScene, type QrScanPhase } from "./qr-preview-scan";

export { qrPayload } from "./qr-preview-logic";
export { QrCodeImage } from "./qr-preview-image";

type QrDevice = "iphone" | "android";
type View = "code" | "scan";
type Appearance = "light" | "dark";

const SCAN_DURATION_MS = 1700;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function QrPhonePreview({
  document,
  name,
}: {
  document: QrDocument;
  name: string;
}) {
  const t = useTranslations("sites");
  const [view, setView] = useState<View>("code");
  const [device, setDevice] = useState<QrDevice>("iphone");
  const [surface, setSurface] = useState<QrSurface>("page");
  const [appearance, setAppearance] = useState<Appearance>("light");
  const [phase, setPhase] = useState<QrScanPhase>("scanning");

  const value = qrPayload(document);
  const hasLogo = qrLogoHref(document.design) !== null;
  const built = useMemo(
    () => (value ? buildQrMatrix(value, hasLogo) : null),
    [value, hasLogo],
  );
  const outcome = qrScanOutcome(document, built !== null);
  const destination = outcome === "ok" ? qrDestination(document) : null;
  const guide = built ? qrPrintGuide(built.matrix.length) : null;

  const pageBackground = qrSurfaceColor(
    surface,
    document.design.pageBackground,
  );
  const ink = readableTextColor(pageBackground);
  const displayName = name || t("qr.untitled");
  const rim = document.design.rimContent.trim();
  const codeLabel = t("qr.preview.codeLabel", {
    value: value.length > 80 ? `${value.slice(0, 79)}…` : value,
  });

  // The scan runs once per entry; reduced motion skips straight to the result.
  useEffect(() => {
    if (view !== "scan" || phase !== "scanning") return;
    const timer = window.setTimeout(() => setPhase("done"), SCAN_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [view, phase]);

  const startScan = () =>
    setPhase(prefersReducedMotion() ? "done" : "scanning");
  const changeView = (next: View) => {
    setView(next);
    if (next === "scan") startScan();
  };

  const showScan = view === "scan";
  const frameBackground = showScan ? "#18181b" : pageBackground;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <QrCodeIcon className="size-4 text-muted-foreground" aria-hidden />
          {t("qr.livePreview")}
        </p>
        <QrSegmented
          label={t("qr.preview.view")}
          hideLabel
          value={view}
          onChange={changeView}
          options={[
            { value: "code", label: t("qr.preview.viewCode") },
            { value: "scan", label: t("qr.preview.viewScan") },
          ]}
        />
      </div>

      <PhoneFrame
        edgeToEdge
        height={392}
        variant={device}
        label={t("qr.preview.frameLabel", {
          device: t(`qr.preview.${device}`),
        })}
        background={frameBackground}
        tone={showScan || ink === "#fafafa" ? "light" : "dark"}
      >
        {showScan ? (
          <QrScanScene
            value={value}
            design={document.design}
            surface={qrSurfaceColor(surface, document.design.pageBackground)}
            appearance={appearance}
            phase={phase}
            outcome={outcome}
            destination={destination}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-5 pt-8 pb-6 text-center">
            {value ? (
              <QrCodeImage
                value={value}
                design={document.design}
                size={164}
                label={codeLabel}
              />
            ) : (
              <div
                className="flex flex-col items-center gap-2 text-xs opacity-70"
                style={{ color: ink }}
              >
                <QrCodeIcon className="size-8" aria-hidden />
                <span>{t("qr.addDetails")}</span>
              </div>
            )}
            {rim ? (
              <p
                dir="auto"
                className="line-clamp-3 max-w-full text-xs text-balance [overflow-wrap:anywhere]"
                style={{ color: ink }}
              >
                {rim}
              </p>
            ) : null}
            <p
              dir="auto"
              title={displayName}
              className="line-clamp-2 max-w-full text-sm font-medium text-balance [overflow-wrap:anywhere]"
              style={{ color: ink }}
            >
              {displayName}
            </p>
          </div>
        )}
      </PhoneFrame>

      <p role="status" className="sr-only">
        {showScan && phase === "done"
          ? destination
            ? t("qr.preview.detected", { title: destination.title })
            : t("qr.preview.noCode")
          : ""}
      </p>

      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <QrSegmented
          label={t("qr.preview.device")}
          value={device}
          onChange={setDevice}
          options={[
            { value: "iphone", label: t("qr.preview.iphone") },
            { value: "android", label: t("qr.preview.android") },
          ]}
        />
        {showScan ? (
          <>
            <QrSegmented
              label={t("qr.preview.screen")}
              value={appearance}
              onChange={setAppearance}
              options={[
                { value: "light", label: t("qr.preview.light") },
                { value: "dark", label: t("qr.preview.dark") },
              ]}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={outcome === "empty"}
              onClick={startScan}
            >
              <RotateCcwIcon className="size-3.5" aria-hidden />
              {t("qr.preview.replay")}
            </Button>
          </>
        ) : (
          <QrSegmented
            label={t("qr.preview.surface")}
            value={surface}
            onChange={setSurface}
            options={[
              { value: "page", label: t("qr.preview.surfacePage") },
              { value: "light", label: t("qr.preview.light") },
              { value: "dark", label: t("qr.preview.dark") },
            ]}
          />
        )}
      </div>

      <div className="flex flex-col gap-1 text-xs text-muted-foreground">
        {guide ? (
          <p>
            {t("qr.preview.printGuide", {
              size: guide.minCm,
              distance: guide.distanceCm,
            })}
          </p>
        ) : null}
        <p>
          {showScan ? t("qr.preview.simulation") : t("qr.preview.downloadNote")}
        </p>
      </div>
    </div>
  );
}

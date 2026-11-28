"use client";

import { QrCodeIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import qrcode from "qrcode-generator";
import { useId, useMemo } from "react";
import type { SiteDocument } from "@systemcraft/shared";
import { PhoneFrame } from "@/components/phone-frame";

type QrDocument = Extract<SiteDocument, { kind: "qrCodes" }>;
type QrDesign = QrDocument["design"];

function buildMatrix(value: string): boolean[][] | null {
  if (!value.trim()) return null;
  try {
    const qr = qrcode(0, "M");
    const bytes = new TextEncoder().encode(value);
    qr.addData(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
    qr.make();
    const count = qr.getModuleCount();
    return Array.from({ length: count }, (_, row) =>
      Array.from({ length: count }, (_, column) => qr.isDark(row, column)),
    );
  } catch {
    return null;
  }
}

function finderCell(
  row: number,
  column: number,
  count: number,
): "outer" | "inner" | "blank" | null {
  const origins = [
    [0, 0],
    [0, count - 7],
    [count - 7, 0],
  ];
  for (const [top, left] of origins) {
    const y = row - top;
    const x = column - left;
    if (y < 0 || y > 6 || x < 0 || x > 6) continue;
    if (y === 0 || y === 6 || x === 0 || x === 6) return "outer";
    if (y >= 2 && y <= 4 && x >= 2 && x <= 4) return "inner";
    return "blank";
  }
  return null;
}

export function qrPayload(document: QrDocument): string {
  switch (document.type) {
    case "call":
      return `tel:${document.value}`;
    case "sms":
      return `sms:${document.value}`;
    case "email":
      return `mailto:${document.value}`;
    default:
      return document.value;
  }
}

export function QrCodeImage({
  value,
  design,
  size = 220,
  decorative = false,
}: {
  value: string;
  design: QrDesign;
  size?: number;
  decorative?: boolean;
}) {
  const t = useTranslations("sites");
  const matrix = useMemo(() => buildMatrix(value), [value]);
  const clipId = useId().replace(/:/g, "");

  if (!matrix) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed text-center text-xs text-muted-foreground"
        style={{ width: size, height: size }}
      >
        {t("qr.previewEmpty")}
      </div>
    );
  }

  const count = matrix.length;
  const quiet = 4;
  const extent = count + quiet * 2;
  const radius =
    design.shape === "circle" ? extent / 2 : design.shape === "rounded" ? 2 : 0;
  const logoHref =
    design.logoKey &&
    (design.logoKey.startsWith("https://") ||
      (design.logoKey.startsWith("/") && !design.logoKey.startsWith("//")))
      ? design.logoKey
      : null;

  return (
    <svg
      viewBox={`${-quiet} ${-quiet} ${extent} ${extent}`}
      width={size}
      height={size}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : t("qr.previewAlt")}
      aria-hidden={decorative || undefined}
    >
      <defs>
        <clipPath id={clipId}>
          <rect
            x={-quiet}
            y={-quiet}
            width={extent}
            height={extent}
            rx={radius}
          />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect
          x={-quiet}
          y={-quiet}
          width={extent}
          height={extent}
          fill={design.background}
        />
        {matrix.flatMap((row, rowIndex) =>
          row.map((dark, columnIndex) => {
            const finder = finderCell(rowIndex, columnIndex, count);
            const fill =
              finder === "outer"
                ? design.markerBorder
                : finder === "inner"
                  ? design.markerCenter
                  : finder === "blank"
                    ? null
                    : dark
                      ? design.color
                      : null;
            if (!fill) return null;
            return (
              <rect
                key={`${rowIndex}-${columnIndex}`}
                x={columnIndex}
                y={rowIndex}
                width={1.02}
                height={1.02}
                rx={design.shape === "rounded" ? 0.18 : 0}
                fill={fill}
              />
            );
          }),
        )}
        {logoHref ? (
          <image
            href={logoHref}
            x={count * 0.38}
            y={count * 0.38}
            width={count * 0.24}
            height={count * 0.24}
            preserveAspectRatio="xMidYMid meet"
          />
        ) : null}
      </g>
    </svg>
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
  const value = qrPayload(document);

  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        <QrCodeIcon className="size-4 text-muted-foreground" />{" "}
        {t("qr.livePreview")}
      </p>
      <PhoneFrame className="h-[380px]">
        <div
          className="flex h-full flex-col items-center justify-center gap-4 p-4"
          style={{ background: document.design.pageBackground }}
        >
          {value ? (
            <div className="rounded-xl bg-white p-3 shadow-sm">
              <QrCodeImage value={value} design={document.design} size={170} />
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 text-center text-xs text-zinc-500">
              <QrCodeIcon className="size-8" />
              <span>{t("qr.addDetails")}</span>
            </div>
          )}
          {document.design.rimContent ? (
            <p className="text-center text-xs text-zinc-900">
              {document.design.rimContent}
            </p>
          ) : null}
          <p className="max-w-full truncate text-center text-sm font-medium text-zinc-900">
            {name || t("qr.untitled")}
          </p>
        </div>
      </PhoneFrame>
    </div>
  );
}

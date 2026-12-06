"use client";

import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  DownloadIcon,
  XCircleIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { downloadQr } from "./qr-download";
import { buildQrMatrix } from "./qr-matrix";
import {
  QR_DOWNLOAD_SIZES,
  qrContrast,
  qrLogoHref,
  qrPayload,
  qrValueIssues,
  QR_DENSE_MODULES,
  type QrDocument,
} from "./qr-preview-logic";
import { cn } from "@/lib/utils";

type Check = {
  key: string;
  tone: "ok" | "warn" | "error";
  text: string;
};

/** Plain-language list of what could make this code fail to scan. */
export function QrScanCheck({ document }: { document: QrDocument }) {
  const t = useTranslations("sites");
  const checks = useMemo<Check[]>(() => {
    const out: Check[] = [];
    const payload = qrPayload(document);
    const issues = qrValueIssues(document);
    const hasLogo = qrLogoHref(document.design) !== null;
    const built = payload ? buildQrMatrix(payload, hasLogo) : null;

    const blocking = issues.find((issue) => issue.severity === "error");
    if (blocking) {
      out.push({
        key: "content",
        tone: "error",
        text: t(`qr.issue.${blocking.code}`),
      });
    } else if (payload && !built) {
      out.push({ key: "length", tone: "error", text: t("qr.tooLong") });
    } else if (payload) {
      out.push({ key: "content", tone: "ok", text: t("qr.scan.contentOk") });
    }
    for (const issue of issues.filter((item) => item.severity === "warning")) {
      out.push({
        key: issue.code,
        tone: "warn",
        text: t(`qr.issue.${issue.code}`),
      });
    }

    const contrast = qrContrast(document.design);
    if (contrast.invalid.length > 0) {
      out.push({
        key: "colors",
        tone: "warn",
        text: t("qr.scan.invalidColor"),
      });
    }
    if (contrast.inverted) {
      out.push({ key: "inverted", tone: "error", text: t("qr.scan.inverted") });
    } else if (contrast.low) {
      out.push({
        key: "contrast",
        tone: "error",
        text: t("qr.scan.contrastLow", {
          ratio: Math.min(contrast.dots ?? 21, contrast.markers ?? 21).toFixed(
            1,
          ),
        }),
      });
    } else if (contrast.dots !== null) {
      out.push({
        key: "contrast",
        tone: "ok",
        text: t("qr.scan.contrastOk", { ratio: contrast.dots.toFixed(1) }),
      });
    }

    if (built && built.matrix.length >= QR_DENSE_MODULES) {
      out.push({ key: "dense", tone: "warn", text: t("qr.scan.dense") });
    }
    if (built && hasLogo) {
      out.push(
        built.ec === "H"
          ? { key: "logo", tone: "ok", text: t("qr.scan.logoStrong") }
          : { key: "logo", tone: "warn", text: t("qr.scan.logoWeak") },
      );
    }
    return out;
  }, [document, t]);

  if (checks.length === 0) return null;
  return (
    <section aria-labelledby="qr-scan-check" className="flex flex-col gap-2">
      <h3 id="qr-scan-check" className="text-sm font-medium">
        {t("qr.scan.title")}
      </h3>
      <ul className="flex flex-col gap-1.5">
        {checks.map((check) => {
          const Icon =
            check.tone === "ok"
              ? CheckCircle2Icon
              : check.tone === "warn"
                ? AlertTriangleIcon
                : XCircleIcon;
          return (
            <li key={check.key} className="flex items-start gap-2 text-xs">
              <Icon
                className={cn(
                  "mt-0.5 size-3.5 shrink-0",
                  check.tone === "ok" && "text-emerald-600",
                  check.tone === "warn" && "text-amber-600",
                  check.tone === "error" && "text-destructive",
                )}
                aria-hidden
              />
              <span>{check.text}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function QrDownloadPanel({
  document,
  name,
}: {
  document: QrDocument;
  name: string;
}) {
  const t = useTranslations("sites");
  const [size, setSize] = useState<number>(1024);
  const [status, setStatus] = useState<
    "idle" | "working" | "done" | "logoSkipped" | "failed"
  >("idle");
  const payload = qrPayload(document);
  const blocked =
    !payload ||
    qrValueIssues(document).some((issue) => issue.severity === "error") ||
    qrContrast(document.design).inverted;
  const items: Record<string, string> = {};
  for (const option of QR_DOWNLOAD_SIZES) {
    items[String(option)] = t("qr.download.px", { size: option });
  }

  const run = async (format: "png" | "svg") => {
    setStatus("working");
    const result = await downloadQr({ document, name, format, size });
    if (!result.ok) setStatus("failed");
    else setStatus(result.logo === "skipped" ? "logoSkipped" : "done");
  };

  return (
    <section aria-labelledby="qr-download" className="flex flex-col gap-2">
      <h3 id="qr-download" className="text-sm font-medium">
        {t("qr.download.title")}
      </h3>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          items={items}
          value={String(size)}
          onValueChange={(value) => setSize(Number(value))}
        >
          <SelectTrigger size="sm" aria-label={t("qr.download.size")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {QR_DOWNLOAD_SIZES.map((option) => (
              <SelectItem key={option} value={String(option)}>
                {t("qr.download.px", { size: option })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          size="sm"
          variant="outline"
          disabled={blocked || status === "working"}
          onClick={() => void run("png")}
        >
          <DownloadIcon className="size-3.5" aria-hidden /> PNG
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={blocked || status === "working"}
          onClick={() => void run("svg")}
        >
          <DownloadIcon className="size-3.5" aria-hidden /> SVG
        </Button>
      </div>
      <p
        role="status"
        aria-live="polite"
        className={cn(
          "min-h-4 text-xs",
          status === "failed" ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {status === "done" ? t("qr.download.done") : null}
        {status === "logoSkipped" ? t("qr.download.logoSkipped") : null}
        {status === "failed" ? t("qr.download.failed") : null}
      </p>
    </section>
  );
}

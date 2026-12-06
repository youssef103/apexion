"use client";

import { useTranslations } from "next-intl";
import { createElement, useId, useMemo, type ReactNode } from "react";
import {
  buildQrMatrix,
  qrGeometry,
  qrSvgTree,
  type QrSvgNode,
} from "./qr-matrix";
import { qrLogoHref, type QrDesign } from "./qr-preview-logic";

function camel(name: string): string {
  return name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function toReact(
  node: QrSvgNode,
  key?: number,
  extra: Record<string, unknown> = {},
): ReactNode {
  const props: Record<string, unknown> = { key, ...extra };
  for (const [name, value] of Object.entries(node.attrs)) {
    props[camel(name)] = value;
  }
  const children = node.children?.map((child, index) => toReact(child, index));
  return createElement(node.tag, props, ...(children ?? []));
}

/**
 * The on-screen code. It renders the same element tree `qrSvgMarkup` writes
 * into the downloaded SVG and PNG, so what you see is what you download.
 */
export function QrCodeImage({
  value,
  design,
  size = 220,
  decorative = false,
  label,
}: {
  value: string;
  design: QrDesign;
  size?: number;
  decorative?: boolean;
  /** Accessible name; defaults to a generic one. */
  label?: string;
}) {
  const t = useTranslations("sites");
  const clipId = `qr-clip-${useId().replace(/:/g, "")}`;
  const hasLogo = qrLogoHref(design) !== null;
  const built = useMemo(() => buildQrMatrix(value, hasLogo), [value, hasLogo]);
  const tree = useMemo(() => {
    if (!built) return null;
    const geometry = qrGeometry(built, design);
    return qrSvgTree(geometry, {
      size,
      clipId,
      logoHref: geometry.logo?.href ?? null,
    });
  }, [built, design, size, clipId]);

  if (!tree) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed p-2 text-center text-xs text-muted-foreground"
        style={{ width: size, height: size }}
      >
        {value.trim() ? t("qr.tooLongShort") : t("qr.previewEmpty")}
      </div>
    );
  }

  return toReact(
    tree,
    undefined,
    decorative
      ? { "aria-hidden": true }
      : { role: "img", "aria-label": label ?? t("qr.previewAlt") },
  );
}

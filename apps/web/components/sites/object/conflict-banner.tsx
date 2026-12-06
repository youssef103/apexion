"use client";

import { Button } from "@systemcraft/design-system/components";
import { AlertTriangleIcon } from "lucide-react";
import { useTranslations } from "next-intl";

/** Shown when the server has a newer version than this editor started from. */
export function ConflictBanner({
  busy,
  error,
  onLoadLatest,
  onOverwrite,
}: {
  busy: boolean;
  /** A failed recovery attempt; the editor stays in conflict, so show it here. */
  error?: string | null;
  onLoadLatest: () => void;
  onOverwrite: () => void;
}) {
  const t = useTranslations("sites");
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm"
    >
      <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{t("editor.conflict.title")}</p>
        <p className="mt-0.5 text-muted-foreground">{t("editor.conflict.body")}</p>
        {error ? <p className="mt-1.5 text-destructive">{error}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={onLoadLatest}>
          {t("editor.conflict.loadLatest")}
        </Button>
        <Button size="sm" disabled={busy} onClick={onOverwrite}>
          {t("editor.conflict.overwrite")}
        </Button>
      </div>
    </div>
  );
}

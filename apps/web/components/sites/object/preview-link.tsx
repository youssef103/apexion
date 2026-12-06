"use client";

import { Button } from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import type { MouseEvent, ReactNode } from "react";
import { toast } from "sonner";
import { openPreviewInNewTab } from "@/lib/sites/preview-open";

/**
 * A real `<a target="_blank">` link, so it opens in a new tab with or without
 * JavaScript. When edits are still unsaved the click is taken over: the tab is
 * claimed synchronously (so it is not a blocked pop-up), the edits are saved,
 * and only then does the tab load the preview.
 */
export function PreviewLink({
  href,
  label,
  icon,
  flush,
}: {
  href: string;
  label: string;
  icon: ReactNode;
  /** Saves pending edits before the page loads; omit for pages that need none. */
  flush?: () => Promise<boolean>;
}) {
  const t = useTranslations("sites");

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!flush) return;
    event.preventDefault();
    void openPreviewInNewTab({
      href: new URL(href, window.location.origin).href,
      flush,
      openTab: () => window.open("about:blank", "_blank"),
      loadingText: t("editor.previewOpening"),
    }).then((result) => {
      if (result === "blocked") toast.error(t("editor.previewBlocked"));
      else if (result === "opened-unsaved") {
        toast.warning(t("editor.previewUnsaved"));
      }
    });
  };

  return (
    <Button
      variant="outline"
      nativeButton={false}
      render={
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleClick}
        />
      }
    >
      {icon} {label}
      <span className="sr-only"> {t("editor.newTab")}</span>
    </Button>
  );
}

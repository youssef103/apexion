"use client";

import { Button } from "@systemcraft/design-system/components";
import { ExternalLinkIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { MouseEvent } from "react";
import { toast } from "sonner";
import { buildEmailPreviewDocument } from "../server/marketing/email-preview-document";
import { openPreviewInNewTab } from "@/lib/sites/preview-open";

/** Long enough to reload the tab for a while, short enough not to pile up. */
const BLOB_LIFETIME_MS = 10 * 60 * 1000;

type Props = {
  /** Saved template: the server route, which renders it with a sample contact. */
  href?: string;
  /**
   * Current, unsaved design with merge fields already filled in. When given,
   * a click opens a page built from this HTML instead of following `href`.
   */
  getHtml?: () => string;
  dark?: boolean;
  /** Icon-only row action; `label` becomes its accessible name. */
  iconOnly?: boolean;
  /** Accessible name for the icon-only form. Defaults to the visible label. */
  label?: string;
};

/**
 * A real `<a target="_blank">`, so it opens a new tab with or without a click
 * handler. For unsaved state the click is taken over: the tab is claimed
 * synchronously (so it is never a blocked pop-up), then pointed at a Blob page
 * built from the sanitized HTML. The page carries a CSP meta without scripts.
 */
export function EmailPreviewLink({
  href,
  getHtml,
  dark = false,
  iconOnly = false,
  label,
}: Props) {
  const t = useTranslations("marketing");
  const locale = useLocale();
  const visible = t("emails.builder.previewNewTab");

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!getHtml) return;
    event.preventDefault();
    const page = buildEmailPreviewDocument({
      html: getHtml(),
      dark,
      dir: locale === "ar" ? "rtl" : "ltr",
      title: t("emails.builder.previewPageTitle"),
      banner: {
        label: t("emails.builder.previewBannerLabel"),
        note: t("emails.builder.previewBannerNoteGeneric"),
      },
    });
    const url = URL.createObjectURL(
      new Blob([page], { type: "text/html;charset=utf-8" }),
    );
    window.setTimeout(() => URL.revokeObjectURL(url), BLOB_LIFETIME_MS);
    void openPreviewInNewTab({
      href: url,
      flush: async () => true,
      openTab: () => window.open("about:blank", "_blank"),
      loadingText: t("emails.builder.previewOpening"),
    }).then((result) => {
      if (result === "blocked") {
        URL.revokeObjectURL(url);
        toast.error(t("emails.builder.previewBlocked"));
      }
    });
  };

  const name = iconOnly ? (label ?? visible) : undefined;

  return (
    <Button
      variant={iconOnly ? "ghost" : "outline"}
      size={iconOnly ? "icon-sm" : "sm"}
      nativeButton={false}
      render={
        <a
          href={href ?? "about:blank"}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={name}
          onClick={handleClick}
        />
      }
    >
      <ExternalLinkIcon className="size-4" />
      {iconOnly ? null : visible}
      <span className="sr-only"> {t("emails.builder.previewNewTabSr")}</span>
    </Button>
  );
}

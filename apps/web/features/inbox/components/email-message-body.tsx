"use client";

import type { MessageEmail } from "@systemcraft/shared";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo } from "react";
import { sanitizeEmailHtml } from "@/lib/email/email-html";

/**
 * The HTML of an email an owner sent. Stored HTML is never trusted: it is
 * sanitized again here, and its links open in a new tab without an opener.
 */
export function EmailMessageBody({ html }: { html: string }) {
  const safe = useMemo(() => sanitizeEmailHtml(html), [html]);
  return (
    <div
      dir="auto"
      className="space-y-2 wrap-anywhere [&_a]:underline [&_blockquote]:border-s-2 [&_blockquote]:ps-3 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:ps-5 [&_ul]:list-disc [&_ul]:ps-5"
      dangerouslySetInnerHTML={{ __html: safe }}
    />
  );
}

/** Who else got the email, shown under it. Nothing is rendered without Cc or Bcc. */
export function EmailRecipientsNote({ email }: { email: MessageEmail }) {
  const t = useTranslations("inbox");
  const format = useFormatter();
  if (email.cc.length === 0 && email.bcc.length === 0) return null;
  return (
    <p className="px-1 text-xs text-muted-foreground wrap-anywhere">
      {email.cc.length > 0
        ? t("emailThread.cc", {
            addresses: format.list(email.cc, { type: "conjunction" }),
          })
        : null}
      {email.cc.length > 0 && email.bcc.length > 0 ? " · " : null}
      {email.bcc.length > 0
        ? t("emailThread.bcc", {
            addresses: format.list(email.bcc, { type: "conjunction" }),
          })
        : null}
    </p>
  );
}

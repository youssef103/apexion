"use client";

import { IconButton } from "@systemcraft/design-system/components";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";

const COPIED_FEEDBACK_MS = 2000;

/** The webhook URL an owner pastes into Meta or Twilio, with a copy action. */
export function WebhookField({ url }: { url: string }) {
  const t = useTranslations("channels");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(
      () => setCopied(false),
      COPIED_FEEDBACK_MS,
    );
    return () => window.clearTimeout(timeout);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success(t("webhookCopiedToast"));
    } catch {
      toast.error(t("webhookCopyFailed"));
    }
  }

  return (
    <div className="flex min-w-0 items-center gap-1 rounded-lg bg-muted py-0.5 pr-1 pl-3">
      <code
        dir="ltr"
        className="min-w-0 flex-1 truncate font-mono text-xs"
        title={url}
      >
        {url}
      </code>
      <IconButton
        label={copied ? t("webhookCopied") : t("copyWebhook")}
        onClick={copy}
      >
        {copied ? (
          <CheckIcon
            aria-hidden
            className="text-emerald-600 dark:text-emerald-400"
          />
        ) : (
          <CopyIcon aria-hidden />
        )}
      </IconButton>
    </div>
  );
}
